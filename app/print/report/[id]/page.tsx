// E2 Visit report — A4 printable page (outside the admin shell). Web users and anyone who can view the request (care team)
// can open it. Shows the report as edited in the report editor, else the service's template, else the classic layout.
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft, PencilLine } from 'lucide-react'
import { getUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { HomecareRequest, isOid } from '@/lib/models'
import { blocksFor, canEditReport, loadReportData } from '@/lib/services/report'
import { ReportSheet } from '@/components/report/ReportSheet'
import { ExportImageButton, PrintPdfButton } from '@/components/report/ReportActions'
import { btnClass } from '@/components/ui'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isOid(id)) return { title: 'Visit report' }
  await db()
  const r = await HomecareRequest.findById(id).select('requestNo').lean<any>()
  return { title: { absolute: r ? `Visit_report_${r.requestNo}` : 'Visit report' } }
}

export default async function VisitReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/print/report/${id}`)}`)
  await db()
  if (!isOid(id)) notFound()
  const { data, r } = await loadReportData(id, user).catch(() => notFound())
  const { blocks } = await blocksFor(r)
  const web = user.platformAccess.includes('web') && user.client === 'web'
  const state = r.report?.status === 'FINAL' ? 'final report' : r.report?.blocks?.length ? 'draft report' : r.status === 'COMPLETED' || r.status === 'CLOSED' ? 'report' : 'draft · visit not completed yet'
  return (
    <div className="min-h-dvh bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 0 } @media print { html, body { background: #fff } .sheet { box-shadow: none !important; margin: 0 !important } }`}</style>
      <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center gap-2 px-2">
        <Link href={web ? `/requests/${id}?tab=visit` : `/m/visits/${id}`} className={btnClass('o')}>
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="flex-1 text-[13px] text-slate-500">
          {r.requestNo} · {state}
        </div>
        {web && canEditReport(user, r) && (
          <Link href={`/requests/${id}/report`} className={btnClass('o')}>
            <PencilLine size={16} /> Edit report
          </Link>
        )}
        <ExportImageButton fileName={`Visit_report_${r.requestNo}`} />
        <PrintPdfButton />
      </div>
      <ReportSheet data={data} blocks={blocks} />
    </div>
  )
}
