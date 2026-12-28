import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarDays, CheckCircle2, Clock3, Inbox, Star, Users } from 'lucide-react'
import { requireWebUser } from '@/lib/auth'
import { getSettings } from '@/lib/settings'
import { ServiceType, User } from '@/lib/models'
import { FIELD_ROLES, can } from '@/lib/constants'
import { isoDay, cx } from '@/lib/format'
import { FEEDBACK_TAGS } from '@/lib/feedback'
import { feedbackReport, STAR_FILTERS } from '@/lib/services/feedback-report'
import { FOLLOW_UP, FOLLOW_UP_LABEL, followUpList, normaliseReviewFilter, reviewList, staffRatings, waitingCount, waitingList } from '@/lib/services/reviews'
import { AdminPage } from '@/components/admin/AdminPage'
import { Avatar, Card, Empty, Kpi, Tabs, btnClass } from '@/components/ui'
import { WhatsAppButton } from '@/components/client'
import { UrlDateRange, UrlSearch, UrlSelect } from '@/components/comms/UrlFilters'
import { CopyLinkButton, ReviewCard, Stars } from '@/components/reviews/ReviewCard'

export const metadata: Metadata = { title: 'Reviews' }

type SP = Promise<Record<string, string | undefined>>
type Tab = 'follow' | 'all' | 'waiting' | 'staff'

export default async function ReviewsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireWebUser()
  if (!can(user, 'reports.view') && !can(user, 'reviews.manage')) {
    return (
      <AdminPage title="Reviews">
        <Empty title="You do not have access to reviews" />
      </AdminPage>
    )
  }
  const canManage = can(user, 'reviews.manage')
  const canSend = canManage && can(user, 'messages.send')
  const sp = await searchParams
  // default window: the last 30 days
  const f = normaliseReviewFilter({ ...sp, from: sp.from ?? isoDay(Date.now() - 29 * 86400_000), to: sp.to ?? isoDay() })

  const all = { ...f, stars: undefined, status: undefined, q: undefined, staff: undefined, service: undefined }
  const [follow, kpi, waiting, settings] = await Promise.all([followUpList(all), feedbackReport(all), waitingCount(all), getSettings()])
  const phone = settings.general.hospitalPhone || ''
  const tab: Tab = (['follow', 'all', 'waiting', 'staff'] as const).includes(sp.tab as Tab) ? (sp.tab as Tab) : follow.length ? 'follow' : 'all'

  const keep = (t: Tab) => `/reviews?${new URLSearchParams({ tab: t, from: f.from, to: f.to }).toString()}`
  const k = kpi.kpi
  const [services, staff] = await Promise.all([
    ServiceType.find({ isActive: { $ne: false } }).sort({ sortOrder: 1, name: 1 }).select('code name').lean<any[]>(),
    User.find({ $or: [{ role: { $in: FIELD_ROLES } }, { roles: { $in: FIELD_ROLES } }], deletedAt: null }).sort({ name: 1 }).select('name').lean<any[]>(),
  ])
  const staffOpts = [{ value: '', label: 'all' }, ...staff.map((s) => ({ value: String(s._id), label: s.name }))]
  const svcOpts = [{ value: '', label: 'all' }, ...services.map((s) => ({ value: s.code, label: s.name }))]

  return (
    <AdminPage title="Reviews">
      <div className="flex flex-col gap-4">
        {/* the range at a glance */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          <Kpi label="Average rating" n={k.avg == null ? '—' : `${k.avg.toFixed(1)} ★`} color={k.avg == null ? '#0F172A' : k.avg >= 4.5 ? '#15803D' : k.avg >= 3.5 ? '#B45309' : '#B91C1C'} sub={`${k.n} review${k.n === 1 ? '' : 's'}`} />
          <Kpi label="Happy (4–5 ★)" n={k.happyPct == null ? '—' : `${k.happyPct}%`} color="#15803D" sub="of reviews" />
          <Kpi label="Needs follow-up" n={follow.length} color={follow.length ? '#B91C1C' : '#15803D'} sub={follow.length ? '1–2 ★ not resolved (any date)' : 'all handled'} href={keep('follow')} />
          <Kpi label="Response rate" n={k.responsePct == null ? '—' : `${k.responsePct}%`} sub={`of ${k.completed} completed visit${k.completed === 1 ? '' : 's'}`} />
          <Kpi label="Waiting for feedback" n={waiting} sub="completed, not rated" href={keep('waiting')} />
        </div>

        <Tabs
          active={tab}
          items={[
            { key: 'follow', label: 'Needs follow-up', href: keep('follow'), count: follow.length },
            { key: 'all', label: 'All reviews', href: keep('all') },
            { key: 'waiting', label: 'Waiting for feedback', href: keep('waiting') },
            { key: 'staff', label: 'Staff ratings', href: keep('staff') },
          ]}
        />

        {tab === 'follow' && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500">
              <Clock3 size={15} /> Every 1–2 ★ review that is not resolved yet, oldest first. Call the patient, write what was done, then mark it resolved.
            </div>
            {follow.length ? (
              <div className="grid items-start gap-4 2xl:grid-cols-2">
                {follow.map((r) => (
                  <ReviewCard key={r.id} r={r} canManage={canManage} followUp />
                ))}
              </div>
            ) : (
              <Card>
                <Empty icon={<CheckCircle2 size={26} />} title="Nothing to follow up" sub="Every low rating has been handled. New 1–2 ★ reviews appear here and in the bell." />
              </Card>
            )}
          </>
        )}

        {tab === 'all' && <AllTab f={f} canManage={canManage} staffOpts={staffOpts} svcOpts={svcOpts} phone={phone} />}
        {tab === 'waiting' && <WaitingTab f={f} canManage={canManage} canSend={canSend} svcOpts={svcOpts} />}
        {tab === 'staff' && <StaffTab f={f} svcOpts={svcOpts} />}
      </div>
    </AdminPage>
  )
}

type F = ReturnType<typeof normaliseReviewFilter>
type Opt = { value: string; label: string }[]

function Range({ f }: { f: F }) {
  return <UrlDateRange from={f.from} to={f.to} icon={<CalendarDays size={15} className="text-slate-500" />} />
}

async function AllTab({ f, canManage, staffOpts, svcOpts, phone }: { f: F; canManage: boolean; staffOpts: Opt; svcOpts: Opt; phone: string }) {
  const rows = await reviewList(f)
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Range f={f} />
        <UrlSelect param="stars" label="Stars" value={f.stars ?? ''} options={STAR_FILTERS.map((s) => ({ value: s.value, label: s.label }))} />
        <UrlSelect param="status" label="Follow-up" value={f.status ?? ''} options={[{ value: '', label: 'all' }, ...FOLLOW_UP.map((s) => ({ value: s, label: FOLLOW_UP_LABEL[s] }))]} />
        <UrlSelect param="staff" label="Staff" value={f.staff ?? ''} options={staffOpts} />
        <UrlSelect param="service" label="Service" value={f.service ?? ''} options={svcOpts} />
        <UrlSearch value={f.q} placeholder="Patient, phone, request no…" className="min-w-[220px] flex-1" />
      </div>
      {rows.length ? (
        <>
          <div className="text-[12.5px] text-slate-500">
            {rows.length >= 300 ? 'Newest 300' : `${rows.length} review${rows.length === 1 ? '' : 's'}`} · newest first
            {canManage && ' · switch on “Show on booking page” for good reviews with a comment'}
          </div>
          <div className="grid items-start gap-4 2xl:grid-cols-2">
            {rows.map((r) => (
              <ReviewCard key={r.id} r={r} canManage={canManage} phone={phone} />
            ))}
          </div>
        </>
      ) : (
        <Card>
          <Empty icon={<Star size={26} />} title="No reviews in this range" sub="Patients get their feedback link in the “visit completed” message." />
        </Card>
      )}
    </>
  )
}

async function WaitingTab({ f, canManage, canSend, svcOpts }: { f: F; canManage: boolean; canSend: boolean; svcOpts: Opt }) {
  const rows = await waitingList(f)
  const tone = { ok: 'text-[#15803D]', wait: 'text-[#B45309]', bad: 'text-[#B91C1C]' } as const
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Range f={f} />
        <UrlSelect param="service" label="Service" value={f.service ?? ''} options={svcOpts} />
        <UrlSearch value={f.q} placeholder="Patient, phone, request no…" className="min-w-[220px] flex-1" />
      </div>
      <Card pad={false}>
        {rows.length ? (
          <div className="hc-scroll overflow-x-auto">
            <table className="w-full min-w-[900px] text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-[.05em] text-slate-500">
                  <th className="px-5 pb-2 pt-4">Patient</th>
                  <th className="px-3 pb-2 pt-4">Visit</th>
                  <th className="px-3 pb-2 pt-4">Care team</th>
                  <th className="px-3 pb-2 pt-4">Completed</th>
                  <th className="px-3 pb-2 pt-4">Feedback request</th>
                  {canManage && <th className="px-3 pb-2 pr-5 pt-4 text-right">Remind</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 align-middle last:border-0">
                    <td className="px-5 py-2.5">
                      <div className="font-semibold">{r.patient}</div>
                      {r.phone && <div className="text-[12px] text-slate-500">{r.phone}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <Link href={`/requests/${r.id}`} className="font-semibold text-primary-700 hover:underline">
                        {r.requestNo}
                      </Link>
                      <div className="max-w-[200px] truncate text-[12px] text-slate-500">{r.service}</div>
                    </td>
                    <td className="max-w-[200px] px-3 py-2.5 text-slate-700">{r.staff || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{r.completed}</td>
                    <td className="px-3 py-2.5">{r.sent ? <span className={cx('font-semibold', tone[r.sent.tone])}>{r.sent.text}</span> : <span className="text-slate-400">not sent</span>}</td>
                    {canManage && (
                      <td className="px-3 py-2.5 pr-5">
                        <div className="flex justify-end gap-1.5">
                          <CopyLinkButton id={r.id} />
                          {canSend && !r.optOut ? (
                            <WhatsAppButton requestId={r.id} templateKey="patient_completed" kind="g" size="sm">
                              WhatsApp
                            </WhatsAppButton>
                          ) : (
                            r.optOut && <span className="self-center text-[12px] text-slate-400">no WhatsApp (opted out)</span>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={<Inbox size={26} />} title="Nobody is waiting" sub="Every completed visit in this range has feedback." />
        )}
      </Card>
      {canSend && <div className="text-[12px] text-slate-500">WhatsApp sends the “visit completed” message again with the patient&apos;s feedback link — it waits in the Outbox for approval like every WhatsApp.</div>}
    </>
  )
}

async function StaffTab({ f, svcOpts }: { f: F; svcOpts: Opt }) {
  const { ranked, few } = await staffRatings(f)
  const row = (s: (typeof ranked)[number], i: number | null) => (
    <tr key={s.id} className="border-b border-slate-100 align-middle last:border-0">
      <td className="w-10 px-5 py-2.5 text-[13px] font-bold text-slate-400">{i == null ? '' : i + 1}</td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <Avatar name={s.name} photo={s.photoUrl} size={34} />
          <div className="min-w-0">
            <Link href={`/reviews?${new URLSearchParams({ tab: 'all', from: f.from, to: f.to, staff: s.id }).toString()}`} className="font-semibold text-slate-900 hover:text-primary-700 hover:underline">
              {s.name}
            </Link>
            {s.designation && <div className="truncate text-[12px] text-slate-500">{s.designation}</div>}
          </div>
        </div>
      </td>
      <td className="whitespace-nowrap px-3 py-2.5">
        <Stars n={Math.round(s.avg)} size={14} /> <span className="ml-1 font-bold">{s.avg.toFixed(1)}</span>
      </td>
      <td className="px-3 py-2.5 font-semibold">{s.n}</td>
      <td className={cx('px-3 py-2.5 font-semibold', s.low ? 'text-[#B91C1C]' : 'text-slate-400')}>{s.low || '—'}</td>
      <td className="px-3 py-2.5">
        <div className="flex flex-wrap gap-1">
          {s.top.map((t) => {
            const tag = FEEDBACK_TAGS.find((x) => x.key === t.key)
            return (
              <span key={t.key} className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', tag?.good ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]')}>
                {tag?.en ?? t.key} · {t.n}
              </span>
            )
          })}
          {!s.top.length && <span className="text-slate-400">—</span>}
        </div>
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 pr-5 text-slate-500">{s.last}</td>
    </tr>
  )
  const head = (
    <thead>
      <tr className="border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-[.05em] text-slate-500">
        <th className="px-5 pb-2 pt-4">#</th>
        <th className="px-3 pb-2 pt-4">Staff</th>
        <th className="px-3 pb-2 pt-4">Average</th>
        <th className="px-3 pb-2 pt-4">Reviews</th>
        <th className="px-3 pb-2 pt-4">1–2 ★</th>
        <th className="px-3 pb-2 pt-4">Most picked</th>
        <th className="px-3 pb-2 pr-5 pt-4">Last review</th>
      </tr>
    </thead>
  )
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Range f={f} />
        <UrlSelect param="service" label="Service" value={f.service ?? ''} options={svcOpts} />
        <span className="text-[12.5px] text-slate-500">Each review counts for everyone on the visit&apos;s team. Ranked with at least 3 reviews.</span>
      </div>
      <Card pad={false}>
        {ranked.length || few.length ? (
          <div className="hc-scroll overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              {head}
              <tbody>
                {ranked.map((s, i) => row(s, i))}
                {few.length > 0 && (
                  <tr>
                    <td colSpan={7} className="bg-slate-50 px-5 py-2 text-[11px] font-bold uppercase tracking-[.05em] text-slate-500">
                      Fewer than 3 reviews
                    </td>
                  </tr>
                )}
                {few.map((s) => row(s, null))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={<Users size={26} />} title="No ratings in this range" />
        )}
      </Card>
      <div className="text-right">
        <Link href={`/reports?view=feedback&from=${f.from}&to=${f.to}`} className={btnClass('ghost', 'sm')}>
          Full feedback report & Excel →
        </Link>
      </div>
    </>
  )
}
