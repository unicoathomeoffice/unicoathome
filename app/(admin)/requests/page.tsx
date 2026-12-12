import { isoDay } from '@/lib/format'
import { requireWebUser } from '@/lib/auth'
import { after } from 'next/server'
import { ACTIVE_STATUSES, can, PRIORITIES, STATUS_LABEL, STATUSES, type Status } from '@/lib/constants'
import { HomecareRequest, User } from '@/lib/models'
import { sweep } from '@/lib/services/jobs'
import { boardRows, type BoardFilters as Filters } from '@/lib/services/dashboard'
import { AdminPage } from '@/components/admin/AdminPage'
import { AutoRefresh } from '@/components/client'
import { BoardFilters } from '@/components/board/BoardFilters'
import { KanbanBoard } from '@/components/board/KanbanBoard'
import { RequestsTable } from '@/components/board/RequestsTable'
import { activeServices, activeZones } from '@/lib/cached'
import Link from 'next/link'
import { History } from 'lucide-react'
import { btnClass } from '@/components/ui'

export const metadata = { title: 'Requests · Unico HomeCare' }

type SP = Filters & { view?: string }

export default async function RequestsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireWebUser('requests.readAll')
  const sp = await searchParams
  const view = sp.view === 'table' ? 'table' : 'kanban'
  after(async () => {
    try { await sweep() } catch (e) { console.error('sweep failed', e) }
  })
  const filters: Filters = { status: sp.status, priority: sp.priority, service: sp.service, zone: sp.zone, staff: sp.staff, date: sp.date, q: sp.q }
  const [rows, services, zones, staff, doneCount] = await Promise.all([
    boardRows(filters),
    activeServices(),
    activeZones(),
    User.find({ role: { $in: ['DOCTOR', 'NURSE', 'ALLIED'] }, status: 'ACTIVE', deletedAt: null }).sort({ name: 1 }).select('name').lean<any[]>(),
    // the actual number of visits done (all time): completed or closed — cancelled and deleted never count
    HomecareRequest.countDocuments({ deletedAt: null, status: { $in: ['COMPLETED', 'CLOSED'] } }),
  ])
  const openCount = rows.filter((r) => ACTIVE_STATUSES.includes(r.status as Status)).length

  // Keep a custom value (e.g. a status list from a dashboard tile) selectable in the dropdown
  const withCurrent = (opts: { value: string; label: string }[], cur?: string, label?: (v: string) => string) =>
    cur && !opts.some((o) => o.value === cur) ? [...opts, { value: cur, label: label ? label(cur) : cur }] : opts
  const statusLabel = (v: string) => v.split(',').map((s) => STATUS_LABEL[s as Status] ?? s).join(' / ')

  // months: 6 back to 2 ahead ("November 2026"), plus a custom range picked in the filter bar
  const [ty, tm] = isoDay().split('-').map(Number)
  const months = Array.from({ length: 9 }, (_, i) => {
    const d = new Date(Date.UTC(ty, tm - 1 + 2 - i, 1))
    return { value: `m:${d.toISOString().slice(0, 7)}`, label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }
  })
  const dateLabel = (v: string) => {
    const f = (x: string) => new Date(`${x}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    if (v.startsWith('r:')) {
      const [a, b] = v.slice(2).split('_')
      return `${f(a)} – ${f(b)}`
    }
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? f(v) : v
  }

  const selects = [
    { key: 'status', label: 'Status', options: withCurrent([{ value: '', label: 'all' }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))], sp.status, statusLabel) },
    { key: 'priority', label: 'Priority', options: [{ value: '', label: 'all' }, ...PRIORITIES.map((p) => ({ value: p, label: p[0] + p.slice(1).toLowerCase() }))] },
    { key: 'service', label: 'Service', options: withCurrent([{ value: '', label: 'all' }, ...services.map((s) => ({ value: s.code, label: s.name }))], sp.service) },
    { key: 'staff', label: 'Staff', options: withCurrent([{ value: '', label: 'all' }, ...staff.map((u) => ({ value: String(u._id), label: u.name }))], sp.staff, () => 'selected') },
    { key: 'zone', label: 'Zone', options: withCurrent([{ value: '', label: 'all' }, ...zones.map((z) => ({ value: z, label: z }))], sp.zone) },
    {
      key: 'date',
      label: 'Date',
      options: withCurrent(
        [
          { value: '', label: 'Any date' },
          { value: 'today', label: 'Today' },
          { value: 'tomorrow', label: 'Tomorrow' },
          { value: 'week', label: 'Next 7 days' },
          { value: 'month', label: 'This month' },
          { value: 'lastmonth', label: 'Last month' },
          { value: 'nextmonth', label: 'Next month' },
          ...months,
          { value: '__custom', label: 'Custom range…' },
        ],
        sp.date,
        dateLabel,
      ),
    },
  ]

  return (
    <AdminPage
      title={`Requests board · ${openCount} open · ${doneCount} visit${doneCount === 1 ? '' : 's'} done`}
      className="flex flex-col gap-5"
      actions={
        // a visit done without the system (phone booking never entered, app down…) — admins enter it afterwards
        can(user, 'requests.pastEntry') && (
          <Link href="/requests/new?past=1" className={btnClass('o', 'md', 'hidden md:inline-flex')} title="Enter a home-care visit that already happened without the system">
            <History size={16} /> Add past visit
          </Link>
        )
      }
    >
      <AutoRefresh seconds={45} />
      <BoardFilters view={view} selects={selects} canCreate={can(user, 'requests.create')} rows={rows} />
      {view === 'table' ? (
        <RequestsTable rows={rows} canAssign={can(user, 'requests.assign')} canMessage={can(user, 'messages.send')} canDelete={can(user, 'requests.delete')} />
      ) : (
        <KanbanBoard rows={rows} canManage={can(user, 'requests.manage')} canAssign={can(user, 'requests.assign')} canCreate={can(user, 'requests.create')} />
      )}
    </AdminPage>
  )
}
