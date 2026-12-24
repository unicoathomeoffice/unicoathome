// Reports → Feedback (server component): what patients said on their feedback page — KPIs, star mix, most-picked
// tags and every rating with its comment. Data: lib/services/feedback-report.ts.
import Link from 'next/link'
import { CalendarDays, FileSpreadsheet, Star } from 'lucide-react'
import { Card, CardHeader, Empty, HBars, Kpi, btnClass } from '@/components/ui'
import { UrlDateRange, UrlSelect } from '@/components/comms/UrlFilters'
import { PrintButton } from '@/components/reports/PrintButton'
import { cx } from '@/lib/format'
import { FEEDBACK_TAGS } from '@/lib/feedback'
import { STAR_FILTERS, type FeedbackFilter, type feedbackReport } from '@/lib/services/feedback-report'

type Data = Awaited<ReturnType<typeof feedbackReport>>

export function FeedbackFilters({ f, services, zones, staff }: { f: FeedbackFilter; services: { code: string; name: string }[]; zones: { name: string }[]; staff: { id: string; name: string }[] }) {
  const qs = new URLSearchParams({
    type: 'feedback',
    format: 'csv',
    from: f.from,
    to: f.to,
    ...(f.service ? { service: f.service } : {}),
    ...(f.zone ? { zone: f.zone } : {}),
    ...(f.stars ? { stars: f.stars } : {}),
    ...(f.staff ? { staff: f.staff } : {}),
  }).toString()
  return (
    <div className="no-print flex flex-wrap items-center gap-3">
      <UrlDateRange from={f.from} to={f.to} icon={<CalendarDays size={15} className="text-slate-500" />} />
      <UrlSelect param="stars" label="Stars" value={f.stars ?? ''} options={STAR_FILTERS.map((s) => ({ value: s.value, label: s.label }))} />
      <UrlSelect param="staff" label="Staff" value={f.staff ?? ''} options={[{ value: '', label: 'all' }, ...staff.map((s) => ({ value: s.id, label: s.name }))]} />
      <UrlSelect param="service" label="Service" value={f.service ?? ''} options={[{ value: '', label: 'all' }, ...services.map((s) => ({ value: s.code, label: s.name }))]} />
      <UrlSelect param="zone" label="Zone" value={f.zone ?? ''} options={[{ value: '', label: 'all' }, ...zones.map((z) => ({ value: z.name, label: z.name }))]} />
      <div className="flex-1" />
      <a href={`/api/v1/reports?${qs}`} className={btnClass('o', 'md')} title="Every feedback in the range · opens in Excel">
        <FileSpreadsheet size={16} /> Excel
      </a>
      <PrintButton />
    </div>
  )
}

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={13} className={i <= n ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300'} />
      ))}
    </span>
  )
}

export function FeedbackReport({ d, rangeText }: { d: Data; rangeText: string }) {
  const k = d.kpi
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <Kpi label="Responses" n={k.n} sub={rangeText} />
        <Kpi label="Average rating" n={k.avg == null ? '—' : `${k.avg.toFixed(1)} ★`} color={k.avg == null ? '#0F172A' : k.avg >= 4.5 ? '#15803D' : k.avg >= 3.5 ? '#B45309' : '#B91C1C'} sub="out of 5" />
        <Kpi label="Happy (4–5 ★)" n={k.happyPct == null ? '—' : `${k.happyPct}%`} color="#15803D" sub="of responses" />
        <Kpi label="Low (1–2 ★)" n={k.low} color={k.low ? '#B91C1C' : '#0F172A'} sub={k.low ? 'call these patients back' : 'none'} />
        <Kpi label="Response rate" n={k.responsePct == null ? '—' : `${k.responsePct}%`} sub={`of ${k.completed} completed visit${k.completed === 1 ? '' : 's'}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="break-inside-avoid">
          <CardHeader title="Star mix" sub="Every response in the range" />
          {k.n ? <HBars items={d.dist.map((x) => [`${x.stars} ★`, x.n] as [string, number])} color="#F59E0B" labelWidth={60} /> : <Empty title="No feedback in this range" />}
        </Card>
        <Card className="break-inside-avoid">
          <CardHeader title="What patients picked" sub="Quick-tap chips on the feedback page" />
          {d.tags.length ? (
            <div className="flex flex-wrap gap-2">
              {d.tags.map((t) => (
                <span key={t.key} className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold', t.good ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]')}>
                  {t.label} <span className="rounded-full bg-white/70 px-1.5 text-[11.5px]">{t.n}</span>
                </span>
              ))}
            </div>
          ) : (
            <div className="py-3 text-[13px] text-slate-400">No chips picked yet</div>
          )}
        </Card>
      </div>

      <Card className="break-inside-avoid" pad={false}>
        <div className="px-5 pt-5">
          <CardHeader title="All feedback" sub={d.rows.length >= 500 ? 'Newest 500 · the Excel export has every row' : 'Newest first'} />
        </div>
        {d.rows.length ? (
          <div className="hc-scroll overflow-x-auto">
            <table className="w-full min-w-[960px] text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-[.05em] text-slate-500">
                  <th className="px-5 pb-2">Received</th>
                  <th className="px-3 pb-2">Request</th>
                  <th className="px-3 pb-2">Patient</th>
                  <th className="px-3 pb-2">Care team</th>
                  <th className="px-3 pb-2">Rating</th>
                  <th className="px-3 pb-2 pr-5">What they said</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.id} className={cx('border-b border-slate-100 align-top last:border-0', r.rating <= 2 ? 'bg-[#FEF2F2]/60' : r.rating === 3 ? 'bg-[#FFFBEB]/60' : '')}>
                    <td className="whitespace-nowrap px-5 py-2.5 text-slate-500">{r.at}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Link href={`/requests/${r.id}`} className="font-semibold text-primary-700 hover:underline">
                        {r.requestNo}
                      </Link>
                      <div className="max-w-[160px] truncate text-[12px] text-slate-500">{r.service}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold">{r.patient}</div>
                      {r.uhid && <div className="text-[12px] text-slate-500">UHID {r.uhid}</div>}
                    </td>
                    <td className="max-w-[200px] px-3 py-2.5 text-slate-700">{r.staff || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Stars n={r.rating} /> <span className="ml-1 font-bold">{r.rating}</span>
                    </td>
                    <td className="px-3 py-2.5 pr-5">
                      {r.tags.length > 0 && (
                        <div className="mb-1 flex flex-wrap gap-1">
                          {r.tags.map((t) => {
                            const tag = FEEDBACK_TAGS.find((x) => x.key === t)
                            return (
                              <span key={t} className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', tag?.good ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]')}>
                                {tag?.en ?? t}
                              </span>
                            )
                          })}
                        </div>
                      )}
                      {r.comment ? <div className="leading-[19px] text-slate-700 [overflow-wrap:anywhere]">“{r.comment}”</div> : !r.tags.length && <span className="text-slate-400">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 pb-5">
            <Empty title="No feedback in this range" sub="Patients get the feedback link in the “visit completed” message." />
          </div>
        )}
      </Card>
    </div>
  )
}
