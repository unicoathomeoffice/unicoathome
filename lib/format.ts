// Formatting helpers. Safe for both server and client components. All times shown in Asia/Dhaka (BDT) on the
// 12-hour clock used in Bangladesh (2:30 PM, not 14:30). Form inputs keep their own HH:mm values.
import { TZ } from './constants'

type D = Date | string | number | null | undefined
const d = (v: D) => (v == null || v === '' ? null : new Date(v))

const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o })
const fTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })
const fDay = f({ weekday: 'short', day: 'numeric', month: 'short' })
const fDate = f({ day: 'numeric', month: 'short', year: 'numeric' })
const fDayNum = f({ day: 'numeric', month: 'short' })
const fIso = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

/** 2:32 PM (BDT) */
export const time = (v: D) => (d(v) ? fTime.format(d(v)!) : '—')
const fTime24 = f({ hour: '2-digit', minute: '2-digit', hour12: false })
/** 14:32 (BDT) — only for form values (<input type="time">) and stored HH:mm, never for display */
export const time24 = (v: D) => (d(v) ? fTime24.format(d(v)!) : '')

const h12 = (h: number, m?: string) => `${h % 12 || 12}${m && m !== '00' ? `:${m}` : m ? ':00' : ''} ${h < 12 ? 'AM' : 'PM'}`
/**
 * Show stored 24-hour clock text on the 12-hour clock: "14:00–15:00" → "2:00 PM–3:00 PM", slot "09–11" → "9 AM–11 AM".
 * For labels saved as data (booking slots, settings hours); the stored value itself never changes.
 */
export function clock(s?: string | null) {
  if (!s) return s ?? ''
  const range = s.match(/^(\d{1,2})\s*[–-]\s*(\d{1,2})$/) // legacy hour slots "09–11"
  if (range) return `${h12(Number(range[1]))}–${h12(Number(range[2]))}`
  return s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*[AaPp][Mm])/g, (_, h, m) => h12(Number(h), m))
}
/** Fri 26 Sep */
export const day = (v: D) => (d(v) ? fDay.format(d(v)!).replace(',', '') : '—')
/** 26 Sep 2026 */
export const date = (v: D) => (d(v) ? fDate.format(d(v)!) : '—')
/** 26 Sep */
export const dayNum = (v: D) => (d(v) ? fDayNum.format(d(v)!) : '—')
/** Fri 26 Sep · 14:32 */
export const dateTime = (v: D) => (d(v) ? `${day(v)} · ${time(v)}` : '—')
/** 2026-09-26 in Dhaka */
export const isoDay = (v: D = new Date()) => (d(v) ? fIso.format(d(v)!) : '')

/** "Today", "Tomorrow", "Yesterday" or "Fri 26 Sep" */
export function relDay(v: D) {
  const x = d(v)
  if (!x) return '—'
  const k = isoDay(x)
  const now = Date.now()
  if (k === isoDay(now)) return 'Today'
  if (k === isoDay(now + 86400_000)) return 'Tomorrow'
  if (k === isoDay(now - 86400_000)) return 'Yesterday'
  return day(x)
}

/** "just now", "5 min ago", "2 h ago", or date */
export function ago(v: D) {
  const x = d(v)
  if (!x) return '—'
  const m = Math.round((Date.now() - x.getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  if (m < 24 * 60) return `${Math.round(m / 60)} h ago`
  return dayNum(x)
}

export function minutesBetween(a: D, b: D) {
  const x = d(a),
    y = d(b)
  if (!x || !y) return null
  return Math.round((y.getTime() - x.getTime()) / 60000)
}

/** 43 min · 1 h 12 min */
export function dur(min: number | null | undefined) {
  if (min == null || isNaN(min)) return '—'
  const m = Math.abs(Math.round(min))
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}

/** mm:ss countdown text */
export function mmss(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** ৳ 3,500 */
export const taka = (n: number | null | undefined) => (n == null ? '—' : `৳ ${Math.round(n).toLocaleString('en-IN')}`)

/** +880 1711-234567 */
/** The number to WhatsApp: the person's own WhatsApp number when they gave a different one, else their phone. */
export function waOf(x?: { whatsapp?: string | null; phone?: string | null } | null): string | undefined {
  return (x?.whatsapp ?? '').trim() || (x?.phone ?? '').trim() || undefined
}

export function phone(p?: string | null) {
  if (!p) return '—'
  const digits = p.replace(/\D/g, '')
  const local = digits.startsWith('880') ? digits.slice(3) : digits.replace(/^0/, '')
  if (local.length === 10) return `+880 ${local.slice(0, 4)}-${local.slice(4)}`
  return p
}

export const ageGender = (age?: number | null, g?: string | null) => [age != null ? `${age}` : '', g ?? ''].filter(Boolean).join(' ')

export function initialsOf(name?: string | null) {
  if (!name) return '?'
  const parts = name.replace(/^(Dr\.?|Md\.?|Mst\.?)\s+/i, '').split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

/** Build a Date from a Dhaka-local "YYYY-MM-DD" and "HH:mm". */
export function dhakaDate(ymd: string, hm = '09:00') {
  return new Date(`${ymd}T${hm.length === 5 ? hm : '09:00'}:00+06:00`)
}

/** Start and end of a Dhaka day as UTC Dates */
export function dayRange(ymd = isoDay()) {
  const start = new Date(`${ymd}T00:00:00+06:00`)
  return { start, end: new Date(start.getTime() + 86400_000) }
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Addr = { full?: string | null; house?: string | null; flat?: string | null; area?: string | null } | null | undefined
const addrKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * One address line for a visit: "House 543, Flat A3, Kazipara, Begum Rokeya Sharani, Mirpur" — each part once.
 * `visitText` is the visit's own copy (patientSnapshot.address); the house / flat come from the patient record when it
 * is still the same home (an old visit at an earlier address keeps its own text).
 */
export function addressLine(visitText?: string | null, a?: Addr) {
  const v = String(visitText ?? '').trim()
  const full = String(a?.full ?? '').trim()
  const parts: string[] = []
  const add = (s?: string | null) => {
    for (const p of String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean)) if (!parts.some((x) => addrKey(x) === addrKey(p))) parts.push(p)
  }
  add(v || full)
  if (!v) add(a?.area)
  const sameHome = !!a && (!v || !full || addrKey(v).includes(addrKey(full)) || addrKey(full).includes(addrKey(v)))
  if (!sameHome) return parts.join(', ')
  const text = ` ${addrKey(parts.join(' '))} `
  const head: string[] = []
  const house = String(a?.house ?? '').replace(/^\s*(house|holding)\s*(no\.?|#)?\s*/i, '').trim()
  const flat = String(a?.flat ?? '').replace(/^\s*(flat|apt\.?|apartment)\s*(no\.?|#)?\s*/i, '').trim()
  // already in the text ("House 29, …" or "543 East Kazipara")? then not again
  if (house && !text.includes(` house ${addrKey(house)} `) && !parts.some((p) => addrKey(p) === addrKey(house) || addrKey(p).startsWith(`${addrKey(house)} `))) head.push(`House ${house}`)
  if (flat && !text.includes(` flat ${addrKey(flat)} `) && !parts.some((p) => addrKey(p) === addrKey(flat))) head.push(`Flat ${flat}`)
  return [...head, ...parts].join(', ')
}
