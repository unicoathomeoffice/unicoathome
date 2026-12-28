// The dashboard's parts (app/(admin)/dashboard/page.tsx loads the data): the navy band with the greeting, the visits
// stage by stage and what needs attention; requests per day with the SLA figures; live now and escalations; services,
// zones and the maps budget. Server-safe (the clocks and count-up are small client parts).
import Link from 'next/link'
import { AlarmClock, CheckCircle2, ChevronRight, Hourglass, Map as MapIcon, MapPin, Siren, Stethoscope } from 'lucide-react'
import { HoverPrefetchLink } from '@/components/client/HoverPrefetchLink'
import { Avatar } from '@/components/ui'
import { Countdown, Elapsed } from '@/components/client'
import { CountUp } from '@/components/dashboard/CountUp'
import { STATUS_COLORS } from '@/lib/constants'
import { cx } from '@/lib/format'
import { dayGreeting } from '@/lib/reminders'
import type { dashboardData, Escalation } from '@/lib/services/dashboard'
import type { googleBudget } from '@/lib/maps-usage'

export type DashData = Awaited<ReturnType<typeof dashboardData>>
export type DashMaps = Awaited<ReturnType<typeof googleBudget>>
type Data = DashData
type Maps = DashMaps

const fToday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'long', day: 'numeric', month: 'long' })
const fDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short' })

export function DashboardView({ d, maps, name, compact, canAssign }: { d: Data; maps: Maps; name: string; compact?: boolean; canAssign: boolean }) {
  return (
    <div className={cx('hc-x flex min-h-full flex-col', compact ? 'gap-3' : 'gap-4')}>
      <Hero d={d} name={name} compact={compact} />

      <div className={cx('grid xl:grid-cols-[1.55fr_1fr]', compact ? 'gap-3' : 'gap-4')}>
        <section className="hc-card2 flex flex-col p-4">
          <Trend d={d} compact={compact} />
        </section>
        <LivePanel d={d} compact={compact} canAssign={canAssign} />
      </div>

      <div className={cx('grid md:grid-cols-2 xl:grid-cols-[1fr_1fr_.75fr]', compact ? 'gap-3' : 'gap-4')}>
        <section className="hc-card2 p-4">
          <CardTitle icon={<Stethoscope size={15} />} title="Services this week" meta={`${sum(d.svcWeek)} visits`} />
          <ShareBars items={d.svcWeek.slice(0, 5)} color="#0561D2" />
        </section>
        <section className="hc-card2 p-4">
          <CardTitle icon={<MapPin size={15} />} title="Top zones this week" meta={`${sum(d.zonesWeek)} visits`} />
          <ShareBars items={d.zonesWeek.slice(0, 5)} color="#3AB5A7" />
        </section>
        <MapsCard maps={maps} />
      </div>
    </div>
  )
}

const sum = (items: [string, number][]) => items.reduce((a, [, v]) => a + v, 0)

function CardTitle({ icon, title, meta }: { icon: React.ReactNode; title: string; meta?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="flex size-7 flex-none items-center justify-center rounded-lg bg-[#EEF3FA] text-[#0B2A5E]">{icon}</span>
      <div className="text-[14px] font-bold">{title}</div>
      {meta && <div className="ml-auto whitespace-nowrap text-[12px] text-slate-500">{meta}</div>}
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ the navy band
/** the greeting, the visits moving through the day (New → Completed) and what needs someone now */
function Hero({ d, name, compact }: { d: Data; name: string; compact?: boolean }) {
  const first = name.split(' ').find((w) => w.length > 2 && !/^(md|mst|mrs?|dr)\.?$/i.test(w)) ?? name.split(' ')[0]
  const urgent = d.escalations.filter((e) => e.kind === 'urgent').length
  const attention = d.kpis.overdue.n + d.kpis.awaiting.n + urgent
  const steps = [
    { label: 'New', n: d.kpis.fresh.n, sub: d.kpis.fresh.sub, dot: '#CBD5E1', href: '/requests?status=NEW,VERIFIED' },
    { label: 'Confirmed', n: d.kpis.confirmed.n, sub: d.kpis.confirmed.sub, dot: STATUS_COLORS.CONFIRMED[2], href: '/requests?status=CONFIRMED,RESCHEDULED' },
    { label: 'Assigned', n: d.kpis.assigned.n, sub: d.kpis.assigned.sub, dot: STATUS_COLORS.ASSIGNED[2], href: '/requests?status=ASSIGNED,ACCEPTED' },
    { label: 'In progress', n: d.kpis.inProgress.n, sub: d.kpis.inProgress.sub, dot: STATUS_COLORS.IN_PROGRESS[2], href: '/requests?status=EN_ROUTE,IN_PROGRESS' },
    { label: 'Completed', n: d.kpis.completed.n, sub: d.kpis.completed.sub, dot: STATUS_COLORS.COMPLETED[2], href: '/requests?status=COMPLETED' },
  ]
  const live = d.live.length
  return (
    <section
      className="relative overflow-hidden rounded-2xl text-white shadow-[0_10px_30px_rgba(10,36,82,.22)]"
      style={{ background: 'radial-gradient(circle at 96% -30%, rgba(20,172,194,.38), transparent 40%), radial-gradient(circle at 0% 130%, rgba(5,97,210,.5), transparent 45%), linear-gradient(120deg, #071A3D 0%, #0B2A5E 55%, #123A7C 100%)' }}
    >
      <div className={cx('flex flex-wrap items-stretch gap-x-5 gap-y-3 px-5', compact ? 'py-3' : 'py-4')}>
        {/* greeting */}
        <div className="flex min-w-[210px] flex-col justify-center">
          <div className="text-[12px] text-white/60">{fToday.format(new Date())}</div>
          <div className="mt-0.5 text-[21px] font-bold leading-tight">
            {dayGreeting()}, {first}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-white/75">
            {live > 0 ? (
              <>
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#3AD08F] opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex size-2 rounded-full bg-[#3AD08F]" />
                </span>
                {live} visit{live === 1 ? '' : 's'} on the go
              </>
            ) : (
              'No visits on the go right now'
            )}
          </div>
        </div>

        {/* the day's visits, stage by stage */}
        <nav className="flex min-w-[520px] flex-1 items-stretch rounded-xl bg-white/[.06] p-1 ring-1 ring-white/10" aria-label="Visits by stage">
          {steps.map((s, i) => (
            <div key={s.label} className="flex min-w-0 flex-1 items-center">
              <HoverPrefetchLink href={s.href} className="min-w-0 flex-1 rounded-lg px-3 py-1.5 transition hover:bg-white/10">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white/70">
                  <span className="size-2 flex-none rounded-full" style={{ background: s.dot }} />
                  {s.label}
                </div>
                <div className={cx('font-bold leading-[1.1] tabular-nums', compact ? 'text-[24px]' : 'text-[28px]')}>
                  <CountUp value={s.n} />
                </div>
                <div className="truncate text-[11.5px] text-white/55" title={s.sub}>
                  {s.sub}
                </div>
              </HoverPrefetchLink>
              {i < steps.length - 1 && <ChevronRight size={16} className="flex-none text-white/25" aria-hidden />}
            </div>
          ))}
        </nav>

        {/* what needs someone now */}
        <div className="flex w-[260px] flex-none flex-col rounded-xl bg-white p-2.5 text-[#0C1B3F] shadow-[0_6px_18px_rgba(0,0,0,.18)]">
          <div className="flex items-center gap-2 px-1 pb-1.5">
            <div className="text-[13px] font-bold">Needs attention</div>
            <span className={cx('ml-auto rounded-full px-2 py-0.5 text-[11.5px] font-bold', attention ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#DCFCE7] text-[#15803D]')}>{attention ? attention : 'All clear'}</span>
          </div>
          <AttentionRow href="/requests?status=ACCEPTED,EN_ROUTE" icon={<AlarmClock size={14} />} label="Overdue check-in" n={d.kpis.overdue.n} sub={d.kpis.overdue.n ? d.kpis.overdue.sub : 'none'} tone="red" />
          <AttentionRow
            href="/requests?status=ASSIGNED"
            icon={<Hourglass size={14} />}
            label="Awaiting accept"
            n={d.kpis.awaiting.n}
            sub={d.kpis.awaiting.dueAt ? <><Countdown to={d.kpis.awaiting.dueAt} overdueClassName="font-semibold text-[#B91C1C]" /> left</> : 'none pending'}
            tone="amber"
          />
          <AttentionRow href="/requests?status=NEW,VERIFIED" icon={<Siren size={14} />} label="Urgent, unconfirmed" n={urgent} sub={urgent ? 'confirm first' : 'none'} tone="red" />
        </div>
      </div>
    </section>
  )
}

function AttentionRow({ href, icon, label, n, sub, tone }: { href: string; icon: React.ReactNode; label: string; n: number; sub: React.ReactNode; tone: 'red' | 'amber' }) {
  const on = n > 0
  const c = !on ? 'bg-slate-100 text-slate-400' : tone === 'red' ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#FEF3C7] text-[#B45309]'
  return (
    <HoverPrefetchLink href={href} className="flex items-center gap-2.5 rounded-lg px-1 py-[3px] hover:bg-slate-50">
      <span className={cx('flex size-7 flex-none items-center justify-center rounded-lg', c)}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-semibold">{label}</div>
        <div className="truncate text-[11px] text-slate-500">{sub}</div>
      </div>
      <div className={cx('text-[17px] font-bold tabular-nums', on ? (tone === 'red' ? 'text-[#B91C1C]' : 'text-[#B45309]') : 'text-slate-300')}>{n}</div>
    </HoverPrefetchLink>
  )
}

// ------------------------------------------------------------------------------------------------ trend + SLA
function Trend({ d, compact }: { d: Data; compact?: boolean }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <div className="text-[14px] font-bold">Requests per day</div>
        <span className="text-[12px] text-slate-500">last 14 days</span>
        <div className="ml-auto flex items-center gap-3 whitespace-nowrap text-[12px] text-slate-500">
          <span>
            Total <b className="text-[#0C1B3F]">{d.trend.total}</b>
          </span>
          <span>
            Avg <b className="text-[#0C1B3F]">{d.trend.avg}</b>/day
          </span>
        </div>
      </div>
      {/* the chart takes the height the card has (it grows when the live panel beside it is taller) */}
      <div className="mt-3 min-h-0 flex-1">
        <AreaTrend values={d.trend.perDay} days={d.trend.days} minHeight={compact ? 130 : 170} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {d.metrics.map((m) => {
          const none = m.value === '—'
          return (
            <div key={m.label} className="rounded-xl bg-[#F6F8FC] px-3 py-2.5 ring-1 ring-[#E6ECF5]">
              <div className="flex items-center gap-1.5">
                <div className="truncate text-[12px] text-slate-500">{m.label}</div>
                <span className={cx('ml-auto flex-none rounded-full px-1.5 py-px text-[10.5px] font-bold', none ? 'bg-slate-100 text-slate-400' : m.bad ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#DCFCE7] text-[#15803D]')}>
                  {none ? 'No data' : m.bad ? 'Over target' : 'On target'}
                </span>
              </div>
              <div className={cx('mt-0.5 text-[20px] font-bold leading-tight', m.bad && 'text-[#B91C1C]')}>{m.value}</div>
              <div className="text-[11px] text-slate-400">{m.target}</div>
            </div>
          )
        })}
      </div>
    </>
  )
}

/** a smooth area chart: scale on the left, soft blue fill, today's point marked, the count of a day on hover */
function AreaTrend({ values, days, minHeight }: { values: number[]; days: string[]; minHeight: number }) {
  const top = Math.max(1, ...values)
  const stepBase = Math.pow(10, Math.floor(Math.log10(top)))
  const step = [1, 2, 5, 10].map((m) => m * stepBase).find((x) => top / x <= 4) ?? stepBase * 10
  const max = Math.max(step, Math.ceil(top / step) * step)
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step)
  const n = values.length
  const pts = values.map((v, i) => [n > 1 ? (i / (n - 1)) * 100 : 50, 100 - (v / max) * 100] as const)
  // a gentle curve through the points (Catmull-Rom → Bézier)
  let line = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]
    const [p1, p2] = [pts[i], pts[i + 1]]
    const p3 = pts[i + 2] ?? p2
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(100, p1[1] + (p2[1] - p0[1]) / 6)]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(100, p2[1] - (p3[1] - p1[1]) / 6)]
    line += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`
  }
  const area = `${line} L100,100 L0,100 Z`
  const last = n - 1
  const at = (t: number) => `${(1 - t / max) * 100}%`
  return (
    <div className="flex h-full gap-2" style={{ minHeight }}>
      <div className="relative w-6 flex-none text-right text-[10px] tabular-nums text-slate-400">
        <div className="absolute inset-x-0 top-0 bottom-[22px]">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: at(t) }}>
              {t}
            </span>
          ))}
        </div>
      </div>
      <div className="relative min-w-0 flex-1">
        <div className="absolute inset-x-0 top-0 bottom-[22px]">
          {ticks.map((t) => (
            <div key={t} className={cx('absolute inset-x-0 border-t', t === 0 ? 'border-slate-300' : 'border-dashed border-slate-200')} style={{ top: at(t) }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <defs>
              <linearGradient id="hc-trend-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#0561D2" stopOpacity=".28" />
                <stop offset="1" stopColor="#0561D2" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#hc-trend-fill)" />
            <path d={line} fill="none" stroke="#0561D2" strokeWidth={2.2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          {/* each day: a hover column with its count; today's point is marked */}
          {pts.map(([x, y], i) => (
            <div key={days[i]} className="group absolute inset-y-0" style={{ left: `${x - 50 / Math.max(1, n - 1)}%`, width: `${100 / Math.max(1, n - 1)}%` }}>
              <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#0561D2]/0 transition group-hover:bg-[#0561D2]/25" />
              <span
                className={cx('absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white transition', i === last ? 'size-3 bg-[#0561D2] shadow-[0_0_0_4px_rgba(5,97,210,.18)]' : 'size-2 bg-[#0561D2] opacity-0 group-hover:opacity-100')}
                style={{ top: `${y}%` }}
              />
              <span
                className={cx('pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#0C1B3F] px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100')}
                style={{ top: `calc(${y}% - 34px)` }}
              >
                {fDay.format(new Date(`${days[i]}T12:00:00+06:00`))} · {values[i]} request{values[i] === 1 ? '' : 's'}
              </span>
            </div>
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex justify-between text-[10.5px] tabular-nums text-slate-400">
          {days.map((x, i) => (
            <span key={x} className={cx('w-0 text-center', i === last && 'font-bold text-[#0C1B3F]')}>
              <span className="inline-block -translate-x-1/2">{Number(x.slice(8))}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ live now
function LivePanel({ d, compact, canAssign }: { d: Data; compact?: boolean; canAssign: boolean }) {
  return (
    <section className="hc-card2 flex min-h-0 flex-col overflow-hidden">
      <div className="hc-head-navy flex items-center gap-2 px-4 py-2.5">
        <span className="relative flex size-2">
          {d.live.length > 0 && <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#3AD08F] opacity-60 motion-reduce:hidden" />}
          <span className={cx('relative inline-flex size-2 rounded-full', d.live.length ? 'bg-[#3AD08F]' : 'bg-white/40')} />
        </span>
        <div className="text-[14px] font-bold">Live now</div>
        <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11.5px] font-bold">{d.live.length}</span>
        <Link href="/live" className="ml-auto inline-flex items-center gap-1 text-[12px] font-semibold text-white/75 hover:text-white">
          <MapIcon size={13} /> Live map
        </Link>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-3">
        {d.live.length ? (
          <div className={cx('hc-scroll2 flex flex-col gap-2 overflow-y-auto', compact ? 'max-h-[170px]' : 'max-h-[205px]')}>
            {d.live.map((v) => (
              <HoverPrefetchLink key={v.id} href={`/requests/${v.id}`} className="flex items-center gap-3 rounded-[10px] bg-[#F6F8FC] px-3 py-2 ring-1 ring-[#E6ECF5] transition hover:bg-[#EEF3FA]">
                <Avatar name={v.patient} photo={v.patientPhoto} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{v.patient}</div>
                  <div className="truncate text-[12px] text-slate-500">{v.line}</div>
                </div>
                <div className="text-right">
                  {v.status === 'IN_PROGRESS' && v.checkInAt ? (
                    <>
                      <Elapsed from={v.checkInAt} className={cx('text-[15px] font-bold tabular-nums', v.over ? 'text-[#B91C1C]' : 'text-[#B45309]')} />
                      <div className="text-[11px] text-slate-400">of {v.planned} min</div>
                    </>
                  ) : (
                    <>
                      <div className="text-[14px] font-bold text-[#0E7490]">On the way</div>
                      <div className="text-[11px] text-slate-400">{v.eta ? `due ${v.eta}` : ''}</div>
                    </>
                  )}
                </div>
              </HoverPrefetchLink>
            ))}
          </div>
        ) : (
          <div className="rounded-[10px] bg-[#F6F8FC] px-4 py-4 text-center text-[13px] text-slate-500 ring-1 ring-[#E6ECF5]">No visits in progress right now</div>
        )}

        <div className="mb-2 mt-3.5 flex items-center gap-2">
          <div className="text-[13px] font-bold">Escalations</div>
          {d.escalations.length > 0 && <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-bold text-[#B91C1C]">{d.escalations.length}</span>}
        </div>
        {d.escalations.length ? (
          <div className={cx('hc-scroll2 flex flex-col gap-2 overflow-y-auto', compact ? 'max-h-[120px]' : 'max-h-[150px]')}>
            {d.escalations.map((e) => (
              <EscalationRow key={`${e.kind}-${e.id}`} e={e} canAssign={canAssign} />
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg bg-[#F0FDF4] px-3 py-2.5 text-[13px] font-semibold text-[#15803D]">
            <CheckCircle2 size={16} /> Nothing needs attention — all within SLA
          </div>
        )}
      </div>
    </section>
  )
}

const ESC_TONE = { overdue: 'border-[#DC2626] bg-[#FEF2F2]', urgent: 'border-[#DC2626] bg-[#FEF2F2]', accept: 'border-[#F59E0B] bg-[#FFFBEB]' } as const
const smallBtn = 'inline-flex h-7 flex-none items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50'

function EscalationRow({ e, canAssign }: { e: Escalation; canAssign: boolean }) {
  const reassign = e.action === 'reassign' && canAssign
  return (
    <div className={cx('flex items-center gap-2.5 rounded-lg border-l-[3px] px-2.5 py-2', ESC_TONE[e.kind])}>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-semibold">{e.title}</div>
        <div className="truncate text-[11.5px] text-slate-500">
          {e.sub}
          {e.dueAt && <Countdown to={e.dueAt} overdueClassName="font-semibold text-[#B91C1C]" />}
          {e.subAfter}
        </div>
      </div>
      <Link href={reassign ? `/requests/${e.id}?assign=1` : `/requests/${e.id}`} className={smallBtn}>
        {reassign ? 'Reassign' : 'Open'}
      </Link>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ bottom row
/** a short ranked list: the bar, the count and its share of the week */
function ShareBars({ items, color }: { items: [string, number][]; color: string }) {
  if (!items.length) return <div className="py-5 text-center text-[13px] text-slate-400">No visits yet this week</div>
  const max = Math.max(1, ...items.map((i) => i[1]))
  const total = Math.max(1, sum(items))
  return (
    <div className="flex flex-col gap-2.5">
      {items.map(([label, v]) => (
        <div key={label}>
          <div className="mb-1 flex items-baseline gap-2 text-[12.5px]">
            <span className="truncate font-medium text-slate-700">{label}</span>
            <span className="ml-auto flex-none font-bold tabular-nums">{v}</span>
            <span className="w-9 flex-none text-right text-[11.5px] tabular-nums text-slate-400">{Math.round((v / total) * 100)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#EEF2F8]">
            <div className="h-full rounded-full" style={{ width: `${Math.max(4, Math.round((v / max) * 100))}%`, background: `linear-gradient(90deg, ${color}B3, ${color})` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function MapsCard({ maps }: { maps: Maps }) {
  const used = maps.kinds.maps_js.month
  const cap = maps.kinds.maps_js.monthlyCap
  const pct = cap ? Math.min(100, Math.round((used / cap) * 100)) : 0
  const ok = maps.reason === 'ok'
  const capped = maps.reason === 'daily-cap' || maps.reason === 'monthly-cap'
  const note = ok ? `${Math.max(0, cap - used).toLocaleString('en-US')} free loads left` : maps.reason === 'daily-cap' ? 'Daily cap reached · free maps for today' : maps.reason === 'monthly-cap' ? 'Month used · free maps' : maps.reason === 'refused' ? 'Google refused the key · free maps' : 'Using free OpenStreetMap'
  const bar = ok ? '#0561D2' : capped ? '#F59E0B' : '#94A3B8'
  return (
    <Link href="/settings/maps" className="hc-card2 flex flex-col p-4 transition hover:shadow-[0_0_0_1px_#c9d6e8,0_8px_20px_rgba(12,27,63,.1)]">
      <CardTitle icon={<MapIcon size={15} />} title="Maps budget" meta="this month" />
      <div className="flex items-baseline gap-1.5">
        <span className="text-[26px] font-bold leading-none tabular-nums">{used.toLocaleString('en-US')}</span>
        <span className="text-[13px] font-semibold text-slate-400">/ {cap.toLocaleString('en-US')}</span>
      </div>
      <div className="mt-0.5 text-[12px] text-slate-500">Google map loads</div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EEF2F8]">
        <div className="h-full rounded-full" style={{ width: `${Math.max(2, pct)}%`, background: bar }} />
      </div>
      <div className={cx('mt-2 text-[12px] font-semibold', ok ? 'text-slate-600' : capped ? 'text-[#B45309]' : 'text-slate-500')}>{note}</div>
    </Link>
  )
}
