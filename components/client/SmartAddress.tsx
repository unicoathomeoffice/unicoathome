'use client'
// Smart address for staff forms: paste or type the whole address in one line → the boxes fill themselves (free rule
// parser, lib/address-parse.ts; the AI only when pressed and the rules aren't sure). Then the pin: one used before
// at this address (learned), or the map's best match — always a suggestion to accept, never set silently. Corrections
// of the area teach the parser (aliases); every saved pinned address teaches the places. Plus a quality bar, the
// "will show as" line, the zone check and the distance from the hospital.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ClipboardPaste, Loader2, MapPin, Navigation, Sparkles, Wand2, X } from 'lucide-react'
import { api } from './api'
import { useAiCfg } from './AiAssist'
import { searchPlace } from './maps'
import { findArea, kmBetween, parseAddress, type AddressLearned, type ParsedAddress } from '@/lib/address-parse'
import { cx } from '@/lib/format'

type V = { road: string; house: string; flat: string; area: string; landmark: string; lat: number | null; lng: number | null }
type Pin = { lat: number; lng: number; label: string; how: 'learned' | 'map' }
export type AddressHints = { landmarks: string[]; roads: string[] }

let aliasCache: AddressLearned | null = null

export function SmartFill({ value: v, zones, onFill, onPin, onHints }: { value: V; zones: string[]; onFill: (patch: Partial<ParsedAddress>, filled: string[]) => void; onPin: (lat: number, lng: number) => void; onHints?: (h: AddressHints) => void }) {
  const ai = useAiCfg()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<null | 'ai'>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null)
  const [unsure, setUnsure] = useState(false)
  const [pin, setPin] = useState<Pin | null>(null)
  const [pinBusy, setPinBusy] = useState(false)
  const last = useRef<{ text: string; area: string; leftovers: string[]; sent: boolean } | null>(null)
  const dismissed = useRef(new Set<string>())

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

  function fill() {
    const t = text.trim()
    if (t.length < 4) return setNote({ tone: 'warn', text: 'Paste or type the whole address first' })
    const r = parseAddress(t, zones, aliasCache ?? {})
    last.current = { text: t, area: r.area, leftovers: r.leftovers, sent: false }
    apply(r, 'rules')
    setUnsure(!r.sure)
    setPin(null)
  }

  async function askAi() {
    const t = text.trim()
    if (t.length < 4) return
    setBusy('ai')
    try {
      const r = await api<{ callId: string; text: string; source: string }>('/ai/write', { body: { action: 'address_split', text: t, context: 'general' } })
      const json = r.text.match(/\{[\s\S]*\}/)?.[0]
      const p = json ? (JSON.parse(json) as Partial<ParsedAddress>) : null
      if (!p) throw new Error('The AI answer could not be read — fill the boxes by hand')
      // "Kalabagan, Dhanmondi" → the one area name the form knows
      const rawArea = String(p.area ?? '')
      const area = findArea(rawArea, zones, aliasCache ?? {})?.area ?? rawArea.split(',')[0].trim()
      const parsed: ParsedAddress = { house: String(p.house ?? ''), flat: String(p.flat ?? ''), road: String(p.road ?? ''), area, landmark: String(p.landmark ?? '') }
      apply(parsed, 'ai')
      last.current = { text: t, area: parsed.area, leftovers: [], sent: false }
      setUnsure(false)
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
        if (v.lat != null || dismissed.current.has(key)) return setPin(null)
        if (r.pin) return setPin({ lat: r.pin.lat, lng: r.pin.lng, label: `Pinned before at this address${r.pin.n > 1 ? ` (${r.pin.n}×)` : ''}${r.pin.landmark ? ` · near ${r.pin.landmark}` : ''}`, how: 'learned' })
        if (!last.current) return
        setPinBusy(true)
        const m = await searchPlace([v.road.split(',').slice(0, 2).join(','), v.area, 'Dhaka'].filter(Boolean).join(', '))
        if (live && m && v.lat == null) setPin({ lat: m.lat, lng: m.lng, label: `Map match: ${m.full}`, how: 'map' })
      } catch {
        /* suggestions are optional */
      } finally {
        if (live) setPinBusy(false)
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
        <button type="button" onClick={fill} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3.5 text-[13px] font-semibold text-white hover:bg-[#6D28D9]">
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
      {note && <div className={cx('mt-2 rounded-lg px-2.5 py-1.5 text-[12.5px]', note.tone === 'ok' ? 'bg-[#DCFCE7] text-[#166534]' : note.tone === 'warn' ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#FEE2E2] text-[#B91C1C]')}>{note.text}</div>}
      {(pin || pinBusy) && v.lat == null && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-[13px] ring-1 ring-[#BFDBFE]">
          {pinBusy && !pin ? (
            <span className="flex items-center gap-1.5 text-slate-500">
              <Loader2 size={14} className="animate-spin" /> Looking for this address on the map…
            </span>
          ) : (
            pin && (
              <>
                <MapPin size={15} className={cx('flex-none', pin.how === 'learned' ? 'text-[#16A34A]' : 'text-primary')} />
                <span className="min-w-0 flex-1 truncate" title={pin.label}>
                  {pin.how === 'map' ? 'Is this the place? ' : ''}
                  <b className="font-semibold">{pin.label}</b>
                </span>
                <button type="button" onClick={() => (onPin(pin.lat, pin.lng), setPin(null))} className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-white">
                  <Check size={14} /> Use this pin
                </button>
                <button type="button" onClick={() => (dismissed.current.add(key), setPin(null))} className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Not this place">
                  <X size={14} />
                </button>
              </>
            )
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
