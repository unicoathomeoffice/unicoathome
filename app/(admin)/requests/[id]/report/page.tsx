// Visit report editor (web): blocks, rich text, tables, templates, save / finalise, print / PDF and image.
import { notFound } from 'next/navigation'
import { requireWebUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { can } from '@/lib/constants'
import { getSettings } from '@/lib/settings'
import { blocksFor, canEditReport, loadReportData } from '@/lib/services/report'
import { ReportEditor } from '@/components/report/ReportEditor'

export const metadata = { title: 'Edit visit report · Unico HomeCare' }

export default async function ReportEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireWebUser()
  await db()
  const { data, r } = await loadReportData(id, user).catch(() => notFound())
  if (!canEditReport(user, r)) notFound()
  const { blocks, saved } = await blocksFor(r)
  const templates = (await getSettings()).reportTemplates ?? []
  return (
    <ReportEditor
      requestId={id}
      requestNo={r.requestNo}
      data={data}
      initial={blocks}
      saved={saved}
      status={r.report?.status ?? null}
      templates={templates}
      canReopen={can(user, 'requests.manage')}
    />
  )
}
