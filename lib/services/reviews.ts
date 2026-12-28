import 'server-only'
import { revalidatePath } from 'next/cache'
import { HomecareRequest, MessageLog, Patient } from '../models'
import { audit } from '../audit'
import { forbidden, notFound, ApiError } from '../api'
import { can } from '../constants'
import { dayRange, time } from '../format'
import { TZ } from '../constants'
import { displayName, FEEDBACK_TAGS } from '../feedback'
import type { SessionUser } from '../auth'
import { normaliseFeedbackFilter, type FeedbackFilter } from './feedback-report'
import { withPeople } from './requests'

// The Reviews page (admin): act on what patients said on their feedback page — follow up low ratings, see who has not
// answered yet (and resend their link), ratings per staff member, and pick good reviews for the public booking page.

export const FOLLOW_UP = ['NEW', 'CONTACTED', 'RESOLVED'] as const
export type FollowUpStatus = (typeof FOLLOW_UP)[number]
export const FOLLOW_UP_LABEL: Record<FollowUpStatus, string> = { NEW: 'New', CONTACTED: 'Contacted', RESOLVED: 'Resolved' }

export type ReviewFilter = FeedbackFilter & { status?: FollowUpStatus; q?: string }

/** "Needs follow-up": 1–2 stars that nobody has marked Resolved yet. */
const NEEDS_FOLLOW_UP = { 'feedback.rating': { $gte: 1, $lte: 2 }, 'feedback.followUp.status': { $ne: 'RESOLVED' }, deletedAt: null }

export function normaliseReviewFilter(p: Record<string, string | null | undefined>): ReviewFilter {
  const f = normaliseFeedbackFilter(p)
  const status = FOLLOW_UP.includes(p.status as FollowUpStatus) ? (p.status as FollowUpStatus) : undefined
  const q = (p.q ?? '').trim().slice(0, 60) || undefined
  return { ...f, status, q }
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function common(f: ReviewFilter) {
  const m: Record<string, any> = { deletedAt: null }
  if (f.service) m['services.code'] = f.service
  if (f.zone) m['patientSnapshot.area'] = f.zone
  if (f.staff) m.$or = [{ 'assignment.primaryStaffId': f.staff }, { 'assignment.secondaryStaffIds': f.staff }]
  if (f.q) {
    const rx = new RegExp(esc(f.q), 'i')
    m.$and = [{ $or: [{ requestNo: rx }, { 'patientSnapshot.name': rx }, { 'patientSnapshot.phone': rx }, { 'patientSnapshot.uhid': rx }] }]
  }
  return m
}

function ratedWhere(f: ReviewFilter) {
  const m = common(f)
  m['feedback.at'] = { $gte: dayRange(f.from).start, $lt: dayRange(f.to).end }
  m['feedback.rating'] = f.stars === 'low' ? { $lte: 2, $gte: 1 } : f.stars === 'happy' ? { $gte: 4 } : /^[1-5]$/.test(f.stars ?? '') ? Number(f.stars) : { $gte: 1 }
  if (f.status === 'NEW') m['feedback.followUp.status'] = { $in: [null, 'NEW'] }
  else if (f.status) m['feedback.followUp.status'] = f.status
  return m
}

const fDT = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
const fDay = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' })
const fMonth = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, month: 'short', year: 'numeric' })

export type ReviewItem = {
  id: string
  requestNo: string
  patient: string
  phone?: string
  uhid?: string
  service: string
  /** who went: photoUrl only when it is our own (same-origin) file, so the share picture can draw it */
  staff: { name: string; designation?: string; photoUrl?: string }[]
  visitDay: string
  at: string
  atIso: string
  rating: number
  tags: string[]
  comment?: string
  followUp: { status: FollowUpStatus; note?: string; byName?: string; at?: string }
  public: boolean
  canPublish: boolean
}

const SELECT = 'requestNo patientSnapshot.name patientSnapshot.phone patientSnapshot.uhid services assignment scheduledAt timeline.completedAt feedback'

function toItem(r: any): ReviewItem {
  const fb = r.feedback ?? {}
  const fu = fb.followUp ?? {}
  return {
    id: String(r._id),
    requestNo: r.requestNo,
    patient: r.patientSnapshot?.name ?? '',
    phone: r.patientSnapshot?.phone || undefined,
    uhid: r.patientSnapshot?.uhid || undefined,
    service: (r.services ?? []).map((x: any) => x.name).join(', '),
    staff: [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => ({ name: p.name, designation: p.designation, photoUrl: typeof p.photoUrl === 'string' && p.photoUrl.startsWith('/') ? p.photoUrl : undefined })),
    visitDay: fDay.format(new Date(r.timeline?.completedAt ?? r.scheduledAt ?? fb.at)),
    at: fb.at ? fDT.format(new Date(fb.at)) : '',
    atIso: fb.at ? new Date(fb.at).toISOString() : '',
    rating: fb.rating ?? 0,
    tags: fb.tags ?? [],
    comment: fb.comment || undefined,
    followUp: { status: (fu.status as FollowUpStatus) || 'NEW', note: fu.note || undefined, byName: fu.byName || undefined, at: fu.at ? fDT.format(new Date(fu.at)) : undefined },
    public: !!fb.public,
    canPublish: (fb.rating ?? 0) >= 4 && !!String(fb.comment ?? '').trim(),
  }
}

/** Every 1–2 ★ not yet resolved (any date) — oldest first, so nobody waits longest. */
export async function followUpList(f: ReviewFilter) {
  const m = { ...common(f), ...NEEDS_FOLLOW_UP }
  const rows = await HomecareRequest.find(m).sort({ 'feedback.at': 1 }).limit(200).select(SELECT).lean<any[]>()
  return (await withPeople(rows)).map(toItem)
}

/** The sidebar badge: 1–2 ★ not resolved. */
export function followUpCount() {
  return HomecareRequest.countDocuments(NEEDS_FOLLOW_UP)
}

/** Rated visits in the range (newest first, at most 300). */
export async function reviewList(f: ReviewFilter) {
  const rows = await HomecareRequest.find(ratedWhere(f)).sort({ 'feedback.at': -1 }).limit(300).select(SELECT).lean<any[]>()
  return (await withPeople(rows)).map(toItem)
}

function msgState(m: { status?: string; at?: Date }) {
  const at = m.at ? ` ${time(m.at)}` : ''
  switch (m.status) {
    case 'SENT':
    case 'SENT_CONFIRMED':
    case 'DELIVERED':
    case 'OPENED':
      return { text: `sent ✓${at}`, tone: 'ok' as const }
    case 'PENDING':
      return { text: 'waiting in the Outbox', tone: 'wait' as const }
    case 'QUEUED':
      return { text: `sending…${at}`, tone: 'wait' as const }
    case 'PREPARED':
      return { text: `opened in WhatsApp${at}`, tone: 'ok' as const }
    case 'FAILED':
      return { text: `failed${at}`, tone: 'bad' as const }
    case 'SKIPPED':
      return { text: `discarded${at}`, tone: 'bad' as const }
    default:
      return { text: `${String(m.status ?? '').toLowerCase()}${at}`, tone: 'wait' as const }
  }
}

export type WaitingItem = {
  id: string
  requestNo: string
  patient: string
  phone?: string
  service: string
  staff: string
  completed: string
  sent: { text: string; tone: 'ok' | 'wait' | 'bad' } | null
  optOut: boolean
}

/** Completed / closed visits in the range (by completion day) without a rating yet. */
function waitingWhere(f: ReviewFilter) {
  const m = common(f)
  m.status = { $in: ['COMPLETED', 'CLOSED'] }
  m['timeline.completedAt'] = { $gte: dayRange(f.from).start, $lt: dayRange(f.to).end }
  m['feedback.rating'] = { $in: [null, 0] }
  return m
}

export const waitingCount = (f: ReviewFilter) => HomecareRequest.countDocuments(waitingWhere(f))

export async function waitingList(f: ReviewFilter) {
  const m = waitingWhere(f)
  const rows = await withPeople(await HomecareRequest.find(m).sort({ 'timeline.completedAt': -1 }).limit(300).select('requestNo patientId patientSnapshot.name patientSnapshot.phone services assignment timeline.completedAt').lean<any[]>())
  const ids = rows.map((r) => r._id)
  const [logs, patients] = await Promise.all([
    ids.length ? MessageLog.find({ requestId: { $in: ids }, templateKey: 'patient_completed', channel: 'WHATSAPP' }).sort({ at: -1 }).select('requestId status at').lean<any[]>() : [],
    ids.length ? Patient.find({ _id: { $in: rows.map((r) => r.patientId).filter(Boolean) } }).select('consent.whatsapp').lean<any[]>() : [],
  ])
  const last = new Map<string, any>()
  for (const l of logs) if (!last.has(String(l.requestId))) last.set(String(l.requestId), l)
  const optOut = new Set(patients.filter((p) => p.consent?.whatsapp === false).map((p) => String(p._id)))
  return rows.map(
    (r): WaitingItem => ({
      id: String(r._id),
      requestNo: r.requestNo,
      patient: r.patientSnapshot?.name ?? '',
      phone: r.patientSnapshot?.phone || undefined,
      service: (r.services ?? []).map((x: any) => x.name).join(', '),
      staff: [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => p.name).join(', '),
      completed: r.timeline?.completedAt ? fDT.format(new Date(r.timeline.completedAt)) : '',
      sent: last.has(String(r._id)) ? msgState(last.get(String(r._id))) : null,
      optOut: optOut.has(String(r.patientId)),
    }),
  )
}

export type StaffRating = { id: string; name: string; designation?: string; photoUrl?: string; n: number; avg: number; low: number; top: { key: string; n: number }[]; last: string }

/** Per staff member (primary + secondary on the visit) over rated visits in the range. */
export async function staffRatings(f: ReviewFilter) {
  const rows = await withPeople(await HomecareRequest.find(ratedWhere({ ...f, stars: undefined, status: undefined })).select('assignment feedback.rating feedback.tags feedback.at').lean<any[]>())
  const by = new Map<string, { p: any; ratings: number[]; tags: Map<string, number>; last: Date }>()
  for (const r of rows) {
    for (const p of [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean)) {
      const e = by.get(p.id) ?? { p, ratings: [] as number[], tags: new Map<string, number>(), last: new Date(0) }
      e.ratings.push(r.feedback.rating)
      for (const t of r.feedback.tags ?? []) e.tags.set(t, (e.tags.get(t) ?? 0) + 1)
      if (new Date(r.feedback.at) > e.last) e.last = new Date(r.feedback.at)
      by.set(p.id, e)
    }
  }
  const list: StaffRating[] = [...by.values()].map((e) => ({
    id: e.p.id,
    name: e.p.name,
    designation: e.p.designation,
    photoUrl: e.p.photoUrl,
    n: e.ratings.length,
    avg: Math.round((e.ratings.reduce((a, b) => a + b, 0) / e.ratings.length) * 10) / 10,
    low: e.ratings.filter((x) => x <= 2).length,
    top: [...e.tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key, n]) => ({ key, n })),
    last: fDay.format(e.last),
  }))
  const sort = (a: StaffRating, b: StaffRating) => b.avg - a.avg || b.n - a.n
  return { ranked: list.filter((x) => x.n >= 3).sort(sort), few: list.filter((x) => x.n < 3).sort(sort) }
}

// ---------------------------------------------------------------- actions (audited)

async function loadRated(id: string) {
  const r = await HomecareRequest.findOne({ _id: id, deletedAt: null }).select('requestNo patientSnapshot.name feedback').lean<any>()
  if (!r) throw notFound('Visit')
  if (!r.feedback?.rating) throw new ApiError(409, 'NO_FEEDBACK', 'This visit has no feedback yet')
  return r
}

export async function setFollowUp(user: SessionUser, id: string, input: { status: FollowUpStatus; note?: string }) {
  if (!can(user, 'reviews.manage')) throw forbidden()
  const r = await loadRated(id)
  const before = r.feedback.followUp ?? null
  const after = { status: input.status, note: input.note?.trim() || undefined, byId: user.id, byName: user.name, at: new Date() }
  await HomecareRequest.updateOne({ _id: r._id }, { $set: { 'feedback.followUp': after } }, { timestamps: false })
  await audit(user, 'feedback.followup', 'request', r._id, { before, after: { status: after.status, note: after.note ?? null }, label: r.requestNo })
  return { ok: true }
}

export async function setPublic(user: SessionUser, id: string, show: boolean) {
  if (!can(user, 'reviews.manage')) throw forbidden()
  const r = await loadRated(id)
  if (show && !(r.feedback.rating >= 4 && String(r.feedback.comment ?? '').trim())) throw new ApiError(409, 'NOT_PUBLISHABLE', 'Only 4–5 ★ reviews with a comment can be shown on the booking page')
  const set = show
    ? { 'feedback.public': true, 'feedback.publicAt': new Date(), 'feedback.publicById': user.id, 'feedback.publicName': displayName(r.patientSnapshot?.name).split(' ')[0] || 'Patient' }
    : { 'feedback.public': false }
  await HomecareRequest.updateOne({ _id: r._id }, { $set: set }, { timestamps: false })
  await audit(user, 'feedback.publish', 'request', r._id, { before: { public: !!r.feedback.public }, after: { public: show }, label: r.requestNo })
  try {
    revalidatePath('/')
  } catch {}
  return { ok: true }
}

// ---------------------------------------------------------------- public booking page

export type PublicReview = { name: string; rating: number; comment: string; service: string; month: string }

/** Up to 8 reviews the office chose to show (first name only, nothing else about the patient). */
export async function publicReviews(): Promise<PublicReview[]> {
  const rows = await HomecareRequest.find({ 'feedback.public': true, 'feedback.rating': { $gte: 4 }, deletedAt: null })
    .sort({ 'feedback.at': -1 })
    .limit(8)
    .select('services.name feedback.rating feedback.comment feedback.at feedback.publicName')
    .lean<any[]>()
  return rows
    .filter((r) => String(r.feedback?.comment ?? '').trim())
    .map((r) => {
      const c = String(r.feedback.comment).trim()
      return {
        name: r.feedback.publicName || 'Patient',
        rating: r.feedback.rating,
        comment: c.length > 220 ? `${c.slice(0, 217).trimEnd()}…` : c,
        service: r.services?.[0]?.name ?? '',
        month: r.feedback.at ? fMonth.format(new Date(r.feedback.at)) : '',
      }
    })
}

export const tagEn = (k: string) => FEEDBACK_TAGS.find((t) => t.key === k)
