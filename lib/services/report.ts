import 'server-only'
// Visit report: the data behind the sheet, the blocks it shows (saved by the editor, else the service's template,
// else the classic layout), and save / finalise. See lib/report-blocks.ts and components/report/.
import { z } from 'zod'
import { Attachment, AuditLog, HomecareRequest, LabResult, Patient, User, isOid } from '../models'
import { bad, conflict, forbidden, notFound } from '../api'
import { audit } from '../audit'
import { can } from '../constants'
import { getSettings } from '../settings'
import type { SessionUser } from '../auth'
import { canView, isTeamMember, withPeople } from './requests'
import { blocksFromLayout, cleanBlocks, DEFAULT_LAYOUT, ReportSaveInput, type ReportBlock, type ReportTemplate } from '../report-blocks'
import type { ReportData } from '@/components/report/ReportSheet'

type Meta = { ip?: string; userAgent?: string; client?: string }

/** Everything the sheet needs for one visit (the people, patient, labs, signature, names). */
export async function loadReportData(id: string, user: SessionUser): Promise<{ data: ReportData; r: any }> {
  if (!isOid(id)) throw notFound('Request')
  const r = await HomecareRequest.findOne({ _id: id, deletedAt: null }).lean<any>()
  if (!r || !canView(user, r)) throw notFound('Request')
  await withPeople([r])
  const v = r.visit ?? {}
  const userIds = [...(v.checklist ?? []).map((c: any) => c.doneBy), ...(v.medications ?? []).map((m: any) => m.by), r.billing?.reconciledBy, r.assignment?.assignedBy, r.report?.finalBy].filter(Boolean).map(String).filter(isOid)
  const [settings, patient, labs, lastAudit, users, sig] = await Promise.all([
    getSettings(),
    Patient.findById(r.patientId).lean<any>(),
    LabResult.find({ requestId: r._id }).sort({ createdAt: 1 }).lean<any[]>(),
    AuditLog.findOne({ entity: 'request', entityId: id }).sort({ serverAt: -1 }).select('_id').lean<any>(),
    User.find({ _id: { $in: userIds } }).select('name').lean<any[]>(),
    v.confirmation?.attachmentId ? Attachment.findOne({ _id: v.confirmation.attachmentId, deletedAt: null }).select('_id').lean<any>() : null,
  ])
  const data: ReportData = {
    r: JSON.parse(JSON.stringify(r)),
    patient: patient ? JSON.parse(JSON.stringify(patient)) : null,
    labs: JSON.parse(JSON.stringify(labs)),
    settings: { general: { hospitalName: settings.general.hospitalName, department: settings.general.department } },
    names: Object.fromEntries(users.map((u) => [String(u._id), u.name])),
    signatureId: sig ? String(sig._id) : null,
    auditId: lastAudit ? String(lastAudit._id) : null,
  }
  return { data, r }
}

/** The template for this visit: the first whose services include one of the visit's services. */
export function templateFor(r: any, templates: ReportTemplate[]): ReportTemplate | null {
  const codes = (r.services ?? []).map((s: any) => s.code)
  return templates.find((t) => t.services.some((c) => codes.includes(c))) ?? null
}

/** What the sheet shows: the saved report, else the service's template, else the classic layout. */
export async function blocksFor(r: any): Promise<{ blocks: ReportBlock[]; saved: boolean; template: ReportTemplate | null }> {
  if (Array.isArray(r.report?.blocks) && r.report.blocks.length) return { blocks: r.report.blocks, saved: true, template: null }
  const templates = ((await getSettings()).reportTemplates ?? []) as ReportTemplate[]
  const tpl = templateFor(r, templates)
  return { blocks: blocksFromLayout(tpl ? tpl.blocks : DEFAULT_LAYOUT.map((type) => ({ type }))), saved: false, template: tpl }
}

/** Who may write the report: coordinators / admins, and the visit's own care team. */
export function canEditReport(user: SessionUser, r: any) {
  return can(user, 'requests.manage') || isTeamMember(user, r)
}

export async function saveReport(id: string, input: z.infer<typeof ReportSaveInput>, user: SessionUser, meta: Meta) {
  if (!isOid(id)) throw notFound('Request')
  const r = await HomecareRequest.findOne({ _id: id, deletedAt: null })
  if (!r || !canView(user, r)) throw notFound('Request')
  if (!canEditReport(user, r)) throw forbidden('Only the care team or a coordinator can edit the report')
  if (r.report?.status === 'FINAL') throw conflict('REPORT_FINAL', 'The report is final — reopen it to make changes')
  if (r.status === 'CANCELLED') throw bad('This visit was cancelled')
  const blocks = cleanBlocks(input.blocks)
  r.set('report.blocks', blocks)
  r.set('report.status', 'DRAFT')
  if (input.templateId) r.set('report.templateId', input.templateId)
  r.set('report.savedBy', user.id)
  r.set('report.savedAt', new Date())
  r.set('report.version', (r.report?.version ?? 0) + 1)
  r.markModified('report')
  await r.save()
  await audit(user, 'report.save', 'request', r._id, { after: { blocks: blocks.length, version: r.report.version }, label: r.requestNo }, meta)
  return { savedAt: r.report.savedAt, version: r.report.version }
}

export async function finaliseReport(id: string, final: boolean, user: SessionUser, meta: Meta) {
  if (!isOid(id)) throw notFound('Request')
  const r = await HomecareRequest.findOne({ _id: id, deletedAt: null })
  if (!r || !canView(user, r)) throw notFound('Request')
  if (!canEditReport(user, r)) throw forbidden()
  if (!final && !can(user, 'requests.manage')) throw forbidden('Only a coordinator can reopen a final report')
  if (final && !(Array.isArray(r.report?.blocks) && r.report.blocks.length)) throw bad('Save the report first')
  r.set('report.status', final ? 'FINAL' : 'DRAFT')
  r.set('report.finalBy', final ? user.id : undefined)
  r.set('report.finalAt', final ? new Date() : undefined)
  r.markModified('report')
  await r.save()
  await audit(user, final ? 'report.final' : 'report.reopen', 'request', r._id, { after: { status: r.report.status }, label: r.requestNo }, meta)
  return { status: r.report.status }
}

/**
 * "Common here": sentences staff wrote in finished reports of the same service, per writing block — learned from
 * the hospital's own reports (no AI, free). A line must appear in at least two reports, and lines with a patient's
 * name or a phone number are left out.
 */
export async function reportPhrases(r: any): Promise<Record<string, string[]>> {
  const codes = (r.services ?? []).map((s: any) => s.code).filter(Boolean)
  if (!codes.length) return {}
  const { memo } = await import('../memo')
  return memo(`report:phrases:${[...codes].sort().join(',')}`, 600_000, async () => {
    const rows = await HomecareRequest.find({ 'services.code': { $in: codes }, 'report.blocks': { $exists: true, $ne: null }, 'report.status': 'FINAL' })
      .sort({ 'report.finalAt': -1 })
      .limit(200)
      .select('report.blocks patientSnapshot.name')
      .lean<any[]>()
    const count = new Map<string, Map<string, { t: string; n: number }>>()
    for (const x of rows) {
      const names = String(x.patientSnapshot?.name ?? '').toLowerCase().split(/\s+/).filter((w: string) => w.length >= 3 && !['mrs', 'mr.', 'mrs.', 'md.', 'mst', 'mst.'].includes(w))
      const seen = new Set<string>()
      for (const b of (x.report?.blocks ?? []) as any[]) {
        if (!['complaint', 'findings', 'assessment', 'plan', 'followup'].includes(b?.type) || !b?.data?.html || b.hidden) continue
        const text = String(b.data.html).replace(/<li[^>]*>/gi, '\n').replace(/<\/(p|div|li|h3)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
        for (const raw of text.split(/\n+/)) {
          const t = raw.replace(/^\s*[•\-*]\s*/, '').replace(/\s+/g, ' ').trim()
          const k = t.toLowerCase()
          if (t.length < 12 || t.length > 160 || /\d{6,}|\+?880/.test(t) || names.some((w) => k.includes(w)) || seen.has(`${b.type}|${k}`)) continue
          seen.add(`${b.type}|${k}`)
          const m = count.get(b.type) ?? new Map()
          m.set(k, { t: m.get(k)?.t ?? t, n: (m.get(k)?.n ?? 0) + 1 })
          count.set(b.type, m)
        }
      }
    }
    const out: Record<string, string[]> = {}
    for (const [type, m] of count) out[type] = [...m.values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 6).map((x) => x.t)
    return out
  })
}
