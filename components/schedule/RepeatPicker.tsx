'use client'
// How a visit repeats: how many visits a day (once · every few hours · at set times), on which days (every day · chosen
// weekdays · every N days), and until: a number of visits · a date · ongoing. Several a day can also be for one day or the
// next 24 hours only. Shows the next visits live. Used by the New request form ("Repeating"), the request page ("Repeat on
// a schedule") and the schedule page (change).
import { useState } from 'react'
import { AlertTriangle, CalendarClock, Plus, X } from 'lucide-react'
import { addDays, describeSchedule, HOUR_STEPS, hm12, isMulti, MAX_TIMES, ruleText, scheduleSlots, timesEvery, timesProblem, toMin, type SchedEnd, type SchedPattern } from '@/lib/schedule-dates'

export type Repeat = {
  kind: SchedPattern['kind']
  days: number[]
  every: string
  endKind: SchedEnd['kind']
  count: string
  until: string
  /** visits in a day */
  perDay: 'ONCE' | 'HOURS' | 'TIMES'
  hours: number
  /** every few hours: the last time of the day ('' = round the clock) */
  lastTime: string
  /** set times, besides the first visit's own time */
  times: string[]
  /** several a day: for this day only · the next 24 hours · several days */
  span: 'DAY' | 'H24' | 'DAYS'
}
export const REPEAT_DEFAULT: Repeat = { kind: 'WEEKDAYS', days: [], every: '2', endKind: 'ONGOING', count: '10', until: '', perDay: 'ONCE', hours: 6, lastTime: '', times: [], span: 'DAY' }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A saved schedule → the picker (to change it) */
export function repeatFrom(pattern: SchedPattern, end: SchedEnd, time: string): Repeat {
  const times = isMulti(pattern) ? [...pattern.times!].sort() : []
  const h = pattern.everyHours
  return {
    ...REPEAT_DEFAULT,
    kind: pattern.kind,
    days: pattern.daysOfWeek ?? [],
    every: String(pattern.everyDays ?? 2),
    endKind: end.kind,
    count: String(end.count ?? 10),
    until: end.until ?? '',
    perDay: !times.length ? 'ONCE' : h ? 'HOURS' : 'TIMES',
    hours: h ?? 6,
    lastTime: h && times.length !== Math.floor(24 / h) ? times[times.length - 1] : '',
    times: h ? [] : times.filter((t) => t !== time),
    span: 'DAYS',
  }
}

/** the visit times of a day, or why they aren't complete yet */
function dayTimes(v: Repeat, time?: string): string[] | string {
  if (!time) return 'Set the time of the first visit first (a slot or an exact time)'
  const list = v.perDay === 'HOURS' ? timesEvery(time, v.hours, v.lastTime || undefined) : [...new Set([time, ...v.times.filter(Boolean)])].sort()
  if (v.perDay === 'HOURS' && v.lastTime && toMin(v.lastTime) < toMin(time) + v.hours * 60) return `The last time must be at least ${v.hours} hours after the first visit (${hm12(time)})`
  if (v.perDay === 'TIMES' && list.length < 2) return 'Add the other visit times of the day'
  return timesProblem(list) ?? list
}

/** → the API's { pattern, end } (or the reason it isn't complete yet). `first` = the first visit's day and time */
export function repeatToInput(value: Repeat, first: { start: string; time?: string }): { pattern: SchedPattern; end: SchedEnd } | string {
  const v = { ...REPEAT_DEFAULT, ...value } // a draft saved before several-a-day existed
  let more: Pick<SchedPattern, 'times' | 'everyHours'> = {}
  if (v.perDay !== 'ONCE') {
    const t = dayTimes(v, first.time)
    if (typeof t === 'string') return t
    more = { times: t, ...(v.perDay === 'HOURS' ? { everyHours: v.hours } : {}) }
    if (v.span === 'DAY') {
      if (t.filter((x) => x >= first.time!).length < 2) return 'No other visit fits on this day — choose “Next 24 hours” or an earlier first visit'
      return { pattern: { kind: 'DAILY', ...more }, end: { kind: 'UNTIL', until: first.start } }
    }
    if (v.span === 'H24') return { pattern: { kind: 'DAILY', ...more }, end: { kind: 'COUNT', count: t.length } }
  }
  if (v.kind === 'WEEKDAYS' && !v.days.length) return 'Pick the days the visits repeat on'
  const every = Number(v.every)
  if (v.kind === 'EVERY_N' && !(every >= 1)) return 'Every how many days?'
  const count = Number(v.count)
  if (v.endKind === 'COUNT' && !(count >= 1)) return 'How many visits?'
  if (v.endKind === 'UNTIL' && !v.until) return 'Until which date?'
  return {
    pattern: { kind: v.kind, ...(v.kind === 'WEEKDAYS' ? { daysOfWeek: [...v.days].sort() } : {}), ...(v.kind === 'EVERY_N' ? { everyDays: every } : {}), ...more },
    end: { kind: v.endKind, ...(v.endKind === 'COUNT' ? { count } : {}), ...(v.endKind === 'UNTIL' ? { until: v.until } : {}) },
  }
}

const chip = (on: boolean) => `h-9 rounded-full px-3.5 text-[13px] font-semibold transition ${on ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-300 hover:ring-slate-400'}`
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const MAX_SHOWN = 12

export function RepeatPicker({
  value,
  onChange,
  start,
  time,
  after,
  durationMin,
}: {
  value: Repeat
  onChange: (v: Repeat) => void
  start: string
  /** the first visit's time (HH:mm) — the times of a day count from it */
  time?: string
  /** changing a schedule: today's times before this one (HH:mm) are over */
  after?: string
  /** to warn when a visit is longer than the gap to the next */
  durationMin?: number
}) {
  const v = { ...REPEAT_DEFAULT, ...value }
  const set = (p: Partial<Repeat>) => onChange({ ...v, ...p })
  const [adding, setAdding] = useState('')
  const multi = v.perDay !== 'ONCE'
  const ready = repeatToInput(v, { start, time })
  const slots = typeof ready === 'string' || !start ? [] : scheduleSlots({ start, startTime: after ?? (isMulti(ready.pattern) ? time : undefined), time: time || '00:00', pattern: ready.pattern, end: ready.end }, start, addDays(start, 120))
  const shown = slots.slice(0, multi ? MAX_SHOWN : 6)
  const byDay = shown.reduce<[string, string[]][]>((a, s) => {
    const last = a[a.length - 1]
    if (last?.[0] === s.date) last[1].push(s.time)
    else a.push([s.date, [s.time]])
    return a
  }, [])
  const times = typeof ready !== 'string' && ready.pattern.times ? ready.pattern.times.map(toMin) : []
  const gap = times.length > 1 ? Math.min(...times.slice(1).map((m, i) => m - times[i])) : 0
  const addTime = () => {
    if (!adding || adding === time || v.times.includes(adding)) return setAdding('')
    set({ times: [...v.times, adding].sort() })
    setAdding('')
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <span className="hc-label">Visits in a day</span>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ONCE', 'Once'],
              ['HOURS', 'Every few hours'],
              ['TIMES', 'At set times'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={v.perDay === k} className={chip(v.perDay === k)} onClick={() => set({ perDay: k })}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {v.perDay === 'HOURS' && (
        <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center gap-1.5 text-[13.5px]">
            <span className="mr-1">Every</span>
            {HOUR_STEPS.map((h) => (
              <button key={h} type="button" aria-pressed={v.hours === h} onClick={() => set({ hours: h })} className={`size-9 rounded-full text-[13px] font-bold transition ${v.hours === h ? 'bg-primary text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-slate-300 hover:ring-primary'}`}>
                {h}
              </button>
            ))}
            <span className="ml-1">hours{time ? `, from ${hm12(time)}` : ''}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" aria-pressed={!v.lastTime} className={chip(!v.lastTime)} onClick={() => set({ lastTime: '' })}>
              Day and night
            </button>
            <button type="button" aria-pressed={!!v.lastTime} className={chip(!!v.lastTime)} onClick={() => !v.lastTime && set({ lastTime: '21:00' })}>
              Daytime only, until
            </button>
            {v.lastTime && <input type="time" aria-label="Last visit time of the day" className="hc-input w-[130px]" value={v.lastTime} onChange={(e) => e.target.value && set({ lastTime: e.target.value })} />}
          </div>
        </div>
      )}

      {v.perDay === 'TIMES' && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          {time && (
            <span className="inline-flex h-9 items-center rounded-full bg-primary px-3 text-[13px] font-semibold text-white" title="The first visit's time — change it above">
              {hm12(time)} · first visit
            </span>
          )}
          {v.times
            .filter((t) => t !== time)
            .map((t) => (
              <span key={t} className="inline-flex h-9 items-center gap-1 rounded-full bg-white pl-3 pr-1 text-[13px] font-semibold text-slate-700 ring-1 ring-slate-300">
                {hm12(t)}
                <button type="button" aria-label={`Remove ${hm12(t)}`} onClick={() => set({ times: v.times.filter((x) => x !== t) })} className="flex size-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-[#B91C1C]">
                  <X size={13} />
                </button>
              </span>
            ))}
          {v.times.length < MAX_TIMES - 1 && (
            <span className="inline-flex items-center gap-1.5">
              <input
                type="time"
                aria-label="Another visit time"
                className="hc-input w-[130px]"
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addTime()
                  }
                }}
              />
              <button type="button" disabled={!adding} onClick={addTime} className="inline-flex h-9 items-center gap-1 rounded-full bg-white px-3 text-[13px] font-semibold text-primary-700 ring-1 ring-primary/40 hover:bg-primary-50 disabled:opacity-50">
                <Plus size={14} /> Add time
              </button>
            </span>
          )}
        </div>
      )}

      {multi && (
        <div>
          <span className="hc-label">For how long</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['DAY', 'This day only'],
                ['H24', 'Next 24 hours'],
                ['DAYS', 'Several days'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={v.span === k} className={chip(v.span === k)} onClick={() => set({ span: k, ...(k === 'DAYS' && v.kind === 'WEEKDAYS' && !v.days.length ? { kind: 'DAILY' as const } : {}) })}>
                {l}
              </button>
            ))}
          </div>
        </div>
      )}

      {(!multi || v.span === 'DAYS') && (
        <>
          <div>
            <span className="hc-label">Repeats</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['DAILY', 'Every day'],
                  ['WEEKDAYS', 'On chosen days'],
                  ['EVERY_N', 'Every few days'],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={v.kind === k} className={chip(v.kind === k)} onClick={() => set({ kind: k })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {v.kind === 'WEEKDAYS' && (
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d, i) => (
                <button key={d} type="button" aria-pressed={v.days.includes(i)} aria-label={d} onClick={() => set({ days: v.days.includes(i) ? v.days.filter((x) => x !== i) : [...v.days, i] })} className={`size-11 rounded-full text-[13px] font-bold transition ${v.days.includes(i) ? 'bg-primary text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-slate-300 hover:ring-primary'}`}>
                  {d.slice(0, 2)}
                </button>
              ))}
              <button type="button" onClick={() => set({ days: [0, 1, 2, 3, 4, 6] })} className="h-11 rounded-full px-3 text-[12px] font-semibold text-primary-700 hover:bg-primary-50">
                Sat–Thu
              </button>
              <button type="button" onClick={() => set({ days: [0, 2, 4] })} className="h-11 rounded-full px-3 text-[12px] font-semibold text-primary-700 hover:bg-primary-50">
                Sun · Tue · Thu
              </button>
            </div>
          )}
          {v.kind === 'EVERY_N' && (
            <label className="flex items-center gap-2 text-[13.5px]">
              Every
              <input className="hc-input w-20 text-center" inputMode="numeric" value={v.every} onChange={(e) => set({ every: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
              days
            </label>
          )}
          <div>
            <span className="hc-label">Ends</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" aria-pressed={v.endKind === 'COUNT'} className={chip(v.endKind === 'COUNT')} onClick={() => set({ endKind: 'COUNT' })}>
                After
              </button>
              {v.endKind === 'COUNT' && (
                <span className="flex items-center gap-1.5 text-[13px]">
                  <input aria-label="Number of visits" className="hc-input w-16 text-center" inputMode="numeric" value={v.count} onChange={(e) => set({ count: e.target.value.replace(/\D/g, '').slice(0, 3) })} /> {after ? 'more visits' : 'visits'}
                </span>
              )}
              <button type="button" aria-pressed={v.endKind === 'UNTIL'} className={chip(v.endKind === 'UNTIL')} onClick={() => set({ endKind: 'UNTIL' })}>
                On a date
              </button>
              {v.endKind === 'UNTIL' && <input type="date" aria-label="Last date" className="hc-input w-auto" min={start} value={v.until} onChange={(e) => set({ until: e.target.value })} />}
              <button type="button" aria-pressed={v.endKind === 'ONGOING'} className={chip(v.endKind === 'ONGOING')} onClick={() => set({ endKind: 'ONGOING' })}>
                Ongoing
              </button>
            </div>
          </div>
        </>
      )}

      <div className="rounded-lg bg-[#F0F9FF] px-3 py-2.5 text-[12.5px] ring-1 ring-[#BAE6FD]">
        {typeof ready === 'string' ? (
          <span className="text-[#0369A1]">{ready}</span>
        ) : (
          <>
            <div className="flex items-start gap-1.5 font-semibold text-[#0369A1]">
              <CalendarClock size={14} className="mt-0.5 flex-none" /> {multi ? describeSchedule(ready.pattern, ready.end) : ruleText(ready.pattern, ready.end, time)}
            </div>
            {!multi && shown.length > 0 && (
              <div className="mt-1 text-slate-600">
                Next: {shown.map((s) => fmtDay(s.date)).join(', ')}
                {slots.length > shown.length ? '…' : ''}
              </div>
            )}
            {multi && shown.length > 0 && (
              <ul className="mt-1.5 flex flex-col gap-0.5 text-slate-600">
                {byDay.map(([d, ts]) => (
                  <li key={d} className="flex gap-2">
                    <span className="w-[86px] flex-none font-semibold text-slate-700">{fmtDay(d)}</span>
                    <span>{ts.map(hm12).join(' · ')}</span>
                  </li>
                ))}
                {slots.length > shown.length && <li className="text-slate-400">and so on…</li>}
              </ul>
            )}
            {multi && ready.end.kind !== 'ONGOING' && <div className="mt-1 font-semibold text-slate-700">{slots.length} visits in all</div>}
            {gap > 0 && !!durationMin && durationMin > gap && (
              <div className="mt-1 flex items-center gap-1.5 font-semibold text-[#B45309]">
                <AlertTriangle size={13} className="flex-none" /> A visit takes {durationMin} min but the next one starts after {gap} min
              </div>
            )}
            <div className="mt-1 text-[11.5px] text-slate-500">
              Visits are made {multi ? '3 days' : '2 weeks'} ahead and confirmed. {multi ? 'Assign one team for all of them, or a different team for each time (day and night).' : 'They are given to the same team once you assign one.'}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
