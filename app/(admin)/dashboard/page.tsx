import Link from 'next/link'
import { after } from 'next/server'
import { requireWebUser } from '@/lib/auth'
import { can } from '@/lib/constants'
import { sweep } from '@/lib/services/jobs'
import { dashboardData } from '@/lib/services/dashboard'
import { AdminPage } from '@/components/admin/AdminPage'
import { AutoRefresh } from '@/components/client'
import { DashboardView } from '@/components/dashboard/DashboardView'
import { cx } from '@/lib/format'
import { googleBudget } from '@/lib/maps-usage'
import { getSettings } from '@/lib/settings'

export const metadata = { title: 'Dashboard · Unico HomeCare' }

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ density?: string }> }) {
  const user = await requireWebUser()
  const { density } = await searchParams
  const compact = density === 'compact'
  after(async () => {
    try { await sweep() } catch (e) { console.error('sweep failed', e) }
  })
  // both at once (the maps budget used to wait for the dashboard data)
  const [d, maps] = await Promise.all([dashboardData(), getSettings().then((s) => googleBudget(s.maps))])

  const toggle = (
    <div className="hidden rounded-lg border border-slate-300 bg-white p-0.5 md:flex" role="group" aria-label="Density">
      {[
        { k: 'comfortable', label: 'Comfortable', href: '/dashboard' },
        { k: 'compact', label: 'Compact', href: '/dashboard?density=compact' },
      ].map((o) => (
        <Link
          key={o.k}
          href={o.href}
          scroll={false}
          className={cx('flex h-8 items-center rounded-md px-3 text-[13px] font-semibold', (compact ? 'compact' : 'comfortable') === o.k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50')}
        >
          {o.label}
        </Link>
      ))}
    </div>
  )

  return (
    <AdminPage title="Dashboard" actions={toggle}>
      <AutoRefresh seconds={60} />
      <DashboardView d={d} maps={maps} name={user.name} compact={compact} canAssign={can(user, 'requests.assign')} />
    </AdminPage>
  )
}
