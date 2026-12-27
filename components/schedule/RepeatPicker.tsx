'use client'
// How a visit repeats, in three questions: 1 how often (once a day · every N hours · my own times) · 2 the first visit's
// time (the others follow by themselves; tap one to leave it out) · 3 for how long, and on which days. Below them the
// visits themselves, day by day. Used by the New request form ("Repeating"), the request page ("Repeat on a schedule")
// and the schedule page (change).
import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, CalendarClock, Check, Clock, ListPlus, Moon, Plus, Repeat2, Sun, X } from 'lucide-react'
import { addDays, HOUR_STEPS, hm12, isMulti, MAX_TIMES, scheduleSlots, timesProblem, toHm, toMin, type SchedEnd, type SchedPattern, type Slot } from '@/lib/schedule-dates'
import { isoDay } from '@/lib/format'

export type Repeat = {
  mode: 'ONCE' | 'HOURS' | 'TIMES'
  hours: number
  /** every N hours: the visits left out, counted from the first (1 = the next one) — they move along with the first time */
  off: number[]
  /** my own times: every time of the day, the first visit's included ('' = not filled in yet) */
  times: string[]
  /** my own times: the one chosen to start with ('' = by itself) */
  pick: string
  /** this day only · a number of days (1 = 24 hours) · a number of visits · until a date · no end */
  span: 'DAY' | 'DAYS' | 'COUNT' | 'UNTIL' | 'ONGOING'
  nDays: string
  count: string
  until: string
  /** weekdays with visits (all seven = every day) */
  days: number[]
  /** every N days instead of weekdays ('' = weekdays) */
  everyN: string
}
const ALL = [0, 1, 2, 3, 4, 5, 6]
export const REPEAT_DEFAULT: Repeat = { mode: 'ONCE', hours: 6, off: [], times: [], pick: '', span: 'DAYS', nDays: '7', count: '10', until: '', days: ALL, everyN: '' }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const QUICK = { once: [3, 5, 7, 14], multi: [1, 3, 5, 7] }

/** A saved schedule → the picker (to change it) */
export function repeatFrom(pattern: SchedPattern, end: SchedEnd, time: string): Repeat {
  const times = isMulti(pattern) ? [...pattern.times!].sort() : []
  const h = times.length ? pattern.everyHours : undefined
  return {
    ...REPEAT_DEFAULT,
    mode: !times.length ? 'ONCE' : h ? 'HOURS' : 'TIMES',
    hours: h ?? 6,
    off: h ? grid(time, h).flatMap((t, k) => (times.includes(t) ? [] : [k])) : [],
    times: h ? [] : times,
    span: end.kind,
    count: String(end.count ?? 10),
    until: end.until ?? '',
    days: pattern.kind === 'WEEKDAYS' ? (pattern.daysOfWeek ?? []) : ALL,
    everyN: pattern.kind === 'EVERY_N' && (pattern.everyDays ?? 1) > 1 ? String(pattern.everyDays) : '',
  }
}

/** A form draft saved by the first version of this picker. */
function fromOldDraft(o: any, time?: string): Repeat {
  const mode = o.perDay ?? 'ONCE'
  const hours = o.hours ?? 6
  const untouched = mode === 'ONCE' && o.kind === 'WEEKDAYS' && !o.days?.length
  return {
    ...REPEAT_DEFAULT,
    mode,
    hours,
    off: mode === 'HOURS' && o.lastTime && time ? grid(time, hours).flatMap((t, k) => (k && (t < time || t > o.lastTime) ? [k] : [])) : [],
    times: mode === 'TIMES' ? [...new Set([...(time ? [time] : []), ...(o.times ?? [])])].sort() : [],
    ...(mode !== 'ONCE' && o.span === 'DAY' ? { span: 'DAY' as const } : mode !== 'ONCE' && o.span === 'H24' ? { nDays: '1' } : untouched ? {} : { span: o.endKind ?? 'DAYS' }),
    count: o.count ?? '10',
    until: o.until ?? '',
    days: o.kind === 'WEEKDAYS' && o.days?.length ? o.days : ALL,
    everyN: o.kind === 'EVERY_N' && Number(o.every) > 1 ? String(o.every) : '',
  }
}
const norm = (value: Repeat, time?: string): Repeat => (value?.mode ? { ...REPEAT_DEFAULT, ...value } : fromOldDraft(value ?? {}, time))

/** every N hours: the times in the order they come, from the first visit on */
const grid = (first: string, hours: number) => Array.from({ length: Math.floor(24 / hours) }, (_, k) => toHm(toMin(first) + k * hours * 60))

type First = { start: string; time?: string; /** changing a schedule: today's times before this one are over */ after?: string }
type Result = { ok: true; pattern: SchedPattern; end: SchedEnd; slots: Slot[] } | { ok: false; at: 0 | 2 | 3; why: string }
const no = (at: 0 | 2 | 3, why: string): Result => ({ ok: false, at, why })

/** the first visit's weekday always has visits (that visit is one of them) */
const daysOn = (v: Repeat, f: First) => (f.after !== undefined || !f.start ? v.days : [...new Set([...v.days, new Date(`${f.start}T00:00:00Z`).getUTCDay()])]).slice().sort()

/** The choices as a rule with its visits — or what is missing, and at which question. */
function work(v: Repeat, f: First): Result {
  const multi = v.mode !== 'ONCE'
  let more: Pick<SchedPattern, 'times' | 'everyHours'> = {}
  if (!f.start) return no(0, 'Pick the day of the first visit')
  if (v.mode === 'HOURS') {
    if (!f.time) return no(2, 'Set the time of the first visit — the others fill in by themselves')
    const off = v.off.filter((k) => k > 0)
    const times = grid(f.time, v.hours)
      .filter((_, k) => !off.includes(k))
      .sort()
    if (times.length < 2) return no(2, 'Keep at least 2 times on, or choose “Once a day”')
    more = { times, ...(off.length ? {} : { everyHours: v.hours }) }
  }
  if (v.mode === 'TIMES') {
    if (v.times.some((t) => !t)) return no(2, 'Fill in every visit time')
    const times = f.time && !v.times.includes(f.time) ? [...v.times, f.time] : [...v.times]
    if (times.length < 2) return no(2, 'Add at least one more time, or choose “Once a day”')
    const why = timesProblem(times)
    if (why) return no(2, why)
    more = { times: times.sort() }
  }
  const perDay = more.times?.length ?? 1
  const n = Number(v.nDays)
  const short = multi && (v.span === 'DAY' || (v.span === 'DAYS' && n === 1)) // one day: the weekdays don't matter
  const days = daysOn(v, f)
  const everyN = Number(v.everyN)
  const daily = short || (everyN ? everyN === 1 : days.length === 7)
  if (!short && v.everyN !== '' && !(everyN >= 1)) return no(3, 'Every how many days?')
  if (!short && v.everyN === '' && !days.length) return no(3, 'Pick at least one day')
  const pattern: SchedPattern = { ...(daily ? { kind: 'DAILY' as const } : everyN ? { kind: 'EVERY_N' as const, everyDays: everyN } : { kind: 'WEEKDAYS' as const, daysOfWeek: days }), ...more }

  let end: SchedEnd
  if (v.span === 'DAY') end = multi ? { kind: 'UNTIL', until: f.start } : { kind: 'COUNT', count: 1 }
  else if (v.span === 'DAYS') {
    if (!(n >= 1)) return no(3, 'For how many days?')
    end = daily ? { kind: 'COUNT', count: n * perDay } : { kind: 'UNTIL', until: addDays(f.start, n - 1) }
  } else if (v.span === 'COUNT') {
    if (!(Number(v.count) >= 1)) return no(3, 'How many visits?')
    end = { kind: 'COUNT', count: Number(v.count) }
  } else if (v.span === 'UNTIL') {
    if (!v.until) return no(3, 'Until which date?')
    if (v.until < f.start) return no(3, 'That date is before the first visit')
    end = { kind: 'UNTIL', until: v.until }
  } else end = { kind: 'ONGOING' }

  const slots = scheduleSlots({ start: f.start, startTime: f.after ?? (multi ? f.time : undefined), time: f.time || '00:00', pattern, end }, f.start, addDays(f.start, end.kind === 'ONGOING' ? 30 : 800))
  if (f.after === undefined && slots.length < 2) return no(3, v.span === 'DAY' ? 'No other visit fits on this day — choose “24 hours” or an earlier first visit' : 'That is only one visit — choose a longer time')
  if (!slots.length) return no(3, 'No visits are left with these choices')
  return { ok: true, pattern, end, slots }
}

/** → the API's { pattern, end } (or the reason it isn't complete yet). `first` = the first visit's day and time */
export function repeatToInput(value: Repeat, first: First): { pattern: SchedPattern; end: SchedEnd } | string {
  const r = work(norm(value, first.time), first)
  return r.ok ? { pattern: r.pattern, end: r.end } : r.why
}

// ---------------------------------------------------------------- words
const asDay = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' })
const fmtDay = (d: string) => asDay(d, { weekday: 'short', day: 'numeric', month: 'short' })
/** "2 PM", "2:30 PM" */
const short12 = (t: string) => hm12(t).replace(':00 ', ' ')
const isDay = (t: string) => t >= '06:00' && t < '18:00'

/** "every 6 hours for 3 days", "2 times a day on Sun, Tue until 20 Dec" */
function sentence(v: Repeat, r: Extract<Result, { ok: true }>) {
  const n = Number(v.nDays)
  const p = r.pattern
  const how = v.mode === 'ONCE' ? 'once a day' : p.everyHours ? `every ${p.everyHours} hours` : `${p.times!.length} times a day`
  const on = p.kind === 'WEEKDAYS' ? `on ${p.daysOfWeek!.map((d) => DAYS[d]).join(', ')}` : p.kind === 'EVERY_N' ? `every ${p.everyDays} days` : ''
  const until = v.span === 'DAY' ? 'this day only' : v.span === 'DAYS' ? (n === 1 ? 'for 24 hours' : `for ${n} days`) : v.span === 'UNTIL' ? `until ${asDay(v.until, { day: 'numeric', month: 'short' })}` : v.span === 'ONGOING' ? 'until you stop it' : ''
  return [how, on, until].filter(Boolean).join(' · ')
}

// ---------------------------------------------------------------- pieces
function Step({ n, title, hint, problem, children }: { n: number; title: string; hint?: ReactNode; problem?: string | false; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="flex size-6 flex-none items-center justify-center rounded-full bg-primary text-[12px] font-bold text-white">{n}</span>
        <span className="text-[14.5px] font-bold text-slate-900">{title}</span>
        {hint && <span className="text-[12.5px] text-slate-500">{hint}</span>}
      </div>
      {children}
      {problem && (
        <div role="status" className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#B45309]">
          <AlertTriangle size={14} className="flex-none" /> {problem}
        </div>
      )}
    </section>
  )
}

const DayNight = ({ t, size = 14 }: { t: string; size?: number }) => (isDay(t) ? <Sun size={size} className="flex-none text-[#D97706]" aria-label="day" /> : <Moon size={size} className="flex-none text-[#4F46E5]" aria-label="night" />)
const tint = (t: string) => (isDay(t) ? 'bg-[#FFFBEB] text-[#78350F] ring-[#FDE68A]' : 'bg-[#EEF2FF] text-[#3730A3] ring-[#C7D2FE]')
const pill = (on: boolean) => `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3.5 text-[13.5px] font-semibold transition ${on ? 'bg-primary text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-primary-50 hover:ring-primary/50'}`

export function RepeatPicker({
  value,
  onChange,
  start,
  time,
  onTime,
  after,
  durationMin,
}: {
  value: Repeat
  onChange: (v: Repeat) => void
  /** the first visit's day */
  start: string
  /** the first visit's time (HH:mm) — the times of a day count from it */
  time?: string
  /** set the first visit's time; without it the time is fixed (the visit already has one) */
  onTime?: (t: string) => void
  /** changing a schedule: today's times before this one (HH:mm) are over */
  after?: string
  /** to warn when a visit is longer than the gap to the next */
  durationMin?: number
}) {
  const v = norm(value, time)
  const set = (p: Partial<Repeat>) => onChange({ ...v, ...p })
  const first: First = { start, time, after }
  const editing = after !== undefined
  const multi = v.mode !== 'ONCE'
  const r = work(v, first)
  const why = (at: number) => !r.ok && r.at === at && r.why

  // my own times: the first visit is the earliest — or the next one still to come today — unless another was tapped
  const filled = v.times.filter(Boolean).sort()
  const nowHm = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' })
  const isToday = start === isoDay()
  const want = v.mode !== 'TIMES' || !filled.length ? undefined : !editing && filled.includes(v.pick) ? v.pick : ((!editing && isToday && filled.find((t) => t > nowHm)) || filled[0])
  useEffect(() => {
    if (want && onTime && want !== time) onTime(want)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, time])

  function choose(mode: Repeat['mode'], hours = v.hours) {
    if (mode === 'TIMES' && v.mode !== 'TIMES') {
      const a = time || '08:00'
      return set({ mode, times: [a, toHm(toMin(a) + 720)].sort(), pick: time || '' })
    }
    // "this day only" and "24 hours" are for several visits a day
    const longer = mode === 'ONCE' && (v.span === 'DAY' || (v.span === 'DAYS' && v.nDays === '1'))
    set({ mode, hours, ...(hours !== v.hours || mode !== v.mode ? { off: [] } : {}), ...(longer ? { span: 'DAYS' as const, nDays: '7' } : {}) })
  }
  const editTime = (i: number, t: string) => set({ times: v.times.map((x, k) => (k === i ? t : x)), ...(v.pick && v.times[i] === v.pick ? { pick: t } : {}) })
  function addTime() {
    // the middle of the longest gap of the day, on the hour
    const m = filled.map(toMin)
    let best = [m[m.length - 1] ?? 480, 0]
    m.forEach((x, i) => {
      const gap = (i + 1 < m.length ? m[i + 1] : m[0] + 1440) - x
      if (gap > best[1]) best = [x, gap]
    })
    set({ times: [...v.times, toHm(Math.round((best[0] + (best[1] || 720) / 2) / 60) * 60)].sort() })
  }

  // how many visits each quick choice makes
  const countOf = (p: Partial<Repeat>) => {
    const x = work({ ...v, ...p }, first)
    return x.ok ? x.slots.length : 0
  }
  const dayN = multi ? countOf({ span: 'DAY' }) : 0
  const h24N = multi ? countOf({ span: 'DAYS', nDays: '1' }) : 0
  const is24 = v.span === 'DAYS' && v.nDays === '1'
  const sameDay = dayN > 0 && dayN === h24N // all the times fit in the first day: one choice for both
  const quick = multi ? QUICK.multi : QUICK.once
  const isQuick = v.span === 'DAY' || (v.span === 'DAYS' && quick.includes(Number(v.nDays)))
  const [other, setOther] = useState(false)
  const showOther = other || !isQuick
  const on = daysOn(v, first)
  const startDow = !editing && start ? new Date(`${start}T00:00:00Z`).getUTCDay() : -1

  // the visits, day by day
  const byDay = (r.ok ? r.slots : []).reduce<[string, string[]][]>((a, s) => {
    const last = a[a.length - 1]
    if (last?.[0] === s.date) last[1].push(s.time)
    else a.push([s.date, [s.time]])
    return a
  }, [])
  const last = r.ok ? r.slots[r.slots.length - 1] : null
  const mins = r.ok && r.pattern.times ? r.pattern.times.map(toMin) : []
  const gap = mins.length > 1 ? Math.min(...mins.map((m, i) => (i + 1 < mins.length ? mins[i + 1] : mins[0] + 1440) - m)) : 0

  const cards: { key: string; mode: Repeat['mode']; hours?: number; title: string; sub: string }[] = [
    { key: 'once', mode: 'ONCE', title: 'Once a day', sub: '1 visit' },
    ...[...HOUR_STEPS].reverse().map((h) => ({ key: `h${h}`, mode: 'HOURS' as const, hours: h, title: `Every ${h} hours`, sub: `${24 / h} visits a day` })),
    { key: 'own', mode: 'TIMES', title: 'My own times', sub: 'You choose' },
  ]
  const quickTimes = ['06:00', '08:00', '10:00', '14:00', '18:00', '20:00', '22:00'].filter((t) => !isToday || editing || t > nowHm)

  // the first visit's day, said plainly when it is not today (the form may have started on the first free online slot)
  const dayWord = (d: string) => (d === addDays(isoDay(), 1) ? 'tomorrow, ' : d === addDays(isoDay(), -1) ? 'yesterday, ' : '') + new Date(`${d}T12:00:00+06:00`).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short' })
  // after the first paint only: it depends on the clock (no server / browser mismatch)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const firstNote = !mounted || editing || !start ? null : !isToday ? `First visit is ${dayWord(start)}${time ? ` · ${hm12(time)}` : ''} — not today` : time && time < nowHm ? `${hm12(time)} has already passed today — the first visit would be in the past` : null

  return (
    <div className="@container flex flex-col gap-5">
      {firstNote && (
        <div role="status" className="flex items-start gap-2 rounded-xl bg-[#FFFBEB] px-3 py-2.5 text-[13px] font-semibold leading-[18px] text-[#92400E] ring-1 ring-[#FCD34D]">
          <CalendarClock size={16} className="mt-px flex-none" />
          <span>
            {firstNote}
            <span className="block font-normal text-[#A16207]">{isToday ? 'Pick a later time, or start on another day.' : 'To start today, change the day of the first visit to today.'}</span>
          </span>
        </div>
      )}
      <Step n={1} title="How often?">
        <div className="grid grid-cols-2 gap-2 @lg:grid-cols-4">
          {cards.map((c) => {
            const sel = v.mode === c.mode && (c.mode !== 'HOURS' || v.hours === c.hours)
            const Icon = c.mode === 'ONCE' ? Sun : c.mode === 'TIMES' ? ListPlus : Repeat2
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={sel}
                onClick={() => choose(c.mode, c.hours)}
                className={`relative flex min-h-[62px] flex-col items-start justify-center rounded-xl border-[1.5px] px-3 py-2 text-left transition ${sel ? 'border-primary bg-primary-50 shadow-sm' : 'border-slate-200 bg-white hover:border-primary/50'}`}
              >
                <span className={`text-[13.5px] font-bold ${sel ? 'text-primary-700' : 'text-slate-800'}`}>{c.title}</span>
                <span className="flex items-center gap-1 text-[12px] text-slate-500">
                  <Icon size={12} className="flex-none" /> {c.sub}
                </span>
                {sel && (
                  <span className="absolute right-1.5 top-1.5 flex size-[18px] items-center justify-center rounded-full bg-primary text-white">
                    <Check size={11} strokeWidth={3.5} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </Step>

      <Step n={2} title={v.mode === 'TIMES' ? 'What times?' : multi ? 'What time is the first visit?' : 'What time?'} problem={why(2)}>
        {v.mode !== 'TIMES' &&
          (onTime ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <input type="time" aria-label="Time of the first visit" className="hc-input !h-11 !w-[150px] !text-[15px] font-semibold" value={time ?? ''} onChange={(e) => onTime(e.target.value)} />
              {!time &&
                quickTimes.map((t) => (
                  <button key={t} type="button" onClick={() => onTime(t)} className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold ring-1 transition hover:brightness-95 ${tint(t)}`}>
                    <DayNight t={t} /> {short12(t)}
                  </button>
                ))}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[13.5px] text-slate-600">
              <Clock size={15} className="flex-none text-slate-400" /> {time ? <b className="text-slate-900">{hm12(time)}</b> : 'Not set'} <span>· the time of this visit</span>
            </div>
          ))}

        {v.mode === 'ONCE' && !time && <div className="text-[12.5px] text-slate-500">You can leave it empty: visits are then planned at 10:00 AM.</div>}

        {v.mode === 'HOURS' && time && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {grid(time, v.hours).map((t, k) => {
                const isOff = v.off.includes(k) && k > 0
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={k === 0}
                    aria-pressed={!isOff}
                    aria-label={`${hm12(t)}${k === 0 ? ', first visit' : isOff ? ', left out' : ''}`}
                    onClick={() => set({ off: isOff ? v.off.filter((x) => x !== k) : [...v.off, k] })}
                    className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-[13.5px] font-semibold ring-1 transition ${isOff ? 'bg-white text-slate-400 line-through ring-slate-200' : `${tint(t)} enabled:hover:brightness-95`}`}
                  >
                    <DayNight t={t} /> {short12(t)}
                    {k === 0 && <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10.5px] font-bold">first</span>}
                  </button>
                )
              })}
            </div>
            <div className="text-[12.5px] text-slate-500">Tap a time to leave it out, for example no visit at night.</div>
          </>
        )}

        {v.mode === 'TIMES' && (
          <>
            <div className="flex flex-wrap gap-2">
              {v.times.map((t, i) => {
                const fixed = !onTime && t === time
                return (
                  <div key={i} className={`flex flex-col rounded-xl p-1.5 ring-1 ${t ? tint(t) : 'bg-white ring-slate-200'}`}>
                    <div className="flex items-center gap-1">
                      <span className="pl-1">{t ? <DayNight t={t} size={16} /> : <Clock size={16} className="text-slate-400" />}</span>
                      <input
                        type="time"
                        aria-label={`Visit time ${i + 1}`}
                        disabled={fixed}
                        className="hc-input !w-[124px] !px-2 font-semibold"
                        value={t}
                        onChange={(e) => editTime(i, e.target.value)}
                      />
                      {v.times.length > 1 && !fixed && (
                        <button type="button" aria-label={`Remove ${t ? hm12(t) : 'this time'}`} onClick={() => set({ times: v.times.filter((_, k) => k !== i), ...(t === v.pick ? { pick: '' } : {}) })} className="flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-[#B91C1C]">
                          <X size={15} />
                        </button>
                      )}
                    </div>
                    {!editing && t && (
                      t === time ? (
                        <span className="px-1 pt-1 text-[11.5px] font-bold">first visit</span>
                      ) : onTime ? (
                        <button type="button" onClick={() => set({ pick: t })} className="px-1 pt-1 text-left text-[11.5px] font-semibold text-slate-500 hover:text-primary-700 hover:underline">
                          start with this one
                        </button>
                      ) : null
                    )}
                  </div>
                )
              })}
              {v.times.length < MAX_TIMES && (
                <button type="button" onClick={addTime} className="inline-flex min-h-[52px] items-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-primary/50 px-4 text-[13.5px] font-semibold text-primary-700 hover:bg-primary-50">
                  <Plus size={16} /> Add a time
                </button>
              )}
            </div>
          </>
        )}
      </Step>

      <Step n={3} title="For how long?" problem={why(3)}>
        <div className="flex flex-wrap gap-1.5">
          {multi && (dayN > 0 || v.span === 'DAY') && (
            <button type="button" aria-pressed={v.span === 'DAY' || (sameDay && is24)} className={pill(!showOther && (v.span === 'DAY' || (sameDay && is24)))} onClick={() => (setOther(false), set({ span: 'DAY' }))}>
              This day only <Num n={dayN} />
            </button>
          )}
          {quick
            .filter((n) => n !== 1 || !sameDay)
            .map((n) => {
              const sel = !showOther && v.span === 'DAYS' && Number(v.nDays) === n
              return (
                <button key={n} type="button" aria-pressed={sel} className={pill(sel)} onClick={() => (setOther(false), set({ span: 'DAYS', nDays: String(n) }))}>
                  {n === 1 ? '24 hours' : `${n} days`} <Num n={countOf({ span: 'DAYS', nDays: String(n) })} />
                </button>
              )
            })}
          <button type="button" aria-pressed={showOther} className={pill(showOther)} onClick={() => !showOther && (setOther(true), set({ span: 'DAYS', nDays: '10' }))}>
            Other…
          </button>
        </div>

        {showOther && (
          <div className="flex flex-col gap-2.5 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <div className="grid grid-cols-2 gap-1.5 @md:grid-cols-4">
              {(
                [
                  ['DAYS', 'Number of days'],
                  ['COUNT', 'Number of visits'],
                  ['UNTIL', 'Until a date'],
                  ['ONGOING', 'No end date'],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={v.span === k} onClick={() => (setOther(true), set({ span: k }))} className={`min-h-11 rounded-lg px-2 text-[13px] font-semibold transition ${v.span === k ? 'bg-white text-primary-700 shadow-sm ring-[1.5px] ring-primary' : 'text-slate-600 hover:bg-white'}`}>
                  {l}
                </button>
              ))}
            </div>
            {v.span === 'DAYS' && (
              <label className="flex items-center gap-2 text-[13.5px]">
                For <input aria-label="Number of days" className="hc-input !h-11 !w-20 text-center font-semibold" inputMode="numeric" value={v.nDays} onChange={(e) => set({ nDays: e.target.value.replace(/\D/g, '').slice(0, 3) })} /> days
              </label>
            )}
            {v.span === 'COUNT' && (
              <label className="flex items-center gap-2 text-[13.5px]">
                Stop after <input aria-label="Number of visits" className="hc-input !h-11 !w-20 text-center font-semibold" inputMode="numeric" value={v.count} onChange={(e) => set({ count: e.target.value.replace(/\D/g, '').slice(0, 3) })} /> {editing ? 'more visits' : 'visits'}
              </label>
            )}
            {v.span === 'UNTIL' && (
              <label className="flex items-center gap-2 text-[13.5px]">
                Last day <input type="date" aria-label="Last date" className="hc-input !h-11 !w-auto font-semibold" min={start} value={v.until} onChange={(e) => set({ until: e.target.value })} />
              </label>
            )}
            {v.span === 'ONGOING' && <div className="text-[13px] text-slate-600">Visits go on until you stop the schedule.</div>}
          </div>
        )}

        {!(multi && (v.span === 'DAY' || is24)) &&
          (v.everyN !== '' ? (
            <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
              Visits every
              <input aria-label="Every how many days" className="hc-input !h-11 !w-16 text-center font-semibold" inputMode="numeric" value={v.everyN.trim()} onChange={(e) => set({ everyN: e.target.value.replace(/\D/g, '').slice(0, 2) || ' ' })} />
              days
              <button type="button" onClick={() => set({ everyN: '', days: ALL })} className="h-11 rounded-lg px-2 text-[13px] font-semibold text-primary-700 hover:underline">
                Choose weekdays
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="grid max-w-[345px] grid-cols-7 gap-1">
                {DAYS.map((d, i) => {
                  const sel = on.includes(i)
                  const fixed = i === startDow
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={sel}
                      aria-label={d}
                      title={fixed ? 'The first visit is on this day' : undefined}
                      onClick={() => !fixed && set({ days: sel ? v.days.filter((x) => x !== i) : [...v.days, i].sort() })}
                      className={`aspect-square w-full max-w-[46px] rounded-full text-[12.5px] font-bold transition ${sel ? 'bg-primary text-white shadow-sm' : 'bg-white text-slate-400 ring-1 ring-slate-200 hover:ring-primary'} ${fixed ? 'cursor-default ring-2 ring-primary/40 ring-offset-1' : ''}`}
                    >
                      {d}
                    </button>
                  )
                })}
              </div>
              <div className="text-[12.5px] text-slate-500">
                {on.length === 7 ? 'Every day. Tap a day to leave it out' : 'Only on the blue days'}, or{' '}
                <button type="button" onClick={() => set({ everyN: '2' })} className="font-semibold text-primary-700 hover:underline">
                  every 2nd or 3rd day
                </button>
              </div>
            </div>
          ))}
      </Step>

      <div className="overflow-hidden rounded-xl ring-1 ring-[#BAE6FD]">
        <div className="flex items-center gap-2.5 bg-[#E0F2FE] px-3.5 py-2.5 text-[#075985]">
          <CalendarClock size={18} className="flex-none" />
          {r.ok ? (
            <div className="min-w-0 text-[13.5px]">
              <b className="text-[15px]">{r.end.kind === 'ONGOING' ? 'Repeating' : `${r.slots.length} visit${r.slots.length === 1 ? '' : 's'}`}</b> · {sentence(v, r)}
            </div>
          ) : (
            <div className="text-[13.5px] font-semibold">{r.at === 0 ? r.why : `Your visits show here after question ${r.at}`}</div>
          )}
        </div>
        {r.ok && (
          <div className="flex flex-col gap-2 bg-white px-3.5 py-3 text-[13px]">
            {multi ? (
              <ul className="flex flex-col gap-1.5">
                {byDay.slice(0, 4).map(([d, ts]) => (
                  <li key={d} className="flex gap-2">
                    <span className="w-[84px] flex-none pt-[3px] font-semibold text-slate-700">{fmtDay(d)}</span>
                    <span className="flex flex-wrap gap-1">
                      {ts.map((t) => (
                        <span key={t} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-[3px] text-[12px] font-semibold ring-1 ${tint(t)}`}>
                          <DayNight t={t} size={11} /> {short12(t)}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-wrap gap-1">
                {byDay.slice(0, 7).map(([d]) => (
                  <span key={d} className="rounded-md bg-slate-50 px-2 py-1 text-[12px] font-semibold text-slate-700 ring-1 ring-slate-200">
                    {fmtDay(d)}
                  </span>
                ))}
              </div>
            )}
            {(r.end.kind === 'ONGOING' || byDay.length > (multi ? 4 : 7)) && (
              <div className="text-slate-500">
                {r.end.kind === 'ONGOING' ? 'and so on…' : `+ ${byDay.length - (multi ? 4 : 7)} more day${byDay.length - (multi ? 4 : 7) === 1 ? '' : 's'}`}
                {last && r.end.kind !== 'ONGOING' && (
                  <>
                    {' '}
                    · last visit{' '}
                    <b className="text-slate-700">
                      {fmtDay(last.date)}
                      {time ? `, ${short12(last.time)}` : ''}
                    </b>
                  </>
                )}
              </div>
            )}
            {gap > 0 && !!durationMin && durationMin > gap && (
              <div className="flex items-center gap-1.5 font-semibold text-[#B45309]">
                <AlertTriangle size={14} className="flex-none" /> A visit takes {durationMin} min but the next one starts after {gap} min
              </div>
            )}
            {multi && <div className="text-[12px] text-slate-500">You can give each time its own team when you assign (day and night staff).</div>}
          </div>
        )}
      </div>
    </div>
  )
}

/** the number of visits of a choice, small after its name */
const Num = ({ n }: { n: number }) => (n ? <span className="text-[11.5px] font-medium opacity-70">· {n} visits</span> : null)
