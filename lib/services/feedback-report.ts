import 'server-only'
import { HomecareRequest } from '../models'
import { dayRange } from '../format'
import { TZ } from '../constants'
import { FEEDBACK_TAGS, tagLabel } from '../feedback'
import { normaliseFilter, toCsv, type ReportFilter } from './reports'
import { withPeople } from './requests'

// Reports → Feedback: what patients said on their feedback page (window = the day the feedback came in, Asia/Dhaka).

export type FeedbackFilter = ReportFilter & { stars?: string; staff?: string }
export type FeedbackRow = {
  id: string
  requestNo: string
  at: string
  patient: string
  uhid?: string
  service: string
  staff: string
  rating: number
  tags: string[]
  comment?: string
}

export const STAR_FILTERS = [
  { value: '', label: 'all' },
  { value: '5', label: '5 ★' },
  { value: '4', label: '4 ★' },
  { value: '3', label: '3 ★' },
  { value: '2', label: '2 ★' },
  { value: '1', label: '1 ★' },
  { value: 'low', label: 'low (1–2 ★)' },
  { value: 'happy', label: 'happy (4–5 ★)' },
] as const

function where(f: FeedbackFilter, rated = true) {
  const m: Record<string, any> = { deletedAt: null }
  if (rated) {
    m['feedback.at'] = { $gte: dayRange(f.from).start, $lt: dayRange(f.to).end }
    m['feedback.rating'] = f.stars === 'low' ? { $lte: 2, $gte: 1 } : f.stars === 'happy' ? { $gte: 4 } : /^[1-5]$/.test(f.stars ?? '') ? Number(f.stars) : { $gte: 1 }
  }
  if (f.service) m['services.code'] = f.service
  if (f.zone) m['patientSnapshot.area'] = f.zone
  if (f.staff) m.$or = [{ 'assignment.primaryStaffId': f.staff }, { 'assignment.secondaryStaffIds': f.staff }]
  return m
}

export function normaliseFeedbackFilter(p: Record<string, string | null | undefined>): FeedbackFilter {
  const base = normaliseFilter({ from: p.from, to: p.to, service: p.service, zone: p.zone })
  const stars = STAR_FILTERS.some((s) => s.value === p.stars) ? (p.stars as string) : undefined
  const staff = p.staff && /^[a-f\d]{24}$/i.test(p.staff) ? p.staff : undefined
  return { ...base, stars: stars || undefined, staff }
}

async function load(f: FeedbackFilter, limit?: number) {
  const q = HomecareRequest.find(where(f))
    .sort({ 'feedback.at': -1 })
    .select('requestNo patientSnapshot.name patientSnapshot.uhid services assignment feedback')
  if (limit) q.limit(limit)
  return withPeople(await q.lean<any[]>())
}

const fDT = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })

export async function feedbackReport(f: FeedbackFilter) {
  const rows = await load(f, 500)
  // every rated visit in range (stars filter aside) for the distribution, and completed visits for the response rate
  const all = await HomecareRequest.find(where({ ...f, stars: undefined })).select('feedback.rating feedback.tags').lean<any[]>()
  const completed = await HomecareRequest.countDocuments({ ...where(f, false), status: { $in: ['COMPLETED', 'CLOSED'] }, 'timeline.completedAt': { $gte: dayRange(f.from).start, $lt: dayRange(f.to).end } })
  const ratedOfCompleted = await HomecareRequest.countDocuments({
    ...where(f, false),
    status: { $in: ['COMPLETED', 'CLOSED'] },
    'timeline.completedAt': { $gte: dayRange(f.from).start, $lt: dayRange(f.to).end },
    'feedback.rating': { $gte: 1 },
  })
  const n = all.length
  const sum = all.reduce((a, r) => a + r.feedback.rating, 0)
  const dist = [5, 4, 3, 2, 1].map((s) => ({ stars: s, n: all.filter((r) => r.feedback.rating === s).length }))
  const tagCount = new Map<string, number>()
  for (const r of all) for (const t of r.feedback.tags ?? []) tagCount.set(t, (tagCount.get(t) ?? 0) + 1)
  const tags = FEEDBACK_TAGS.map((t) => ({ key: t.key, label: t.en, good: t.good, n: tagCount.get(t.key) ?? 0 })).filter((t) => t.n > 0).sort((a, b) => b.n - a.n)
  return {
    kpi: {
      n,
      avg: n ? Math.round((sum / n) * 10) / 10 : null,
      happyPct: n ? Math.round((all.filter((r) => r.feedback.rating >= 4).length / n) * 100) : null,
      low: all.filter((r) => r.feedback.rating <= 2).length,
      responsePct: completed ? Math.round((ratedOfCompleted / completed) * 100) : null,
      completed,
    },
    dist,
    tags,
    rows: rows.map(toRow),
  }
}

function toRow(r: any): FeedbackRow {
  return {
    id: String(r._id),
    requestNo: r.requestNo,
    at: r.feedback?.at ? fDT.format(new Date(r.feedback.at)) : '',
    patient: r.patientSnapshot?.name ?? '',
    uhid: r.patientSnapshot?.uhid ?? undefined,
    service: (r.services ?? []).map((x: any) => x.name).join(', '),
    staff: [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => p.name).join(', '),
    rating: r.feedback?.rating ?? 0,
    tags: r.feedback?.tags ?? [],
    comment: r.feedback?.comment ?? undefined,
  }
}

/** CSV / Excel: one row per feedback in the window (all of them, not only the first 500). */
export async function feedbackCsv(f: FeedbackFilter) {
  const rows = (await load(f)).map(toRow)
  const head = ['Received', 'Request no', 'Patient', 'UHID', 'Service', 'Care team', 'Rating', 'Tags', 'Comment']
  const data = rows.map((r) => [r.at, r.requestNo, r.patient, r.uhid, r.service, r.staff, r.rating, r.tags.map((t) => tagLabel(t)).join('; '), r.comment])
  return { csv: toCsv(head, data), count: rows.length, filename: `unico-homecare-feedback_${f.from}_to_${f.to}.csv` }
}
