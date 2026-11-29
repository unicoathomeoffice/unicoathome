import { requireWebUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { ServiceType } from '@/lib/models'
import { getSettings } from '@/lib/settings'
import { AdminPage } from '@/components/admin/AdminPage'
import { TemplatesEditor } from '@/components/report/TemplatesEditor'

export const metadata = { title: 'Report templates · Unico HomeCare' }

/** Visit report layouts per service (blocks and their order) — the report editor starts from these. */
export default async function ReportTemplatesPage() {
  await requireWebUser('requests.manage')
  await db()
  const [s, services] = await Promise.all([getSettings(), ServiceType.find({ isActive: { $ne: false } }).sort({ sortOrder: 1, name: 1 }).select('code name').lean<any[]>()])
  return (
    <AdminPage title="Report templates" crumbs="Settings">
      <TemplatesEditor initial={JSON.parse(JSON.stringify(s.reportTemplates ?? []))} services={services.map((x) => ({ code: x.code, name: x.name }))} />
    </AdminPage>
  )
}
