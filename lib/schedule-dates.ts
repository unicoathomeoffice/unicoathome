// Visit dates and times of a repeating schedule (pure — no imports, tested on its own). Dates are Dhaka calendar days
// 'YYYY-MM-DD', times 'HH:mm' (24 h).
//   pattern: DAILY · WEEKDAYS (chosen days, 0 = Sun) · EVERY_N (every N days from the start)
//            + times: several visits on each of those days ("every 6 hours" or chosen times); none = one visit a day
//   end:     COUNT (N visits) · UNTIL (a last date) · ONGOING (until stopped)
// Skipped dates / visits are not visits and don't count towards COUNT.

export type SchedPattern = {
  kind: 'DAILY' | 'WEEKDAYS' | 'EVERY_N'
  daysOfWeek?: number[]
  everyDays?: number
  /** several visits a day: their times, sorted. Missing or one = one visit a day at the schedule's time */
  times?: string[]
  /** the times come from "every N hours" (for the label and for editing) */
  everyHours?: number
}
export type SchedEnd = { kind: 'COUNT' | 'UNTIL' | 'ONGOING'; count?: number; until?: string }
export type SchedRule = { start: string; pattern: SchedPattern; end: SchedEnd; skip?: string[] }
/** one planned visit */
export type Slot = { date: string; time: string }

const DAY = 86400_000
const asDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`)
const ymdOf = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (ymd: string, n: number) => ymdOf(new Date(asDate(ymd).getTime() + n * DAY))
const MAX_DAYS = 800 // never loop more than ~2 years

/** gaps offered for "every N hours": they divide the day, so the times are the same every day */
export const HOUR_STEPS = [2, 3, 4, 6, 8, 12] as const
export const MAX_TIMES = 12
const MIN_GAP = 30 // minutes between two visits of a day

export const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
export const toHm = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
/** "14:00" → "2:00 PM" */
export const hm12 = (hm: string) => {
  const m = toMin(hm)
  const h = Math.floor(m / 60)
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** Every `hours` from `first`: round the clock, or only up to `last` the same day. Sorted. */
export function timesEvery(first: string, hours: number, last?: string): string[] {
  const out: number[] = []
  if (last) for (let m = toMin(first); m <= toMin(last); m += hours * 60) out.push(m)
  else for (let i = 0; i < Math.floor(24 / hours); i++) out.push((toMin(first) + i * hours * 60) % 1440)
  return out.sort((a, b) => a - b).map(toHm)
}

/** more than one visit on a day */
export const isMulti = (p?: SchedPattern | null) => (p?.times?.length ?? 0) > 1

/** Why these times can't be used (null = fine). */
export function timesProblem(times: string[]): string | null {
  if (times.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return 'Set every visit time'
  if (times.length > MAX_TIMES) return `At most ${MAX_TIMES} visits a day`
  const m = times.map(toMin).sort((a, b) => a - b)
  for (let i = 1; i < m.length; i++) if (m[i] - m[i - 1] < MIN_GAP) return `Visits of one day must be at least ${MIN_GAP} minutes apart`
  return null
}

/**
 * The pattern's times in line with the first visit's real time: "every N hours" is counted again from it, and chosen
 * times always include it.
 */
export function alignTimes(p: SchedPattern, first: string): SchedPattern {
  if (!isMulti(p)) return { ...p, times: undefined, everyHours: undefined }
  const times = [...new Set(p.times!)].sort()
  if (times.includes(first)) return { ...p, times }
  if (p.everyHours) return { ...p, times: timesEvery(first, p.everyHours, times.length === Math.floor(24 / p.everyHours) ? undefined : times[times.length - 1]) }
  return { ...p, times: [...times, first].sort() }
}

function matches(p: SchedPattern, start: string, ymd: string) {
  if (p.kind === 'DAILY') return true
  if (p.kind === 'WEEKDAYS') return (p.daysOfWeek ?? []).includes(asDate(ymd).getUTCDay())
  const n = Math.max(1, Math.round(p.everyDays ?? 1))
  return Math.round((asDate(ymd).getTime() - asDate(start).getTime()) / DAY) % n === 0
}

/**
 * The schedule's visits between the dates from and to (inclusive), respecting the end rule counted from the start.
 * `time` = the time of a one-a-day schedule; `startTime` = on the first day, earlier times are not part of it.
 * `skip` holds whole days ('YYYY-MM-DD') and single visits ('YYYY-MM-DDTHH:mm').
 */
export function scheduleSlots(rule: SchedRule & { time: string; startTime?: string }, from: string, to: string): Slot[] {
  const skip = new Set(rule.skip ?? [])
  const times = isMulti(rule.pattern) ? [...rule.pattern.times!].sort() : [rule.time]
  const out: Slot[] = []
  let made = 0
  const last = rule.end.kind === 'UNTIL' && rule.end.until ? rule.end.until : null
  const max = rule.end.kind === 'COUNT' ? Math.max(1, rule.end.count ?? 1) : Infinity
  for (let i = 0; i < MAX_DAYS; i++) {
    const d = addDays(rule.start, i)
    if (d > to || (last && d > last) || made >= max) break
    if (!matches(rule.pattern, rule.start, d) || skip.has(d)) continue
    for (const t of times) {
      if (i === 0 && rule.startTime && t < rule.startTime) continue
      if (skip.has(`${d}T${t}`)) continue
      if (made >= max) break
      made++
      if (d >= from) out.push({ date: d, time: t })
    }
  }
  return out
}

/** The visit days between from and to (one entry a day, whatever the number of visits on it). */
export function scheduleDates(rule: SchedRule, from: string, to: string): string[] {
  return [...new Set(scheduleSlots({ ...rule, time: '00:00' }, from, to).map((s) => s.date))]
}

/** "every 6 hours (2:00 AM, 8:00 AM …)" / "3 times a day (…)"; '' for one visit a day */
export function describeTimes(p: SchedPattern) {
  if (!isMulti(p)) return ''
  const list = [...p.times!].sort().map(hm12).join(', ')
  return `${p.everyHours ? `every ${p.everyHours} hours` : `${p.times!.length} times a day`} (${list})`
}

/** "Mon · Wed · Fri" / "Daily" / "Every 3 days" + the times of a day + the end ("10 visits", "until 30 Nov", "ongoing"). */
export function describeSchedule(p: SchedPattern, e: SchedEnd) {
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const what = p.kind === 'DAILY' ? 'Daily' : p.kind === 'EVERY_N' ? `Every ${p.everyDays ?? 1} days` : (p.daysOfWeek ?? []).slice().sort().map((d) => DAYS[d]).join(' · ') || 'No days'
  const until = e.kind === 'COUNT' ? `${e.count} visits` : e.kind === 'UNTIL' && e.until ? `until ${new Date(`${e.until}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : 'ongoing'
  return [what, describeTimes(p), until].filter(Boolean).join(' · ')
}

/** The rule with its time: several a day already name their times, one a day gets "· 10:00" after it. */
export const ruleText = (p: SchedPattern, e: SchedEnd, time?: string | null) => `${describeSchedule(p, e)}${!isMulti(p) && time ? ` · ${hm12(time)}` : ''}`
