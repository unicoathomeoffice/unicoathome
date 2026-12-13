import 'server-only'
import { memo } from './memo'
import { nominatimParts, type AddressParts } from './geocode-parts'

// Address lookups our server makes at OpenStreetMap's Nominatim: the backup for when the browser's own map search
// (Photon) or Google does not answer. Nominatim's fair-use rule is one call a second and no search-as-you-type, so
// calls are spaced out, answers are kept, and typed searches only run when the person asks for them.

export type GeoItem = { lat: number; lng: number; full: string; type: string; main: string }

const GAP_MS = 1100
let nextSlot = 0
async function nominatim(path: string) {
  const now = Date.now()
  const at = Math.max(now, nextSlot)
  if (at - now > 5000) throw new Error('The map lookup is busy')
  nextSlot = at + GAP_MS
  if (at > now) await new Promise((r) => setTimeout(r, at - now))
  const res = await fetch(`https://nominatim.openstreetmap.org/${path}`, { headers: { 'user-agent': 'UnicoHomeCare/1.0 (home-care address lookup)' }, signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`The map lookup answered ${res.status}`)
  return res.json()
}

/** Places in Bangladesh for a typed address; [] when nothing is found or the lookup did not answer (not kept). */
export function geocodeSearch(q: string, limit = 3): Promise<GeoItem[]> {
  return memo(`geo:${limit}:${q.toLowerCase()}`, 3600_000, async () => {
    const rows = (await nominatim(`search?q=${encodeURIComponent(q)}&countrycodes=bd&format=json&limit=${limit}&accept-language=en&addressdetails=0`)) as any[]
    return rows.map((x) => ({ lat: Number(x.lat), lng: Number(x.lon), full: String(x.display_name ?? ''), type: String(x.type ?? ''), main: String(x.display_name ?? '').split(',')[0] }))
  }).catch((e) => {
    console.warn('[geocode]', e?.message)
    return []
  })
}

/** The address at a point (about 10 m steps); null when the map has none or did not answer (not kept). */
export function geocodeReverse(lat: number, lng: number): Promise<AddressParts | null> {
  const [a, b] = [lat.toFixed(4), lng.toFixed(4)]
  return memo(`rev:${a},${b}`, 6 * 3600_000, async () => nominatimParts(await nominatim(`reverse?lat=${a}&lon=${b}&format=jsonv2&zoom=18&addressdetails=1&accept-language=en`))).catch((e) => {
    console.warn('[geocode]', e?.message)
    return null
  })
}
