import { route, body, clientMeta } from '@/lib/api'
import { ReportSaveInput } from '@/lib/report-blocks'
import { blocksFor, loadReportData, saveReport } from '@/lib/services/report'

/** GET /api/v1/requests/:id/report — the report's blocks (saved, else template, else classic layout). */
export const GET = route<{ id: string }>(async ({ user, params }) => {
  const { r } = await loadReportData(params.id, user)
  const out = await blocksFor(r)
  return { ...out, status: r.report?.status ?? null, savedAt: r.report?.savedAt ?? null, version: r.report?.version ?? 0 }
})

/** PUT /api/v1/requests/:id/report { blocks, templateId? } — save the draft (rich text is cleaned on the server). */
export const PUT = route<{ id: string }>(async ({ req, user, params }) => saveReport(params.id, await body(req, ReportSaveInput), user, clientMeta(req, user)))
