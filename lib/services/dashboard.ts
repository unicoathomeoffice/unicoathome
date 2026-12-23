import 'server-only'
import { HomecareRequest, isOid } from '../models'
import { getSettings } from '../settings'
import { ageGender, dayRange, dhakaDate, isoDay, minutesBetween, relDay, time as fmtTime, clock } from '../format'
import { rankCandidates, slaInfo, withPeople } from './requests'
import type { BoardRow } from '@/components/board/types'
import { houseTone } from '@/components/board/household'

/** "Sabina Akter" → "Sabina A." ; "Dr. Farida Rahman" → "Dr. Farida R." */
export function shortName(name?: string | null) {
  if (!name) return ''
  const parts = name.trim().split(/\s+/)
  const title = /^(Dr\.?|Md\.?|Mst\.?)$/i.test(parts[0]) ? parts.shift() + ' ' : ''
  if (parts.length < 2) return title + (parts[0] ?? '')
  return `${title}${parts[0]} ${parts[parts.length - 1][0]}.`
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

/** Start of the current week in Dhaka (weeks start on Saturday, as the hospital rota does). */
function weekStart() {
  const today = isoDay()
  const { start } = dayRange(today)
  const dow = new Date(`${today}T12:00:00+06:00`).getUTCDay() // 0 Sun … 6 Sat
  const back = (dow + 1) % 7 // days since Saturday
  return new Date(start.getTime() - back * 86400_000)
}

export type Escalation = {
  id: string
  requestNo: string
  kind: 'overdue' | 'accept' | 'urgent'
  title: string
  sub: string
  /** live countdown target (accept / urgent) */
  dueAt?: string | null
  subAfter?: string
  action: 'open' | 'reassign'
}

export async function dashboardData() {
  const now = Date.now()
  const days = Array.from({ length: 14 }, (_, i) => isoDay(now - (13 - i) * 86400_000))
  const from = dayRange(days[0]).start
  const ws = weekStart()
  const { start: todayStart } = dayRange()
  const [s, open, recent, svcWeek, svcToday, zonesWeek, zonesToday] = await Promise.all([
    getSettings(),
    HomecareRequest.find({ status: { $in: ['NEW', 'VERIFIED', 'CONFIRMED', 'RESCHEDULED', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED'] }, deletedAt: null })
      .select('requestNo status priority patientSnapshot services scheduledAt slot expectedDurationMin timeline assignment')
      .sort({ scheduledAt: 1 }).lean<any[]>(),
    HomecareRequest.find({ deletedAt: null, $or: [{ 'timeline.requestedAt': { $gte: from } }, { 'timeline.checkInAt': { $gte: from } }, { 'timeline.completedAt': { $gte: from } }] })
      .select('timeline visit.lateMin visit.durationMin expectedDurationMin scheduledAt').lean<any[]>(),
    serviceMix(ws), serviceMix(todayStart), zoneMix(ws), zoneMix(todayStart),
  ])
  await withPeople(open)
  const by = (...st: string[]) => open.filter((r) => st.includes(r.status))

  // ---------------------------------------------------------------- KPI tiles
  const fresh = by('NEW', 'VERIFIED')
  const confirmed = by('CONFIRMED', 'RESCHEDULED')
  const assigned = by('ASSIGNED', 'ACCEPTED')
  const awaiting = by('ASSIGNED').sort((a, b) => +new Date(a.assignment?.respondBy ?? 0) - +new Date(b.assignment?.respondBy ?? 0))
  const inProg = by('IN_PROGRESS')
  const active = by('EN_ROUTE', 'IN_PROGRESS')
  const completed = by('COMPLETED')
  const overdue = by('ACCEPTED', 'EN_ROUTE')
    .filter((r) => r.scheduledAt && now - new Date(r.scheduledAt).getTime() > s.sla.lateAfterMin * 60_000)
    .map((r) => ({ r, late: Math.round((now - new Date(r.scheduledAt).getTime()) / 60000) }))
    .sort((a, b) => b.late - a.late)
  const confirmToday = confirmed.filter((r) => r.scheduledAt && isoDay(r.scheduledAt) === isoDay()).length
  const avgElapsed = avg(inProg.filter((r) => r.timeline?.checkInAt).map((r) => (now - new Date(r.timeline.checkInAt).getTime()) / 60000))

  const kpis = {
    fresh: { n: fresh.length, sub: `${fresh.filter((r) => r.priority !== 'ROUTINE').length} urgent` },
    confirmed: { n: confirmed.length, sub: confirmed.length ? `unassigned${confirmToday ? ` · ${confirmToday} today` : ''}` : 'none waiting' },
    assigned: { n: assigned.length, sub: `${awaiting.length} awaiting accept` },
    inProgress: { n: active.length, sub: inProg.length ? `avg ${avgElapsed} min elapsed` : `${active.length - inProg.length} en route` },
    completed: { n: completed.length, sub: completed.length ? 'awaiting invoice & close' : 'all closed' },
    overdue: { n: overdue.length, sub: overdue[0] ? `${overdue[0].r.requestNo.replace(/^HC-\d+-/, 'HC-…-')} +${overdue[0].late} min` : 'none' },
    awaiting: { n: awaiting.length, dueAt: awaiting[0]?.assignment?.respondBy ? new Date(awaiting[0].assignment.respondBy).toISOString() : null },
  }

  // ---------------------------------------------------------------- 14-day trend + SLA metrics
  const perDay = days.map((d) => recent.filter((r) => r.timeline?.requestedAt && isoDay(r.timeline.requestedAt) === d).length)
  const total = perDay.reduce((a, b) => a + b, 0)

  const response = avg(
    recent.filter((r) => r.timeline?.requestedAt >= from && r.timeline?.confirmedAt).map((r) => minutesBetween(r.timeline.requestedAt, r.timeline.confirmedAt)!).filter((m) => m >= 0),
  )
  const assignment = avg(
    recent
      .filter((r) => r.timeline?.confirmedAt >= from && r.timeline?.assignedAt)
      // Visits booked for a later day are assigned later on purpose; the assignment SLA only applies within 24 h
      .filter((r) => !r.scheduledAt || new Date(r.scheduledAt).getTime() - new Date(r.timeline.confirmedAt).getTime() <= 24 * 3600_000)
      .map((r) => minutesBetween(r.timeline.confirmedAt, r.timeline.assignedAt)!)
      .filter((m) => m >= 0),
  )
  const arrived = recent.filter((r) => r.timeline?.checkInAt >= from)
  const onTime = arrived.length ? Math.round((arrived.filter((r) => (r.visit?.lateMin ?? 0) <= s.sla.lateAfterMin).length / arrived.length) * 100) : null
  const visits = recent.filter((r) => r.timeline?.completedAt >= from && r.visit?.durationMin != null)
  const visitAvg = avg(visits.map((r) => r.visit.durationMin))
  const planned = avg(visits.map((r) => r.expectedDurationMin ?? 45)) ?? 45

  const metrics = [
    { label: 'Avg response', value: response != null ? `${response} min` : '—', target: `target ≤ ${s.sla.confirmRoutineMin}`, bad: response != null && response > s.sla.confirmRoutineMin },
    { label: 'Avg assignment', value: assignment != null ? `${assignment} min` : '—', target: `target ≤ ${s.sla.assignMin}`, bad: assignment != null && assignment > s.sla.assignMin },
    { label: 'On-time arrival', value: onTime != null ? `${onTime}%` : '—', target: 'target ≥ 90%', bad: onTime != null && onTime < 90 },
    { label: 'Avg visit', value: visitAvg != null ? `${visitAvg} min` : '—', target: `target ${planned} planned`, bad: visitAvg != null && visitAvg > planned * (1 + s.sla.overtimePct / 100) },
  ]

  // ---------------------------------------------------------------- live panel
  const live = active
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'IN_PROGRESS' ? -1 : 1))
    .map((r) => ({
      id: String(r._id),
      patient: r.patientSnapshot?.name ?? '',
      patientPhoto: r.patientSnapshot?.photoUrl as string | undefined,
      line: [r.services?.[0]?.name, shortName(r.primaryStaff?.name)].filter(Boolean).join(' · '),
      status: r.status as string,
      checkInAt: r.timeline?.checkInAt ? new Date(r.timeline.checkInAt).toISOString() : null,
      planned: r.expectedDurationMin ?? 45,
      eta: r.scheduledAt ? fmtTime(r.scheduledAt) : null,
      over: r.timeline?.checkInAt ? (now - new Date(r.timeline.checkInAt).getTime()) / 60000 > (r.expectedDurationMin ?? 45) : false,
    }))

  // ---------------------------------------------------------------- escalations
  const esc: Escalation[] = []
  for (const { r, late } of overdue)
    esc.push({
      id: String(r._id),
      requestNo: r.requestNo,
      kind: 'overdue',
      title: `${r.requestNo} overdue`,
      sub: `Check-in ${late} min past ${fmtTime(r.scheduledAt)}${r.primaryStaff ? ` · ${shortName(r.primaryStaff.name)}` : ''}`,
      action: 'open',
    })
  const awaitingSuggestions = await Promise.all(awaiting.slice(0, 4).map(async (r) => ({
    r,
    next: (await rankCandidates(r, 3).catch(() => [])).find((c) => c.id !== String(r.assignment?.primaryStaffId)),
  })))
  for (const { r, next } of awaitingSuggestions) {
    esc.push({
      id: String(r._id),
      requestNo: r.requestNo,
      kind: 'accept',
      title: `${r.requestNo} awaiting accept`,
      sub: `${shortName(r.primaryStaff?.name) || 'Staff'} · `,
      dueAt: r.assignment?.respondBy ? new Date(r.assignment.respondBy).toISOString() : null,
      subAfter: ` left${next ? ` · next: ${shortName(next.name)}` : ''}`,
      action: 'reassign',
    })
  }
  for (const r of fresh.filter((x) => x.priority !== 'ROUTINE')) {
    const sla = slaInfo(r, s)
    const due = sla?.dueAt ? new Date(sla.dueAt) : null
    const lateBy = due && due.getTime() < now ? Math.round((now - due.getTime()) / 60000) : null
    esc.push({
      id: String(r._id),
      requestNo: r.requestNo,
      kind: 'urgent',
      title: `${r.requestNo} ${r.priority.toLowerCase()}, unconfirmed`,
      sub: `${r.patientSnapshot?.name ?? ''} · ${lateBy != null ? `confirmation ${lateBy} min overdue` : 'confirm in '}`,
      dueAt: due && lateBy == null ? due.toISOString() : null,
      action: 'open',
    })
  }

  return { kpis, trend: { days, perDay, total, avg: Math.round((total / 14) * 10) / 10 }, metrics, live, escalations: esc, svcWeek, svcToday, zonesWeek, zonesToday }
}

// ================================================================ requests board (W03)
export type BoardFilters = { status?: string; priority?: string; service?: string; zone?: string; staff?: string; date?: string; q?: string }

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Mongo filter for the board. CLOSED / CANCELLED are limited to the last 3 days unless explicitly filtered. */
export function boardQuery(p: BoardFilters) {
  const f: Record<string, any> = { deletedAt: null }
  const and: any[] = []
  const statuses = p.status?.split(',').filter(Boolean)
  if (statuses?.length) f.status = { $in: statuses }
  // a date filter shows that period's closed / cancelled visits too; otherwise only the last 3 days of them
  if (!statuses?.some((s) => s === 'CLOSED' || s === 'CANCELLED') && !(p.date && p.date !== 'all')) {
    const cut = new Date(Date.now() - 3 * 86400_000)
    and.push({ $or: [{ status: { $nin: ['CLOSED', 'CANCELLED'] } }, { 'timeline.closedAt': { $gte: cut } }, { 'timeline.cancelledAt': { $gte: cut } }] })
  }
  if (p.priority) f.priority = { $in: p.priority.split(',') }
  if (p.service) f['services.code'] = { $in: p.service.split(',') }
  if (p.zone) f['patientSnapshot.area'] = { $in: p.zone.split(',') }
  if (p.staff && isOid(p.staff)) and.push({ $or: [{ 'assignment.primaryStaffId': p.staff }, { 'assignment.secondaryStaffIds': p.staff }] })
  if (p.date && p.date !== 'all') {
    const today = isoDay()
    let start: Date, end: Date
    if (p.date === 'today') ({ start, end } = dayRange(today))
    else if (p.date === 'tomorrow') ({ start, end } = dayRange(isoDay(Date.now() + 86400_000)))
    else if (p.date === 'week') {
      start = dayRange(today).start
      end = new Date(start.getTime() + 7 * 86400_000)
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(p.date)) ({ start, end } = dayRange(p.date))
    else if (p.date === 'month' || p.date === 'lastmonth' || p.date === 'nextmonth' || /^m:\d{4}-\d{2}$/.test(p.date)) {
      // a whole calendar month (Dhaka): this / last / next month, or "m:2026-11"
      let [y, m] = today.split('-').map(Number)
      if (p.date === 'lastmonth') m -= 1
      else if (p.date === 'nextmonth') m += 1
      else if (p.date.startsWith('m:')) [y, m] = p.date.slice(2).split('-').map(Number)
      const first = new Date(Date.UTC(y, m - 1, 1))
      const next = new Date(Date.UTC(y, m, 1))
      start = dayRange(first.toISOString().slice(0, 10)).start
      end = dayRange(next.toISOString().slice(0, 10)).start
    } else if (/^r:\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(p.date)) {
      // a custom range "r:2026-11-01_2026-12-31" (both days included, max a year)
      const [a, b] = p.date.slice(2).split('_').sort()
      start = dayRange(a).start
      end = dayRange(b).end
      if (end.getTime() - start.getTime() > 366 * 86400_000) end = new Date(start.getTime() + 366 * 86400_000)
    } else start = end = null as any
    if (start) {
      const ymd = [isoDay(start)]
      for (let t = start.getTime() + 86400_000; t < end.getTime(); t += 86400_000) ymd.push(isoDay(t))
      // unscheduled requests count on their preferred day, or (ASAP) on the day they came in
      and.push({
        $or: [
          { scheduledAt: { $gte: start, $lt: end } },
          { scheduledAt: null, 'preferred.date': { $in: ymd } },
          { scheduledAt: null, 'preferred.date': null, 'timeline.requestedAt': { $gte: start, $lt: end } },
        ],
      })
    }
  }
  if (p.q?.trim()) {
    const q = escRe(p.q.trim())
    const digits = p.q.replace(/\D/g, '')
    and.push({
      $or: [
        { requestNo: new RegExp(q, 'i') },
        { 'patientSnapshot.name': new RegExp(q, 'i') },
        { 'patientSnapshot.uhid': new RegExp(`^${q}`, 'i') },
        ...(digits.length >= 4 ? [{ 'patientSnapshot.phone': new RegExp(digits.slice(-10)) }] : []),
      ],
    })
  }
  if (and.length) f.$and = and
  return f
}

function scheduleLabel(r: any) {
  const at = r.scheduledAt
  const slot = r.slot || r.preferred?.slot
  if (at) return `${relDay(at)} ${slot && !r.preferred?.time ? clock(slot) : fmtTime(at)}`
  if (r.preferred?.date) return `${relDay(dhakaDate(r.preferred.date))} ${slot ?? r.preferred.time ?? ''}`.trim()
  return `${relDay(r.timeline?.requestedAt ?? r.createdAt)} ASAP`
}

function boardSla(r: any, s: any): BoardRow['sla'] {
  // entered after the visit (past-visit.ts): the board says so until it is closed
  if (r.status === 'COMPLETED' && r.entry?.kind === 'PAST') return { tone: 'a', label: 'Past entry · fill in' }
  if (r.status === 'COMPLETED') return { tone: 'g', label: r.billing?.invoiceNo ? 'Invoice added' : 'Report ready' }
  if (r.status === 'CLOSED') return { tone: 'g', label: `Closed ${isoDay(r.timeline?.closedAt) === isoDay() ? fmtTime(r.timeline?.closedAt) : relDay(r.timeline?.closedAt)}` }
  if (r.status === 'CANCELLED') return { tone: 'g', label: r.cancellation?.reason ? `Cancelled · ${r.cancellation.reason}` : 'Cancelled' }
  const x = slaInfo(r, s)
  return x ? { tone: x.tone, label: x.label } : null
}

export async function boardRows(p: BoardFilters, limit = 400): Promise<BoardRow[]> {
  const [s, rows] = await Promise.all([
    getSettings(),
    HomecareRequest.find(boardQuery(p))
    .select('requestNo status priority patientId patientSnapshot services scheduledAt slot preferred expectedDurationMin timeline assignment billing.invoiceNo cancellation createdAt entry.kind household')
    .sort({ scheduledAt: 1, createdAt: -1 })
    .limit(limit)
    .lean<any[]>(),
  ])
  await Promise.all([withPeople(rows), houseOf(rows)])
  return rows.map((r) => ({
    id: String(r._id),
    requestNo: r.requestNo,
    short: `#${r.requestNo.split('-').pop()}`,
    status: r.status,
    priority: r.priority,
    patientId: String(r.patientId),
    patient: r.patientSnapshot?.name ?? '',
    patientPhoto: r.patientSnapshot?.photoUrl,
    ageGender: ageGender(r.patientSnapshot?.ageYears, r.patientSnapshot?.gender),
    phone: r.patientSnapshot?.phone ?? '',
    area: r.patientSnapshot?.area ?? '',
    services: (r.services ?? []).map((x: any) => x.name).join(', '),
    serviceList: (r.services ?? []).map((x: any) => ({ code: String(x.code ?? ''), name: String(x.name ?? '') })),
    schedule: scheduleLabel(r),
    staff: r.primaryStaff ? { id: r.primaryStaff.id, name: r.primaryStaff.name, short: shortName(r.primaryStaff.name), photoUrl: r.primaryStaff.photoUrl } : null,
    sla: boardSla(r, s),
    checkInAt: r.status === 'IN_PROGRESS' && r.timeline?.checkInAt ? new Date(r.timeline.checkInAt).toISOString() : null,
    planned: r.expectedDurationMin ?? 45,
    hasSchedule: !!r.scheduledAt,
    // for the live clocks on the app's cards: waiting since, visit time, on the way since
    requestedAt: (r.timeline?.requestedAt ?? r.createdAt) ? new Date((r.timeline?.requestedAt ?? r.createdAt)).toISOString() : null,
    scheduledAt: r.scheduledAt ? new Date(r.scheduledAt).toISOString() : null,
    enRouteAt: r.timeline?.enRouteAt ? new Date(r.timeline?.enRouteAt).toISOString() : null,
    ...(r._house && { household: r._house }),
  }))
}

/**
 * Household visits on the board: for every row that is part of a household (2+ patients at one address, one trip),
 * the size, colour and the other members — counted over the whole household, not only the rows loaded.
 */
async function houseOf(rows: any[]) {
  const keys = [...new Set(rows.map((r) => r.household?.key).filter(Boolean))]
  if (!keys.length) return
  const groups = await HomecareRequest.aggregate([
    { $match: { 'household.key': { $in: keys }, deletedAt: null, status: { $ne: 'CANCELLED' } } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: '$household.key', m: { $push: { id: '$_id', no: '$requestNo', name: '$patientSnapshot.name', status: '$status' } } } },
  ])
  const by = new Map<string, any[]>(groups.map((g: any) => [String(g._id), g.m]))
  for (const r of rows) {
    const key = r.household?.key
    const m = key ? by.get(String(key)) : null
    if (!m || m.length < 2 || r.status === 'CANCELLED') continue
    r._house = {
      key: String(key),
      size: m.length,
      tone: houseTone(String(key)),
      others: m.filter((x) => String(x.id) !== String(r._id)).map((x) => ({ short: `#${String(x.no ?? '').split('-').pop()}`, name: x.name ?? '', status: x.status })),
    }
  }
}

async function serviceMix(since: Date): Promise<[string, number][]> {
  const rows = await HomecareRequest.aggregate([
    { $match: { deletedAt: null, 'timeline.completedAt': { $gte: since } } },
    { $unwind: '$services' },
    { $group: { _id: '$services.name', n: { $sum: 1 } } },
    { $sort: { n: -1, _id: 1 } },
    { $limit: 6 },
  ])
  return rows.map((r) => [r._id ?? 'Other', r.n])
}

async function zoneMix(since: Date): Promise<[string, number][]> {
  const rows = await HomecareRequest.aggregate([
    { $match: { deletedAt: null, 'timeline.requestedAt': { $gte: since }, status: { $ne: 'CANCELLED' } } },
    { $group: { _id: '$patientSnapshot.area', n: { $sum: 1 } } },
    { $sort: { n: -1, _id: 1 } },
    { $limit: 5 },
  ])
  return rows.map((r) => [r._id || 'Unspecified', r.n])
}
