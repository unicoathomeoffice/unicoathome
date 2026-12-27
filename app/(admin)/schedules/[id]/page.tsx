import Link from 'next/link'
import { CalendarClock } from 'lucide-react'
import { requireWebUser } from '@/lib/auth'
import { can } from '@/lib/constants'
import { isoDay } from '@/lib/format'
import { addDays, hm12 } from '@/lib/schedule-dates'
import { scheduleDetail } from '@/lib/services/schedules'
import { withSeriesLines } from '@/lib/services/updates'
import { getTemplate } from '@/lib/messaging'
import { ScheduleGroupText } from '@/components/schedule/ScheduleGroupText'
import { AdminPage } from '@/components/admin/AdminPage'
import { StatusChip } from '@/components/ui'
import { ScheduleActions } from '@/components/schedule/ScheduleActions'
import { cx, relDay, time } from '@/lib/format'

export const metadata = { title: 'Schedule · Unico HomeCare' }

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/** One repeating schedule: the rule, its visits (done and coming), the next planned dates, and the controls. */
export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireWebUser('requests.readAll')
  const { id } = await params
  const s = await scheduleDetail(id, user)
  const now = Date.now()
  // visits replaced by a change of the schedule (or cancelled by a pause) only confuse here; they stay in Requests
  const visits = s.visits.filter((v) => !v.replaced)
  const past = visits.filter((v) => v.at && new Date(v.at).getTime() <= now)
  const coming = visits.filter((v) => !v.at || new Date(v.at).getTime() > now)
  const standardText = withSeriesLines((await getTemplate('group_message')).body)
  const nextVisit = coming.find((v) => v.status !== 'CANCELLED') ?? [...past].reverse().find((v) => v.status !== 'CANCELLED')
  // the first visit is still ahead and not on the day the schedule was made: say so (the form may have picked tomorrow)
  const firstAt = s.startsOn ? coming.find((v) => v.status !== 'CANCELLED')?.at ?? null : null
  const lateStart = !!s.startsOn && !!s.madeOn && s.startsOn !== s.madeOn
  return (
    <AdminPage
      title={s.patient?.name ?? 'Schedule'}
      crumbs={
        <Link href="/schedules" className="hover:underline">
          Schedules
        </Link>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <section className="rounded-2xl bg-gradient-to-br from-[#E0F2FE] to-white p-4 ring-1 ring-[#BAE6FD]">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0369A1]">
              <CalendarClock size={16} /> {s.status === 'ACTIVE' ? 'Active' : s.status === 'PAUSED' ? 'Paused' : 'Ended'} schedule
            </div>
            <div className="mt-1 text-[20px] font-bold text-slate-900">
              {s.rule}
            </div>
            {lateStart && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#FFFBEB] px-2.5 py-1.5 text-[12.5px] font-semibold text-[#92400E] ring-1 ring-[#FCD34D]">
                <CalendarClock size={14} className="flex-none" />
                First visit {firstAt ? `${relDay(firstAt)} ${time(firstAt)}` : day(s.startsOn!)} — {s.startsOn === addDays(s.madeOn!, 1) ? 'the day after' : 'not the day'} this schedule was made
              </div>
            )}
            <div className="mt-1 text-[13.5px] text-slate-600">
              {s.services.join(', ')}
              {s.patient?.area ? ` · ${s.patient.area}` : ''} · Team: {s.team.length ? s.team.join(', ') : s.teams.some((t) => t.names.length) ? 'by time, below' : 'not set — assign one visit and choose every visit in this schedule'}
              {s.car?.needed ? ` · Unico car${s.car.pickupTime ? ` (pick-up ${hm12(s.car.pickupTime)}${s.multi ? ', moved with each visit' : ''})` : ''}` : ''}
            </div>
            {/* several visits a day: who goes at each time (day and night teams) */}
            {s.multi && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {s.teams.map((t) => (
                  <li key={t.time} className="rounded-lg bg-white px-3 py-1.5 text-[12.5px] ring-1 ring-[#BAE6FD]">
                    <b>{hm12(t.time)}</b> <span className={t.names.length ? 'text-slate-600' : 'font-semibold text-[#B45309]'}>{t.names.join(', ') || 'no team yet'}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/70">
            <div className="mb-2 text-[15px] font-bold">Coming visits</div>
            {!coming.length && !s.upcoming.length ? (
              <div className="text-[13px] text-slate-500">Nothing coming.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {coming.map((v) => (
                  <li key={v.id} className={cx('flex items-center gap-3 py-2 text-[13.5px]', v.status === 'CANCELLED' && 'opacity-60')}>
                    <span className="w-36 flex-none font-semibold">{v.at ? `${relDay(v.at)} ${time(v.at)}` : '—'}</span>
                    <Link href={`/requests/${v.id}`} className="font-medium text-primary-700 hover:underline">
                      {v.requestNo}
                    </Link>
                    <span className="ml-auto">
                      <StatusChip status={v.status as any} sm />
                    </span>
                  </li>
                ))}
                {s.upcoming.map((x) => (
                  <li key={`${x.date}T${x.time}`} className="flex items-center gap-3 py-2 text-[13.5px] text-slate-500">
                    <span className="w-36 flex-none">
                      {day(x.date)}
                      {s.multi ? ` ${hm12(x.time)}` : ''}
                    </span>
                    <span className="italic">planned — made {s.aheadDays === 14 ? '2 weeks' : `${s.aheadDays} days`} ahead</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ScheduleGroupText id={s.id} saved={s.groupText} standard={standardText} previewId={nextVisit?.id ?? null} canEdit={can(user, 'requests.manage') && s.status !== 'ENDED'} />

          <section className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/70">
            <div className="mb-2 text-[15px] font-bold">Past visits · {past.length}</div>
            {!past.length ? (
              <div className="text-[13px] text-slate-500">None yet.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {[...past].reverse().map((v) => (
                  <li key={v.id} className={cx('flex items-center gap-3 py-2 text-[13.5px]', v.status === 'CANCELLED' && 'opacity-60')}>
                    <span className="w-36 flex-none">{v.at ? `${relDay(v.at)} ${time(v.at)}` : '—'}</span>
                    <Link href={`/requests/${v.id}`} className="font-medium text-primary-700 hover:underline">
                      {v.requestNo}
                    </Link>
                    <span className="ml-auto">
                      <StatusChip status={v.status as any} sm />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <ScheduleActions
          id={s.id}
          status={s.status}
          canManage={can(user, 'requests.manage')}
          pattern={s.pattern}
          end={s.end}
          time={s.time}
          startsOn={s.startsOn}
          name={`${s.patient?.name ?? 'Patient'} · ${s.rule ?? ''}`}
          dates={[...new Set([...coming.filter((v) => v.at && v.status !== 'CANCELLED').map((v) => isoDay(v.at!)), ...s.upcoming.map((x) => x.date)])].sort()}
          visits={s.multi ? [...new Set([...coming.filter((v) => v.at && v.slot && v.status !== 'CANCELLED').map((v) => v.slot), ...s.upcoming.map((x) => `${x.date}T${x.time}`)])].sort() : []}
        />
      </div>
    </AdminPage>
  )
}
