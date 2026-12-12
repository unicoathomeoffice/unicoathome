import 'server-only'
// A home-care visit that already happened outside the system (a phone booking never entered, a day the app was
// down…), recorded afterwards by an admin. It is saved straight as COMPLETED with the real visit times and team —
// no confirm / assign / complete steps, so NOTHING is sent: no WhatsApp, email, push, HOD alert, car requisition
// or gate pass. The confirm / assign times stay empty, so response-time KPIs skip it. The checklist, vitals,
// notes, report and bill are filled afterwards on the request page (PastEntryCard), then it is closed as usual.
import { z } from 'zod'
import { AssignmentLog, HomecareRequest, User, Vehicle } from '../models'
import { ApiError, bad, forbidden } from '../api'
import { audit } from '../audit'
import { can } from '../constants'
import { date as fmtDate, dayRange, dhakaDate, isoDay, minutesBetween } from '../format'
import type { SessionUser } from '../auth'
import { CreateRequestInput, createRequest } from './requests'

type Meta = { ip?: string; userAgent?: string; client?: string }

const hm = z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm')
const oid = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id')

export const PastInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick the visit date'),
  arrived: hm,
  left: hm,
  team: z.object({ primaryStaffId: oid, secondaryStaffIds: z.array(oid).max(6).default([]) }),
  car: z.object({ used: z.boolean(), driverId: oid.optional(), vehicleId: oid.optional(), pickup: hm.optional(), back: hm.optional() }).optional(),
  billAmount: z.coerce.number().nonnegative().optional(),
  paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'CARD']).optional(),
  reason: z.string().trim().min(3, 'Say why it is entered late').max(200),
})
export type PastInput = z.infer<typeof PastInput>

/** How far back a visit may be entered. */
const MAX_BACK_DAYS = 730

/** The visit's start / end as Dates (a visit past midnight ends on the next day). Throws on a time in the future. */
export function pastTimes(p: Pick<PastInput, 'date' | 'arrived' | 'left'>, now = new Date()) {
  const start = dhakaDate(p.date, p.arrived)
  let end = dhakaDate(p.date, p.left)
  if (end.getTime() <= start.getTime()) end = new Date(end.getTime() + 86400_000) // e.g. 11:30 PM → 12:40 AM
  if (isNaN(start.getTime())) throw bad('Pick the visit date', { date: 'Invalid' })
  if (start.getTime() > now.getTime()) throw bad('That time has not come yet — use the normal booking for a future visit', { arrived: 'In the future' })
  if (end.getTime() > now.getTime()) throw bad('The visit ends in the future — check the Left time', { left: 'In the future' })
  if (now.getTime() - start.getTime() > MAX_BACK_DAYS * 86400_000) throw bad('That is more than 2 years ago', { date: 'Too far back' })
  if (end.getTime() - start.getTime() > 12 * 3600_000) throw bad('A visit longer than 12 hours — check the times', { left: 'Check' })
  return { start, end }
}

/** Another visit for this patient and one of these services on the same Dhaka day (not cancelled) — the usual
 *  sign that the visit is already in the system. */
export async function pastDuplicate(patient: { id?: string; phone?: string }, codes: string[], ymd: string) {
  const { start, end } = dayRange(ymd)
  const who = patient.id ? { patientId: patient.id } : patient.phone ? { 'patientSnapshot.phone': patient.phone } : null
  if (!who) return null
  return HomecareRequest.findOne({ ...who, 'services.code': { $in: codes }, status: { $ne: 'CANCELLED' }, scheduledAt: { $gte: start, $lt: end } })
    .select('requestNo status')
    .lean<any>()
}

export async function recordPastVisit(input: CreateRequestInput, past: PastInput, user: SessionUser, meta: Meta = {}) {
  if (!can(user, 'requests.pastEntry')) throw forbidden('Only admins can enter a visit that already happened')
  const { start, end } = pastTimes(past)
  const ids = [past.team.primaryStaffId, ...past.team.secondaryStaffIds]
  if (new Set(ids).size !== ids.length) throw bad('Check the care team', { primaryStaffId: 'Duplicate team member' })
  // staff who have left since still did the visit: any existing account, active or not
  const people = await User.find({ _id: { $in: ids } }).select('name').lean<any[]>()
  if (people.length !== ids.length) throw bad('One or more team members were not found', { primaryStaffId: 'Not found' })
  const car = past.car?.used ? past.car : undefined
  if (car?.driverId && !(await User.exists({ _id: car.driverId }))) throw bad('Driver not found', { driverId: 'Not found' })
  if (car?.vehicleId && !(await Vehicle.exists({ _id: car.vehicleId }))) throw bad('Vehicle not found', { vehicleId: 'Not found' })

  if (!input.ignoreDuplicate) {
    const codes = [...input.serviceCodes, ...(input.otherService?.trim() ? ['OTHER'] : [])]
    const dupe = await pastDuplicate({ id: input.patientId, phone: input.patient?.phone }, codes, past.date)
    if (dupe) throw new ApiError(409, 'DUPLICATE', `${dupe.requestNo} already records this patient and service on ${fmtDate(start)} — is it the same visit?`, { requestNo: dupe.requestNo })
  }

  const created = await createRequest(
    { ...input, preferredDate: past.date, preferredTime: past.arrived, preferredSlot: undefined, then: undefined, assign: undefined, notify: undefined, carePlanId: undefined, transportNeeded: !!car, paymentMethod: past.paymentMethod ?? input.paymentMethod },
    user,
    meta,
    { silent: true },
  )
  const r = await HomecareRequest.findById(created._id)
  if (!r) throw bad('Could not save the visit')
  const now = new Date()
  r.status = 'COMPLETED'
  r.scheduledAt = start
  r.set('assignment', { teamSize: ids.length, primaryStaffId: past.team.primaryStaffId, secondaryStaffIds: past.team.secondaryStaffIds, assignedBy: user.id, acceptedAt: start })
  // reports and dashboards group by requestedAt: the visit counts on its own day (entry.at / createdAt keep when it was typed in)
  r.set('timeline.requestedAt', start)
  r.set('timeline.acceptedAt', start)
  r.set('timeline.checkInAt', start)
  r.set('timeline.checkOutAt', end)
  r.set('timeline.completedAt', end)
  r.set('visit.checkIn', { at: start })
  r.set('visit.checkOut', { at: end })
  r.set('visit.durationMin', minutesBetween(start, end) ?? 0)
  r.set('visit.lateMin', 0)
  r.set('visit.reportAt', end)
  if (car) {
    const pick = car.pickup ? dhakaDate(past.date, car.pickup) : undefined
    let back = car.back ? dhakaDate(past.date, car.back) : undefined
    if (pick && back && back.getTime() <= pick.getTime()) back = new Date(back.getTime() + 86400_000)
    r.set('transport', { needed: true, mode: 'UNICO_CAR', status: 'DONE', driverId: car.driverId, vehicleId: car.vehicleId, pickupAt: pick, returnAt: back, timesSetBy: user.id, timesSetAt: now, assignedBy: user.id, assignedAt: now, requestedBy: user.id })
    if (back) r.set('returnTrip', { reachedAt: back, reachedBy: 'manual', recordedBy: user.id })
  } else r.set('transport', { needed: false })
  if (past.billAmount != null) r.set('billing.billAmount', past.billAmount)
  if (past.paymentMethod) r.set('billing.method', past.paymentMethod)
  r.set('entry', { kind: 'PAST', reason: past.reason, by: user.id, byName: user.name, at: now })
  r.version = (r.version ?? 0) + 1
  await r.save()

  await AssignmentLog.insertMany(ids.map((id) => ({ requestId: r._id, toStaffId: id, action: 'PAST_ENTRY', by: user.id, reason: past.reason, at: now })))
  const names = Object.fromEntries(people.map((p) => [String(p._id), p.name]))
  await audit(
    user,
    'request.past_entry',
    'request',
    r._id,
    {
      after: {
        status: 'COMPLETED',
        visitDay: isoDay(start),
        arrived: past.arrived,
        left: past.left,
        team: ids.map((id) => names[id]),
        car: car ? { driverId: car.driverId, vehicleId: car.vehicleId, pickup: car.pickup, back: car.back } : undefined,
        billAmount: past.billAmount,
        reason: past.reason,
      },
      label: r.requestNo,
    },
    meta,
  )
  return r
}
