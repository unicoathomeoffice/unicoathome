import type { Metadata } from 'next'
import Link from 'next/link'
import { MessageCircle, Zap } from 'lucide-react'
import { requireWebUser } from '@/lib/auth'
import { db, plain } from '@/lib/db'
import { can } from '@/lib/constants'
import { activeServices } from '@/lib/cached'
import { canQueue } from '@/lib/wa/status'
import { date as fmtDate, time as fmtTime } from '@/lib/format'
import { listTemplates, reminderActivity, reminderCounts, roleBodies, upcomingVisits } from '@/lib/services/reminders'
import { AdminPage } from '@/components/admin/AdminPage'
import { Empty, Kpi, Tabs } from '@/components/ui'
import { AutomationTemplates } from '@/components/automation/AutomationTemplates'
import { UpcomingList } from '@/components/automation/UpcomingList'
import { Delivery } from '@/components/automation/shared'

export const metadata: Metadata = { title: 'Automation' }

type Tab = 'upcoming' | 'templates' | 'activity'

export default async function AutomationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireWebUser()
  if (!can(user, 'requests.manage')) {
    return (
      <AdminPage title="Automation">
        <Empty title="You do not have access to automation" />
      </AdminPage>
    )
  }
  const sp = await searchParams
  const tab: Tab = (['upcoming', 'templates', 'activity'] as const).includes(sp.tab as Tab) ? (sp.tab as Tab) : 'upcoming'
  await db()
  const [visits, templates, counts, waReady, services, bodies, activity] = await Promise.all([
    upcomingVisits({ days: 7 }),
    listTemplates(),
    reminderCounts(),
    canQueue(),
    tab === 'templates' ? activeServices() : Promise.resolve([] as any[]),
    tab === 'templates' ? roleBodies() : Promise.resolve(null),
    tab === 'activity' ? reminderActivity(80) : Promise.resolve([]),
  ])
  const now = Date.now()
  const running = visits.filter((v) => v.on).length
  const dueSoon = visits.filter((v) => v.next && new Date(v.next.at).getTime() - now < 3600_000).length
  const autoStart = templates.filter((t) => t.autoStart)

  return (
    <AdminPage title="Automation">
      <div className="flex flex-col gap-4">
        {/* what this page is, in one band */}
        <section className="relative overflow-hidden rounded-card bg-gradient-to-r from-navy via-[#1B4F8F] to-primary px-5 py-4 text-white shadow-card">
          <span className="pointer-events-none absolute -right-10 -top-16 size-48 rounded-full bg-white/10" aria-hidden />
          <div className="relative flex flex-wrap items-center gap-3">
            <span className="flex size-11 flex-none items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <Zap size={22} className="text-[#FDE68A]" fill="currentColor" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[17px] font-extrabold leading-tight">Visit reminders that run by themselves</div>
              <div className="mt-0.5 text-[13px] text-white/80">The patient, the care team, the driver and the supervisors each get their own reminder before a visit, so everyone is ready on time.</div>
            </div>
            {autoStart.length > 0 && (
              <span className="rounded-full bg-white/15 px-3 py-1.5 text-[12.5px] font-semibold ring-1 ring-white/25" title="New visits of these templates' services get reminders by themselves">
                Auto-start: {autoStart.map((t) => t.name).join(', ')}
              </span>
            )}
          </div>
        </section>
        {!waReady && <div className="rounded-xl bg-[#FFFBEB] px-4 py-2.5 text-[13px] font-medium text-[#B45309] ring-1 ring-[#FDE68A]">The hospital WhatsApp is not connected (Settings → WhatsApp). Until it is, only app notifications go out.</div>}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          <Kpi label="Running" n={running} color={running ? '#15803D' : '#0F172A'} sub="visits with reminders on" />
          <Kpi label="Due in the next hour" n={dueSoon} color={dueSoon ? '#B45309' : '#0F172A'} sub="visits with a reminder coming" />
          <Kpi label="Sent · 24 h" n={counts.sent} sub="WhatsApp reminders" href="/automation?tab=activity" />
          <Kpi label="Waiting in Outbox" n={counts.outbox} color={counts.outbox ? '#B45309' : '#0F172A'} sub="need approval" href={can(user, 'messages.approve') ? '/outbox' : undefined} />
          <Kpi label="Failed · 24 h" n={counts.failed} color={counts.failed ? '#B91C1C' : '#0F172A'} sub="could not be sent" href="/automation?tab=activity" />
        </div>

        <Tabs
          active={tab}
          items={[
            { key: 'upcoming', label: 'Upcoming visits', href: '/automation', count: visits.length },
            { key: 'templates', label: 'Templates', href: '/automation?tab=templates', count: templates.length },
            { key: 'activity', label: 'Activity', href: '/automation?tab=activity' },
          ]}
        />

        {tab === 'upcoming' && <UpcomingList visits={plain(visits)} templates={plain(templates)} canManage />}

        {tab === 'templates' && bodies && (
          <div className="mx-auto w-full max-w-[860px] rounded-card bg-white p-5 shadow-card ring-1 ring-slate-200/60">
            <AutomationTemplates templates={plain(templates)} services={services.map((s: any) => ({ code: s.code, name: s.name }))} bodies={bodies} canEdit={can(user, 'templates.manage')} canApprove={can(user, 'messages.approve')} />
          </div>
        )}

        {tab === 'activity' && (
          <div className="overflow-hidden rounded-card bg-white shadow-card ring-1 ring-slate-200/60">
            {activity.length ? (
              <ul className="divide-y divide-slate-100">
                {activity.map((m) => (
                  <li key={m.id} className="flex items-start gap-3 px-5 py-3">
                    <span className="mt-0.5 flex size-8 flex-none items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D]">
                      <MessageCircle size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
                        <span className="font-semibold text-slate-900">{m.to}</span>
                        <Delivery s={{ state: 'SENT', delivery: m.status }} className="text-[12px]" />
                        {m.requestId && (
                          <Link href={`/requests/${m.requestId}?tab=automation`} className="font-semibold text-primary-700 hover:underline">
                            {m.patient || m.requestNo}
                          </Link>
                        )}
                        <span className="ml-auto text-[12px] text-slate-500">
                          {fmtDate(m.at)} · {fmtTime(m.at)}
                        </span>
                      </div>
                      <div className="mt-0.5 line-clamp-2 whitespace-pre-line text-[12.5px] leading-[18px] text-slate-500">{m.text}</div>
                      {m.error && <div className="mt-0.5 text-[12px] font-medium text-[#B91C1C]">{m.error}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="No reminders have gone out yet" />
            )}
          </div>
        )}
      </div>
    </AdminPage>
  )
}
