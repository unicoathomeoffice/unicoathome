'use client'
// Smart address for staff forms: paste or type the whole address in one line → the boxes fill themselves (free rule
// parser, lib/address-parse.ts; the AI only when pressed and the rules aren't sure). Then the pin: one used before
// at this address (learned), or the map's best match — always a suggestion to accept, never set silently. Corrections
// of the area teach the parser (aliases); every saved pinned address teaches the places. Plus a quality bar, the
// "will show as" line, the zone check and the distance from the hospital.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ClipboardPaste, Globe, Loader2, MapPin, Navigation, Search, Sparkles, Wand2, X } from 'lucide-react'
import { api } from './api'
import { useAiCfg } from './AiAssist'
import { nearbyLandmarks, reverseGeocode, searchPlaces } from './maps'
import { findArea, kmBetween, parseAddress, type AddressLearned, type ParsedAddress } from '@/lib/address-parse'
import { BD_DISTRICTS } from '@/lib/dhaka-areas'
import { cx } from '@/lib/format'

type V = { road: string; house: string; flat: string; area: string; landmark: string; lat: number | null; lng: number | null }
type Pin = { lat: number; lng: number; label: string; how: 'learned' | 'map' | 'web'; centre?: boolean }
type WebFind = { found: boolean; place: string; union: string; upazila: string; district: string; landmarks: string[]; queries: string[]; note: string; sources: { title: string; url: string }[] }
export type AddressHints = { landmarks: string[]; roads: string[] }

let aliasCache: AddressLearned | null = null
/** bumped when the address AI's instructions change: answers remembered under an older version are not reused */
const ADDR_AI_VERSION = 'addr-v2'

type Near = { name: string; kind: string; m: number }
/** named places near the pin people use as landmarks (free map data), nearest first, one per name */
async function nearbyPlaces(lat: number, lng: number): Promise<Near[]> {
  const seen = new Set<string>()
  return (await nearbyLandmarks(lat, lng))
    .map((x) => ({ name: x.name, kind: x.kind, m: Math.round(kmBetween({ lat, lng }, { lat: x.lat, lng: x.lng }) * 1000) }))
    .filter((x) => x.m <= 400 && !seen.has(x.name.toLowerCase()) && !!seen.add(x.name.toLowerCase()))
    .sort((a, b) => a.m - b.m)
    .slice(0, 6)
}

export function SmartFill({ value: v, zones, onFill, onPin, onHints }: { value: V; zones: string[]; onFill: (patch: Partial<ParsedAddress>, filled: string[]) => void; onPin: (lat: number, lng: number) => void; onHints?: (h: AddressHints) => void }) {
  const ai = useAiCfg()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<null | 'ai'>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null)
  const [unsure, setUnsure] = useState(false)
  // pin suggestions: the place pinned before (learned) first, then up to 3 map candidates to choose from
  const [cands, setCands] = useState<Pin[]>([])
  const [pinBusy, setPinBusy] = useState(false)
  const [searched, setSearched] = useState<null | 'none'>(null)
  const last = useRef<{ text: string; area: string; leftovers: string[]; sent: boolean } | null>(null)
  const dismissed = useRef(new Set<string>())
  /** the AI's clean "what to search on the map" line for a broken address */
  const aiQuery = useRef<string[]>([])

  /**
   * Find a broken or incomplete address on the map: try the AI's search line, then landmark + area, road + area,
   * house + road + area, then the area itself (its centre, to move to the door). Up to 3 different places to pick.
   */
  const vRef = useRef(v)
  vRef.current = v
  async function findOnMap(extra: string[] = []): Promise<Pin[]> {
    const v = vRef.current // the boxes as they are now (a fill a moment ago included)
    const area = v.area.trim()
    const road = v.road.split(',').slice(0, 2).join(',').trim()
    const lm = v.landmark.replace(/\([^)]*\)/g, '').trim()
    const outside = (q: string) => BD_DISTRICTS.some((d) => d !== 'Dhaka' && new RegExp(`\\b${d.replace(/[^a-z ]/gi, '')}\\b`, 'i').test(q))
    // "…, Dhaka" only for a Dhaka area (Morrelganj, Burhanuddin… are searched in all Bangladesh)
    const inDhaka = (q: string) => !!findArea(q, zones, aliasCache ?? {})
    const queries = [...extra, ...aiQuery.current, lm && `${lm}, ${area || 'Dhaka'}`, road && `${road}, ${area}`, area && v.house && road && `${v.house} ${road}, ${area}`, area]
      .filter((q): q is string => !!q && q.replace(/[ ,]/g, '').length > 3)
      // outside Dhaka (a district named): search all Bangladesh, not "…, Dhaka"
      .map((q) => (/dhaka|bangladesh/i.test(q) ? q : inDhaka(q) && !outside(q) ? `${q}, Dhaka` : `${q}, Bangladesh`))
    setPinBusy(true)
    setSearched(null)
    const found: Pin[] = []
    try {
      for (const [i, q] of [...new Set(queries)].entries()) {
        const areaOnly = area && [`${area}, dhaka`, `${area}, bangladesh`, area].map((x) => x.toLowerCase()).includes(q.toLowerCase())
        for (const m of await searchPlaces(q, 3)) {
          if (found.some((f) => kmBetween(f, m) < 0.08)) continue
          found.push({ lat: m.lat, lng: m.lng, label: areaOnly ? `${area} — the town / upazila centre: move the pin to the house` : m.full, how: extra.includes(q) ? 'web' : 'map', centre: !!areaOnly })
        }
        if (found.length >= 2 || (found.length && i >= 2)) break
      }
    } finally {
      setPinBusy(false)
    }
    setCands((c) => [...c.filter((x) => x.how === 'learned'), ...found].slice(0, 4))
    if (!found.length) setSearched('none')
    return found
  }

  // ---- web search (Brave), read by the AI — like DeepSeek's website with Search on
  const [web, setWeb] = useState<WebFind | null>(null)
  const [webBusy, setWebBusy] = useState(false)
  async function webFind(auto = false) {
    const t = anyAddress()
    if (t.length < 4) return
    setWebBusy(true)
    try {
      const r = await api<WebFind>('/address/web-find', { body: { text: t, query: aiQuery.current[0] || undefined } })
      setWeb(r)
      window.dispatchEvent(new Event('ai:used'))
      // the map searches the web results suggest (a landmark with the upazila first)
      if (r.found && r.queries.length && vRef.current.lat == null) await findOnMap(r.queries.map((q) => (/bangladesh/i.test(q) ? q : `${q}, Bangladesh`)))
    } catch (e: any) {
      // automatic try without a key set up: quietly skip; a press shows why
      if (!auto || e?.code !== 'WEB_NOT_SET') setNote({ tone: e?.code === 'WEB_NOT_SET' ? 'warn' : 'err', text: e?.message ?? 'The web search did not work' })
    } finally {
      setWebBusy(false)
    }
  }

  // the learned area aliases (once per page)
  useEffect(() => {
    if (aliasCache) return
    api<{ aliases: Record<string, string> }>('/address/suggest')
      .then((r) => (aliasCache = { aliases: r.aliases }))
      .catch(() => (aliasCache = {}))
  }, [])

  function apply(p: ParsedAddress, how: 'rules' | 'ai') {
    const patch: Partial<ParsedAddress> = {}
    for (const k of ['house', 'flat', 'road', 'area', 'landmark'] as const) if (p[k]?.trim()) patch[k] = p[k].trim()
    const filled = Object.keys(patch)
    if (!filled.length) {
      setNote({ tone: 'warn', text: 'Could not read that address — type it in the boxes below' })
      return
    }
    onFill(patch, filled)
    setNote({ tone: 'ok', text: `${how === 'ai' ? 'AI filled' : 'Filled'} ${filled.length} box${filled.length === 1 ? '' : 'es'} — check them below${filled.includes('area') ? '' : ' and pick the area'}` })
  }

  function fill(from?: string) {
    const t = (from ?? text).trim()
    if (from) setText(from)
    if (t.length < 4) return setNote({ tone: 'warn', text: 'Paste or type the whole address first' })
    const r = parseAddress(t, zones, aliasCache ?? {})
    last.current = { text: t, area: r.area, leftovers: r.leftovers, sent: false }
    apply(r, 'rules')
    setUnsure(!r.sure)
    setCands([])
    setSearched(null)
    aiQuery.current = []
  }

  /** the address to read: what was pasted in the smart-fill box, else what is already in the form's boxes */
  const anyAddress = () => text.trim() || [v.house && `House ${v.house}`, v.flat && `Flat ${v.flat}`, v.road, v.area, v.landmark && `near ${v.landmark}`].filter((x) => x && String(x).trim()).join(', ')
  async function askAi() {
    const t = anyAddress()
    if (t.length < 4) return setNote({ tone: 'warn', text: 'Type or paste the address first' })
    setBusy('ai')
    try {
      const r = await api<{ callId: string; text: string; source: string }>('/ai/write', { body: { action: 'address_split', text: t, context: 'general', instruction: ADDR_AI_VERSION } })
      const json = r.text.match(/\{[\s\S]*\}/)?.[0]
      const p = json ? (JSON.parse(json) as Partial<ParsedAddress> & { query?: string; alt?: string[] }) : null
      // the AI's corrected search line and its other spellings ("Chhota Manika" / "Choto Manika"...), best first
      aiQuery.current = [p?.query, ...(p?.alt ?? [])].map((x) => String(x ?? '').trim().slice(0, 160)).filter(Boolean).slice(0, 4)
      if (!p) throw new Error('The AI answer could not be read — fill the boxes by hand')
      // "Kalabagan, Dhanmondi" → the one area name the form knows
      const rawArea = String(p.area ?? '')
      const area = findArea(rawArea, zones, aliasCache ?? {})?.area ?? rawArea.trim()
      // a part the AI left empty comes from the free reader (e.g. the village line)
      const rules = parseAddress(t, zones, aliasCache ?? {})
      const parsed: ParsedAddress = { house: String(p.house || rules.house || ''), flat: String(p.flat || rules.flat || ''), road: String(p.road || rules.road || ''), area: area || rules.area, landmark: String(p.landmark || rules.landmark || '') }
      apply(parsed, 'ai')
      last.current = { text: t, area: parsed.area, leftovers: [], sent: false }
      setUnsure(false)
      // and straight to the map with the AI's search line (still only suggestions)
      // map first; nothing at the village / house level → the web (when a search key is set up)
      if (v.lat == null)
        setTimeout(async () => {
          const f = await findOnMap()
          if (!f.some((x) => !x.centre)) await webFind(true)
        }, 300)
      // a good split is remembered: the same line again is answered free
      if (r.callId) api('/ai/feedback', { body: { callId: r.callId, outcome: 'accepted', input: t, output: r.text } }).catch(() => {})
      window.dispatchEvent(new Event('ai:used'))
    } catch (e: any) {
      setNote({ tone: 'err', text: e?.message ?? 'The AI could not split it' })
    } finally {
      setBusy(null)
    }
  }

  async function paste() {
    try {
      const t = await navigator.clipboard.readText()
      if (t?.trim()) setText(t.trim().slice(0, 400))
    } catch {
      setNote({ tone: 'warn', text: 'The browser did not allow reading the clipboard — paste with Ctrl+V' })
    }
  }

  // learning: the area was changed after a fill → teach the alias (once per fill, a few seconds after the change)
  useEffect(() => {
    const l = last.current
    if (!l || l.sent || !v.area.trim() || v.area.trim().toLowerCase() === l.area.toLowerCase()) return
    const t = setTimeout(() => {
      l.sent = true
      api('/address/learn', { body: { text: l.text, parsedArea: l.area, finalArea: v.area.trim(), leftovers: l.leftovers } })
        .then(() => (aliasCache = null))
        .catch(() => {})
    }, 4000)
    return () => clearTimeout(t)
  }, [v.area])

  // the pin is set: landmarks near it and the map's area name, as one-tap chips (free map data)
  const [near, setNear] = useState<{ places: Near[]; area: string | null; at: string } | null>(null)
  useEffect(() => {
    if (v.lat == null || v.lng == null) return setNear(null)
    const at = `${v.lat.toFixed(5)},${v.lng.toFixed(5)}`
    if (near?.at === at) return
    let live = true
    const t = setTimeout(async () => {
      const [places, rev] = await Promise.all([nearbyPlaces(v.lat!, v.lng!), reverseGeocode(v.lat!, v.lng!).catch(() => null)])
      if (!live) return
      const mapArea = rev?.area ? (findArea(rev.area, zones, aliasCache ?? {})?.area ?? rev.area) : null
      setNear({ places, area: mapArea, at })
    }, 700)
    return () => {
      live = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.lat, v.lng])

  // suggestions for this address: a pin used before (learned), else the map's best match; hints for the area
  const key = `${v.house}|${v.road.split(',')[0]}|${v.area}`
  useEffect(() => {
    if (!v.area.trim() || (!v.house.trim() && !v.road.trim())) return
    let live = true
    const t = setTimeout(async () => {
      try {
        const r = await api<{ pin: { lat: number; lng: number; n: number; landmark?: string } | null; landmarks: string[]; roads: string[] }>(`/address/suggest?house=${encodeURIComponent(v.house)}&road=${encodeURIComponent(v.road)}&area=${encodeURIComponent(v.area)}`)
        if (!live) return
        onHints?.({ landmarks: r.landmarks, roads: r.roads })
        if (v.lat != null || dismissed.current.has(key)) return setCands([])
        if (r.pin) return setCands([{ lat: r.pin.lat, lng: r.pin.lng, label: `Pinned before at this address${r.pin.n > 1 ? ` (${r.pin.n}×)` : ''}${r.pin.landmark ? ` · near ${r.pin.landmark}` : ''}`, how: 'learned' }])
        // after a smart fill: straight to the map candidates
        if (last.current && live) await findOnMap()
      } catch {
        /* suggestions are optional */
      }
    }, 900)
    return () => {
      live = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, v.lat])

  return (
    <div className="rounded-xl bg-gradient-to-br from-[#F5F3FF] to-white p-3 ring-1 ring-[#DDD6FE]">
      <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-[#6D28D9]">
        <Wand2 size={15} /> Smart fill
        <span className="font-normal text-slate-500">· paste the whole address (English, Banglish or বাংলা) — the boxes fill themselves</span>
      </div>
      <textarea
        className="hc-input min-h-[60px] bg-white py-2 text-[14px] leading-5"
        rows={2}
        value={text}
        maxLength={400}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            fill()
          }
        }}
        placeholder="e.g. H-68/A, Flat A4, Rd 11/A, Dhanmondi, near Abahani field"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => fill()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3.5 text-[13px] font-semibold text-white hover:bg-[#6D28D9]">
          <Sparkles size={14} /> Fill the boxes
        </button>
        <button type="button" onClick={paste} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-[13px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
          <ClipboardPaste size={14} /> Paste
        </button>
        {ai.enabled && unsure && (
          <button type="button" disabled={!!busy} onClick={askAi} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-[13px] font-semibold text-[#6D28D9] ring-1 ring-[#DDD6FE] hover:bg-[#F5F3FF] disabled:opacity-50" title="Not sure about some parts — the AI splits it (a small cost, free if the same line was split before)">
            {busy === 'ai' ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Ask AI to split
          </button>
        )}
        <span className="text-[11.5px] text-slate-400">Free · learns from your corrections</span>
      </div>
      {/* an address already in the form as one long line (e.g. from the patient's record or H360): sort it into the boxes */}
      {!text.trim() && !v.house.trim() && !v.landmark.trim() && (v.road.split(',').length >= 3 || v.road.trim().length > 30) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-[12.5px] ring-1 ring-[#DDD6FE]">
          <Wand2 size={14} className="flex-none text-[#7C3AED]" />
          <span className="min-w-0 flex-1 truncate text-slate-600" title={v.road}>
            The whole address is in one box: <b className="font-semibold text-slate-800">{v.road}</b>
          </span>
          <button type="button" onClick={() => fill([v.road, v.area].filter((x) => x.trim()).join(', '))} className="inline-flex h-8 flex-none items-center gap-1 rounded-lg bg-[#7C3AED] px-3 text-[12.5px] font-semibold text-white hover:bg-[#6D28D9]">
            <Sparkles size={13} /> Sort into the boxes
          </button>
        </div>
      )}
      {note && <div className={cx('mt-2 rounded-lg px-2.5 py-1.5 text-[12.5px]', note.tone === 'ok' ? 'bg-[#DCFCE7] text-[#166534]' : note.tone === 'warn' ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#FEE2E2] text-[#B91C1C]')}>{note.text}</div>}
      {near && v.lat != null && (near.places.length > 0 || (near.area && near.area.toLowerCase() !== v.area.trim().toLowerCase())) && (
        <div className="mt-2 rounded-lg bg-white px-3 py-2 text-[12.5px] ring-1 ring-[#BFDBFE]">
          <div className="flex flex-wrap items-center gap-1.5">
            <MapPin size={14} className="flex-none text-primary" />
            <span className="font-semibold text-slate-700">From the pin:</span>
            {near.area && near.area.toLowerCase() !== v.area.trim().toLowerCase() && (
              <button type="button" onClick={() => onFill({ area: near.area! }, ['area'])} className={cx('rounded-full px-2.5 py-0.5 font-semibold ring-1', v.area.trim() ? 'bg-[#FEF3C7] text-[#92400E] ring-[#FDE68A]' : 'bg-primary-50 text-primary-700 ring-primary/30')} title={v.area.trim() ? `The pin is in ${near.area}, but the area box says ${v.area} — tap to use the map's area` : 'Use this area'}>
                {v.area.trim() ? `Pin is in ${near.area} — use it?` : `Area: ${near.area}`}
              </button>
            )}
          </div>
          {near.places.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500">Landmarks near the pin:</span>
              {near.places.map((p) => (
                <button key={p.name} type="button" onClick={() => onFill({ landmark: p.kind && !p.name.toLowerCase().includes(p.kind.split(' ')[0]) ? `${p.name} (${p.kind})` : p.name }, ['landmark'])} className={cx('rounded-full px-2.5 py-0.5 ring-1 hover:bg-primary-50', v.landmark.toLowerCase().includes(p.name.toLowerCase()) ? 'bg-[#DCFCE7] text-[#166534] ring-[#BBF7D0]' : 'bg-slate-50 text-slate-700 ring-slate-200')}>
                  {p.name} <span className="text-slate-400">· {p.kind ? `${p.kind} · ` : ''}{p.m} m</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {/* no pin yet: find the place (also for an incomplete or broken address) — candidates to choose from */}
      {/* always there when the form has an address — also with a pin already set (to check it or find a better one) */}
      {(cands.length > 0 || pinBusy || searched || webBusy || !!web || anyAddress().length >= 4) && (
        <div className="mt-2 rounded-lg bg-white px-3 py-2 text-[13px] ring-1 ring-[#BFDBFE]">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin size={15} className="flex-none text-primary" />
            <span className="min-w-0 flex-1 font-semibold text-slate-700">{pinBusy ? 'Looking for this address on the map…' : cands.length ? (v.lat != null ? 'Is it one of these? Use moves the pin there' : 'Is it one of these? Pick the right place') : searched === 'none' ? 'Not found on the map — try the AI, the web, add a landmark, or drop the pin on the map below' : v.lat != null ? 'A pin is set — check it with the AI or the web' : 'Find this address on the map'}</span>
            {pinBusy ? (
              <Loader2 size={15} className="animate-spin text-primary" />
            ) : (
              <>
                <button type="button" onClick={() => void findOnMap()} className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-[12.5px] font-semibold text-primary-700 ring-1 ring-primary/40 hover:bg-primary-50">
                  <Search size={13} /> {cands.length ? 'Search again' : 'Find on map'}
                </button>
                {ai.enabled && anyAddress().length >= 4 && (
                  <button type="button" disabled={!!busy} onClick={askAi} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#7C3AED] px-3 text-[12.5px] font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-50" title="The AI reads the address (also a broken or incomplete one), fixes the boxes and finds the place on the map">
                    {busy === 'ai' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} AI: find this address
                  </button>
                )}
                {ai.enabled && anyAddress().length >= 4 && (
                  <button type="button" disabled={webBusy} onClick={() => void webFind()} className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-[12.5px] font-semibold text-[#6D28D9] ring-1 ring-[#DDD6FE] hover:bg-[#F5F3FF] disabled:opacity-50" title="Searches the web (like DeepSeek's website with Search on) and the AI reads the results: village, union, upazila, landmarks">
                    {webBusy ? <Loader2 size={13} className="animate-spin" /> : <Globe size={13} />} Search the web
                  </button>
                )}
              </>
            )}
          </div>
          {/* what the web says about the place (the AI read the search results) */}
          {(webBusy || web) && (
            <div className="mt-2 rounded-lg bg-[#F5F3FF] px-3 py-2 text-[12.5px] ring-1 ring-[#DDD6FE]">
              {webBusy ? (
                <span className="flex items-center gap-1.5 text-[#6D28D9]">
                  <Loader2 size={13} className="animate-spin" /> Searching the web and reading the results…
                </span>
              ) : (
                web && (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5 text-[#5B21B6]">
                      <Globe size={13} className="flex-none" />
                      {web.found ? (
                        <b className="font-semibold">{[web.place, web.union && `${web.union} union`, web.upazila && `${web.upazila} upazila`, web.district && `${web.district} district`].filter(Boolean).join(' · ')}</b>
                      ) : (
                        <span>{web.note || 'Not found on the web'}</span>
                      )}
                      {web.found && (web.upazila || web.district) && (
                        <button type="button" onClick={() => onFill({ area: [web.upazila, web.district].filter(Boolean).join(', ') }, ['area'])} className="rounded-full bg-white px-2 py-0.5 font-semibold text-[#6D28D9] ring-1 ring-[#DDD6FE] hover:bg-[#EDE9FE]">
                          Use as area
                        </button>
                      )}
                    </div>
                    {web.found && web.note && <div className="mt-0.5 text-slate-600">{web.note}</div>}
                    {web.landmarks.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-slate-500">Landmarks:</span>
                        {web.landmarks.map((l) => (
                          <button key={l} type="button" onClick={() => onFill({ landmark: l }, ['landmark'])} className="rounded-full bg-white px-2.5 py-0.5 text-slate-700 ring-1 ring-slate-200 hover:bg-primary-50">
                            + {l}
                          </button>
                        ))}
                      </div>
                    )}
                    {web.sources.length > 0 && (
                      <div className="mt-1 truncate text-[11px] text-slate-400">
                        Sources:{' '}
                        {web.sources.map((s, i) => (
                          <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="hover:underline">
                            {i ? ' · ' : ''}
                            {s.title}
                          </a>
                        ))}
                      </div>
                    )}
                  </>
                )
              )}
            </div>
          )}
          {cands.length > 0 && (
            <div className="mt-1.5 flex flex-col gap-1">
              {cands.map((c, i) => (
                <div key={`${c.lat},${c.lng}`} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-slate-50">
                  <span className={cx('flex size-5 flex-none items-center justify-center rounded-full text-[11px] font-bold text-white', c.how === 'learned' ? 'bg-[#16A34A]' : 'bg-primary')}>{c.how === 'learned' ? '✓' : i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px]" title={c.label}>
                    {c.label}
                  </span>
                  <button type="button" onClick={() => (onPin(c.lat, c.lng), setCands([]))} className="inline-flex h-7 flex-none items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-semibold text-white">
                    <Check size={13} /> Use
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => (dismissed.current.add(key), setCands([]))} className="self-start text-[11.5px] font-semibold text-slate-400 hover:text-slate-600">
                <X size={11} className="inline" /> None of these
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** "Will show as" + what is still missing + zone + distance from the hospital */
export function AddressQuality({ value: v, zones, hospital, composed }: { value: V; zones: string[]; hospital?: { lat: number | null; lng: number | null } | null; composed: string }) {
  const inZone = useMemo(() => (v.area.trim() ? zones.find((z) => z.trim().toLowerCase() === v.area.trim().toLowerCase() || v.area.toLowerCase().includes(z.toLowerCase())) : undefined), [v.area, zones])
  const checks: [string, boolean][] = [
    ['House no.', !!v.house.trim()],
    ['Road', !!v.road.trim()],
    ['Area', !!v.area.trim()],
    ['Landmark', !!v.landmark.trim()],
    ['Pin', v.lat != null],
  ]
  const ok = checks.filter((c) => c[1]).length
  const km = v.lat != null && v.lng != null && hospital?.lat != null && hospital?.lng != null ? kmBetween({ lat: v.lat, lng: v.lng }, { lat: hospital.lat, lng: hospital.lng }) : null
  if (!composed && !ok) return null
  const missing = checks.filter((c) => !c[1]).map((c) => c[0].toLowerCase())
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-[12.5px] ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-bold', ok === 5 ? 'bg-[#DCFCE7] text-[#15803D]' : ok >= 3 ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#FEE2E2] text-[#B91C1C]')}>Address {ok}/5</span>
        <span className="flex gap-1">
          {checks.map(([k, on]) => (
            <span key={k} className={cx('rounded px-1.5 py-0.5 text-[11px] font-semibold', on ? 'bg-white text-[#15803D] ring-1 ring-[#BBF7D0]' : 'bg-white text-slate-400 ring-1 ring-slate-200')}>
              {on ? '✓' : '·'} {k}
            </span>
          ))}
        </span>
        {v.area.trim() && (zones.length ? <span className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', inZone ? 'bg-[#E0F2FE] text-[#0369A1]' : 'bg-[#FEF3C7] text-[#B45309]')}>{inZone ? `In zone ${inZone}` : 'Outside our zones'}</span> : null)}
        {km != null && (
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11.5px] font-semibold text-slate-600 ring-1 ring-slate-200">
            <Navigation size={11} /> ≈ {km < 10 ? km.toFixed(1) : Math.round(km)} km from the hospital
          </span>
        )}
      </div>
      {composed && (
        <div className="mt-1.5 text-slate-600">
          <span className="text-slate-400">Will show as: </span>
          <b className="font-semibold text-slate-800">{composed}</b>
        </div>
      )}
      {ok < 5 && <div className="mt-0.5 text-slate-500">Add {missing.join(', ')} to help the team find the door.</div>}
    </div>
  )
}
