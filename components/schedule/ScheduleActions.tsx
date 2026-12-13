'use client'
// Schedule controls: Pause · Resume · Stop · Skip a date (or one visit of it) · Change the days / times / end.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarX2, Loader2, Pause, Pencil, Play, Square } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { isoDay } from '@/lib/format'
import { hm12, type SchedEnd, type SchedPattern } from '@/lib/schedule-dates'
import { RepeatPicker, repeatFrom, repeatToInput, type Repeat } from './RepeatPicker'
import { DeleteScheduleButton } from './DeleteSchedule'

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export function ScheduleActions({ id, status, canManage, pattern, end, time, startsOn, dates, visits = [], name = 'Schedule' }: { id: string; status: string; canManage: boolean; pattern: SchedPattern; end: SchedEnd; time: string; /** its first visit is still to come: that day */ startsOn?: string | null; dates: string[]; /** several a day: the coming visits (YYYY-MM-DDTHH:mm), to skip just one */ visits?: string[]; name?: string }) {
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [skip, setSkip] = useState(dates[0] ?? '')
  const [t, setT] = useState(time)
  const [rep, setRep] = useState<Repeat>(() => repeatFrom(pattern, end, time))
  const [now, setNow] = useState('') // HH:mm in Dhaka when editing was opened: a change counts from now
  // the days to skip, with the visits of each day when there are several
  const skipDay = skip.slice(0, 10)
  // a schedule that has not started still starts on its first day; a running one changes from now
  const later = !!startsOn && (startsOn > isoDay() || t > now)
  const first = { start: later ? startsOn : isoDay(), time: t || undefined, after: later ? t : now }
  const ready = repeatToInput(rep, first)

  function openEdit() {
    setRep(repeatFrom(pattern, end, time))
    setT(time)
    setNow(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }))
    setEditing(true)
  }

  async function act(body: Record<string, unknown>, ok: string, method: 'POST' | 'PATCH' = 'POST') {
    setBusy(String(body.action ?? 'edit'))
    try {
      const r = await api<{ cancelled?: number; made?: number }>(`/schedules/${id}`, { method, body })
      toast(`${ok}${r.cancelled ? ` · ${r.cancelled} visit${r.cancelled === 1 ? '' : 's'} cancelled` : ''}${r.made ? ` · ${r.made} visit${r.made === 1 ? '' : 's'} made` : ''}`, 'ok')
      setEditing(false)
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(null)
    }
  }

  if (!canManage) return <aside className="rounded-2xl bg-white p-4 text-[13px] text-slate-500 shadow-card ring-1 ring-slate-200/70">Only coordinators change schedules.</aside>
  const ended = status === 'ENDED'
  return (
    <aside className="flex flex-col gap-3 self-start rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/70">
      <div className="text-[15px] font-bold">Manage</div>
      {!ended && (
        <div className="grid grid-cols-2 gap-2">
          {status === 'ACTIVE' ? (
            <button type="button" disabled={!!busy} className={btnClass('o', 'sm')} onClick={() => confirm('Pause this schedule? Coming visits that have not started are cancelled.') && act({ action: 'pause' }, 'Paused')}>
              {busy === 'pause' ? <Loader2 size={14} className="animate-spin" /> : <Pause size={14} />} Pause
            </button>
          ) : (
            <button type="button" disabled={!!busy} className={btnClass('p', 'sm')} onClick={() => act({ action: 'resume' }, 'Resumed')}>
              {busy === 'resume' ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Resume
            </button>
          )}
          <button type="button" disabled={!!busy} className={btnClass('o', 'sm', 'text-[#B91C1C]')} onClick={() => confirm('Stop this schedule for good? Coming visits that have not started are cancelled.') && act({ action: 'stop' }, 'Stopped')}>
            {busy === 'stop' ? <Loader2 size={14} className="animate-spin" /> : <Square size={14} />} Stop
          </button>
        </div>
      )}
      {!ended && dates.length > 0 && (
        <div className="rounded-lg bg-slate-50 p-3">
          <span className="hc-label">{visits.length ? 'Skip a day or one visit' : 'Skip one date'}</span>
          <div className="flex gap-2">
            <select className="hc-input min-w-0 flex-1" value={skip} onChange={(e) => setSkip(e.target.value)}>
              {dates
                .filter((d) => d >= isoDay())
                .flatMap((d) => [
                  <option key={d} value={d}>
                    {day(d)}
                    {visits.length ? ' · whole day' : ''}
                  </option>,
                  ...visits
                    .filter((x) => x.startsWith(d))
                    .map((x) => (
                      <option key={x} value={x}>
                        {day(d)} · {hm12(x.slice(11))} only
                      </option>
                    )),
                ])}
            </select>
            <button type="button" disabled={!!busy || !skip} className={btnClass('o', 'md', 'flex-none')} onClick={() => act({ action: 'skip', date: skipDay, time: skip.slice(11) || undefined }, `Skipped ${day(skipDay)}${skip.length > 10 ? ` ${hm12(skip.slice(11))}` : ''}`)}>
              {busy === 'skip' ? <Loader2 size={14} className="animate-spin" /> : <CalendarX2 size={14} />} Skip
            </button>
          </div>
        </div>
      )}
      {!ended && (
        <button type="button" className={btnClass('o', 'sm')} onClick={openEdit}>
          <Pencil size={14} /> Change days, times or end
        </button>
      )}
      <Drawer
        open={editing}
        onClose={() => setEditing(false)}
        title="Change the schedule"
        sub={name}
        width={600}
        footer={
          <>
            <button type="button" className={btnClass('o')} onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="button" disabled={!!busy || typeof ready === 'string'} className={btnClass('p', 'md', 'ml-auto')} onClick={() => typeof ready !== 'string' && act({ ...ready, time: t || undefined }, 'Schedule changed', 'PATCH')}>
              {busy === 'edit' && <Loader2 size={14} className="animate-spin" />} Save changes
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <RepeatPicker value={rep} onChange={setRep} {...first} onTime={setT} />
          <div className="text-[12.5px] text-slate-500">{later ? 'The schedule has not started yet: it keeps its first day.' : 'The change counts from now.'} Coming visits that have not started are replaced, and the patient is not sent a cancellation.</div>
        </div>
      </Drawer>
      {ended && <div className="text-[13px] text-slate-500">This schedule has ended. Use “Book again” on a visit to start a new one.</div>}
      <div className="mt-1 border-t border-slate-100 pt-3">
        <DeleteScheduleButton id={id} name={name} active={!ended} look="button" after="list" />
      </div>
    </aside>
  )
}
