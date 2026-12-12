import 'server-only'
// Address learning: places that were pinned (house + road + area → the pin), the landmarks and roads people use per
// area, and area aliases learned from staff corrections ("Dhanmondi 27" → Dhanmondi). Used by the address form's
// smart fill (lib/address-parse.ts) and its suggestions — free, no AI. Staff only: places are other patients' homes.
import { z } from 'zod'
import { AddressAlias, AddressPlace, Patient } from '../models'
import { placeKey, findArea } from '../address-parse'
import { memo, forget } from '../memo'
import type { SessionUser } from '../auth'

type Place = { house?: string | null; road?: string | null; area?: string | null; landmark?: string | null; lat?: number | null; lng?: number | null }

/** keep a pinned address (called on every patient save with a pin) */
export async function learnPlace(a: Place) {
  if (!a.area || a.lat == null || a.lng == null || !Number.isFinite(a.lat) || !Number.isFinite(a.lng)) return
  // the road line without the "House …, Flat …," the form puts in front
  const road = String(a.road ?? '').replace(/^House [^,]*, (Flat [^,]*, )?/i, '').replace(/^Flat [^,]*, /i, '').trim()
  const key = placeKey({ house: a.house, road, area: a.area })
  if (key.replace(/\|/g, '').length < 4) return
  await AddressPlace.updateOne(
    { key },
    { $set: { house: a.house || undefined, road: road || undefined, area: a.area, landmark: a.landmark || undefined, lat: a.lat, lng: a.lng, lastAt: new Date() }, $inc: { n: 1 } },
    { upsert: true },
  )
  forget('addr:')
}

/** area aliases for the parser (alias → area), cached */
export function learnedAliases(): Promise<Record<string, string>> {
  return memo('addr:aliases', 300_000, async () => {
    const rows = await AddressAlias.find({}).sort({ n: -1 }).limit(500).select('alias area').lean<any[]>()
    return Object.fromEntries(rows.map((r) => [r.alias, r.area]))
  })
}

/** what the form can suggest for this address: a pin used before, and the common landmarks / roads of the area */
export async function addressSuggest(q: { house?: string; road?: string; area?: string }) {
  const area = (q.area ?? '').trim()
  const out: { pin: { lat: number; lng: number; n: number; lastAt?: string; landmark?: string } | null; landmarks: string[]; roads: string[]; aliases: Record<string, string> } = { pin: null, landmarks: [], roads: [], aliases: await learnedAliases() }
  if (area) {
    const key = placeKey({ house: q.house, road: q.road, area })
    const exact = q.house || q.road ? await AddressPlace.findOne({ key }).lean<any>() : null
    if (exact) out.pin = { lat: exact.lat, lng: exact.lng, n: exact.n ?? 1, lastAt: exact.lastAt ? new Date(exact.lastAt).toISOString() : undefined, landmark: exact.landmark || undefined }
    // not learned yet: a patient already on file with this house in this area, pinned (read only — works from day one)
    else if (q.house?.trim()) {
      const esc = (s: string) => s.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const firstRoad = String(q.road ?? '').split(',')[0].trim()
      const p = await Patient.findOne({
        deletedAt: null,
        'address.house': new RegExp(`^${esc(q.house)}$`, 'i'),
        'address.area': new RegExp(`^${esc(area)}$`, 'i'),
        'address.lat': { $ne: null },
        ...(firstRoad.length >= 3 ? { 'address.full': new RegExp(esc(firstRoad), 'i') } : {}),
      })
        .sort({ updatedAt: -1 })
        .select('address.lat address.lng address.landmark')
        .lean<any>()
      if (p?.address?.lat != null) out.pin = { lat: p.address.lat, lng: p.address.lng, n: 1, landmark: p.address.landmark || undefined }
    }
    const per = await memo(`addr:area:${area.toLowerCase()}`, 300_000, async () => {
      const areaRe = new RegExp(`^${area.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
      const [places, patients] = await Promise.all([
        AddressPlace.find({ area: areaRe }).sort({ n: -1, lastAt: -1 }).limit(300).select('landmark road n').lean<any[]>(),
        // the patients on file in this area too (their landmarks), so the hints work before anything is learned
        Patient.find({ deletedAt: null, 'address.area': areaRe, 'address.landmark': { $nin: [null, ''] } }).sort({ updatedAt: -1 }).limit(300).select('address.landmark').lean<any[]>(),
      ])
      const rows = [...places, ...patients.map((p) => ({ landmark: p.address?.landmark, road: '' }))]
      const count = (xs: string[]) => {
        const m = new Map<string, { t: string; n: number }>()
        for (const x of xs) {
          const t = x.trim()
          if (t.length < 3) continue
          const k = t.toLowerCase()
          m.set(k, { t: m.get(k)?.t ?? t, n: (m.get(k)?.n ?? 0) + 1 })
        }
        return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 10).map((x) => x.t)
      }
      return { landmarks: count(rows.map((r) => r.landmark ?? '')), roads: count(rows.map((r) => String(r.road ?? '').split(',')[0])) }
    })
    out.landmarks = per.landmarks
    out.roads = per.roads
  }
  return out
}

export const AddressLearnInput = z.object({
  /** the one line staff pasted */
  text: z.string().trim().min(3).max(400),
  /** what the smart fill put in the area box, and what was there when the form was saved / left */
  parsedArea: z.string().trim().max(80).default(''),
  finalArea: z.string().trim().min(2).max(80),
  /** the parts the fill could not place (they went to the road line) */
  leftovers: z.array(z.string().trim().max(80)).max(12).default([]),
})

/**
 * A correction of the area: the words of the pasted line that named it become an alias, so the next line written the
 * same way fills the right area. Only short pieces (an area name, not a whole address) are kept.
 */
export async function learnAddressFix(input: z.infer<typeof AddressLearnInput>, user: SessionUser) {
  if (input.parsedArea && input.parsedArea.toLowerCase() === input.finalArea.toLowerCase()) return { learned: 0 }
  // already understood as written? nothing to learn
  if (findArea(input.text)?.area.toLowerCase() === input.finalArea.toLowerCase()) return { learned: 0 }
  const fin = input.finalArea.toLowerCase()
  const candidates = [...input.leftovers, ...input.text.split(/[,;|\n]+/)]
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter((s) => s.length >= 3 && s.length <= 30 && s.split(' ').length <= 3 && !/\d{3,}/.test(s) && s !== fin && !/^(house|flat|road|rd|h|basha|bari|near|block|sector)\b/.test(s))
  // the piece that shares the most letters with the chosen area (e.g. "dhanmondhi 27" for Dhanmondi)
  const score = (s: string) => {
    const a = new Set(s.replace(/[^a-zঀ-৿]/g, ''))
    const b = new Set(fin.replace(/[^a-zঀ-৿]/g, ''))
    let n = 0
    for (const c of a) if (b.has(c)) n++
    return n / Math.max(a.size, b.size, 1)
  }
  const best = candidates.map((s) => ({ s, v: score(s) })).sort((x, y) => y.v - x.v)[0]
  if (!best || best.v < 0.5) return { learned: 0 }
  await AddressAlias.updateOne({ alias: best.s }, { $set: { area: input.finalArea, lastAt: new Date(), by: user.id }, $inc: { n: 1 } }, { upsert: true })
  forget('addr:')
  return { learned: 1, alias: best.s }
}

/** Settings: what has been learned */
export async function addressLearning() {
  const [places, aliases] = await Promise.all([AddressPlace.countDocuments({}), AddressAlias.find({}).sort({ n: -1 }).limit(200).lean<any[]>()])
  return { places, aliases: aliases.map((a) => ({ id: String(a._id), alias: a.alias, area: a.area, n: a.n })) }
}
