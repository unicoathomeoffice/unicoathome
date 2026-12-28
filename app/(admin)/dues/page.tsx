import type { Metadata } from 'next'
import { requireWebUser } from '@/lib/auth'
import { can } from '@/lib/constants'
import { plain } from '@/lib/db'
import { dueList, dueSummary } from '@/lib/services/dues'
import { AdminPage } from '@/components/admin/AdminPage'
import { Empty } from '@/components/ui'
import { DueBoard } from '@/components/dues/DueBoard'

export const metadata: Metadata = { title: 'Due bills' }

/** Every visit that still owes money: check its bills in H360 (read only) or mark them paid at the counter. */
export default async function DuesPage() {
  const user = await requireWebUser()
  if (!can(user, 'billing.invoice') && !can(user, 'reports.view')) {
    return (
      <AdminPage title="Due bills">
        <Empty title="You do not have access to bills" />
      </AdminPage>
    )
  }
  const rows = await dueList()
  const summary = await dueSummary(rows)
  return (
    <AdminPage title="Due bills">
      <DueBoard rows={plain(rows)} summary={plain(summary)} canPay={can(user, 'billing.invoice')} />
    </AdminPage>
  )
}
