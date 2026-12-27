import 'server-only'
import { z } from 'zod'
import { CarePlan, HomecareRequest, Patient, Setting, User, isOid } from '../models'
import { audit, type Meta } from '../audit'
import { bad, forbidden, notFound } from '../api'
import { can } from '../constants'
import { dhakaDate, isoDay } from '../format'
import { waNumber } from '../messaging'
import { addDays, alignTimes, describeSchedule, isMulti, ruleText, scheduleSlots, timesProblem, toHm, toMin, type SchedEnd, type SchedPattern, type Slot } from '../schedule-dates'
import { assign, cancel, confirm, createRequest } from './requests'
import type { SessionUser } from '../auth'

// Repeating schedules (care plans with a `pattern`). A schedule is made from an existing request — visit #1 — and copies
// its patient, services, tests, car, duration and notes. Visits are generated 14 days ahead (3 days when there are
// several a day: every N hours or at set times), each confirmed at its time and assigned to the team of that time, else
// the schedule's team, when it has one (staff still Accept, and get their bag link).
// rollSchedules() keeps them going (from the periodic sweep, at most hourly). Every step is audited.

const HORIZON_DAYS = 14
const HORIZON_MULTI = 3 // several visits a day: fewer days ahead, so dozens of visits (and messages) aren't made at once
const RUN_MS = 35_000 // one run stops here (serverless limit); the next run makes the rest
const horizon = (plan: any) => (isMulti(plan.pattern) ? HORIZON_MULTI : HORIZON_DAYS)
const OPEN = ['NEW', 'VERIFIED', 'CONFIRMED', 'RESCHEDULED', 'ASSIGNED', 'ACCEPTED'] // not started yet
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const hhmm = z.string().regex(/^\d{2}:\d{2}$/)

const Pattern = z
  .object({
    kind: z.enum(['DAILY', 'WEEKDAYS', 'EVERY_N']),
    daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
    everyDays: z.coerce.number().int().min(1).max(60).optional(),
    /** several visits a day: their times · everyHours: they came from "every N hours" */
    times: z.array(hhmm).max(12).optional(),
    everyHours: z.coerce.number().int().min(2).max(12).optional(),
  })
  .refine((p) => p.kind !== 'WEEKDAYS' || (p.daysOfWeek?.length ?? 0) > 0, 'Pick at least one weekday')
  .refine((p) => p.kind !== 'EVERY_N' || (p.everyDays ?? 0) >= 1, 'Every how many days?')
  .superRefine((p, ctx) => {
    const why = p.times?.length ? timesProblem(p.times) : null
    if (why) ctx.addIssue({ code: 'custom', message: why, path: ['times'] })
  })
const End = z
  .object({ kind: z.enum(['COUNT', 'UNTIL', 'ONGOING']), count: z.coerce.number().int().min(1).max(200).optional(), until: ymd.optional() })
  .refine((e) => e.kind !== 'COUNT' || (e.count ?? 0) >= 1, 'How many visits?')
  .refine((e) => e.kind !== 'UNTIL' || !!e.until, 'Until which date?')

export const ScheduleInput = z.object({
  fromRequestId: z.string().refine(isOid, 'Invalid request'),
  pattern: Pattern,
  end: End,
  time: hhmm.optional(),
  title: z.string().trim().max(80).optional(),
  /** false: the coming visits do not take visit #1's team; each one is assigned on its own */
  keepTeam: z.boolean().optional(),
})
/** "repeat" on POST /requests: the same as a schedule, made from the request in the same call (web + app) */
export const RepeatInput = ScheduleInput.omit({ fromRequestId: true })
export const ScheduleEdit = z.object({
  pattern: Pattern.optional(),
  end: End.optional(),
  time: hhmm.optional(),
  title: z.string().trim().max(80).optional(),
  /** the group message of every visit (placeholders); null / '' = back to the standard template */
  groupText: z.string().max(2000).nullable().optional(),
})
export const ScheduleAction = z.object({ action: z.enum(['pause', 'resume', 'stop', 'skip', 'delete']), date: ymd.optional(), /** skip only this visit of the day */ time: hhmm.optional(), reason: z.string().trim().max(160).optional() })

const hm = (d?: Date | string | null) => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d)) : null)
/** the rule as the date maths reads it: it counts from the first visit, or from when it was last changed */
const ruleOf = (plan: any) => {
  const [start, startTime] = plan.ruleFrom ? String(plan.ruleFrom).split('T') : [isoDay(plan.startDate), undefined]
  return { start, startTime, time: plan.time as string, pattern: plan.pattern as SchedPattern, end: plan.end as SchedEnd, skip: (plan.skipDates ?? []) as string[] }
}
const slotKey = (s: Slot) => `${s.date}T${s.time}`
const slotAt = (s: Slot) => dhakaDate(s.date, s.time).getTime()
/** which planned visit a request is: the one it was made for, else its own date and time */
const keyOf = (r: any): string => r.scheduleSlot || (r.scheduledAt ? `${isoDay(r.scheduledAt)}T${hm(r.scheduledAt)}` : r.preferred?.date ? `${r.preferred.date}T${r.preferred.time ?? ''}` : '')
/** cancelled by pausing or changing the schedule (not by a person): its planned visit may be made again */
const released = (r: any) => r.status === 'CANCELLED' && (r.scheduleReleased || ['Schedule paused', 'Schedule changed'].includes(r.cancellation?.reason))
/** planned visits that exist already: by day for one visit a day, by day and time for several */
function coveredBy(plan: any, rows: any[]) {
  const keys = rows.filter((r) => !released(r)).map(keyOf).filter(Boolean)
  const multi = isMulti(plan.pattern)
  const have = new Set(multi ? keys : keys.map((k) => k.slice(0, 10)))
  return (s: Slot) => have.has(multi ? slotKey(s) : s.date)
}
/** the planned visits up to `to` that don't exist yet and are still ahead */
export function visitsToMake(plan: any, rows: any[], to: string): Slot[] {
  const covered = coveredBy(plan, rows)
  return scheduleSlots(ruleOf(plan), isoDay(), to).filter((s) => !covered(s) && slotAt(s) > Date.now())
}
/** this minute, as a slot key */
const nowKey = () => `${isoDay()}T${hm(new Date())}`
/** the first day of a schedule whose first visit is still to come, else null */
const startsOn = (plan: any) => (plan.ruleFrom && String(plan.ruleFrom) > nowKey() && String(plan.ruleFrom).startsWith(isoDay(plan.startDate)) ? isoDay(plan.startDate) : null)
const VISIT_KEYS = 'scheduledAt preferred scheduleSlot scheduleReleased status cancellation.reason'
/** visits that count towards "N visits" so far: done, running or past — not the ones still to come */
const countsAsDone = (r: any) => r.status !== 'CANCELLED' && (!OPEN.includes(r.status) || (r.scheduledAt && new Date(r.scheduledAt).getTime() <= Date.now()))

/** Car times saved for the visit at `from`, moved to the visit at `to` (45 min before 2 PM → 45 min before 8 PM). */
function shiftCar(car: { pickupTime?: string | null; returnTime?: string | null }, from: string | null | undefined, to: string) {
  if (!car.pickupTime) return {}
  const by = from ? toMin(to) - toMin(from) : 0
  return { pickupTime: toHm(toMin(car.pickupTime) + by), returnTime: car.returnTime ? toHm(toMin(car.returnTime) + by) : undefined }
}
/** who goes to the visit at this time: the team of that time, else the schedule's own team */
function teamOf(plan: any, time: string) {
  const own = (plan.teams ?? []).find((t: any) => t.time === time && t.primaryStaffId)
  if (own) return { team: own, instructions: own.instructions ?? plan.instructions, car: own.pickupTime ? shiftCar(own, time, time) : shiftCar(plan.car ?? {}, plan.car?.forTime ?? plan.time, time) }
  return { team: plan.team, instructions: plan.instructions, car: shiftCar(plan.car ?? {}, plan.car?.forTime ?? plan.time, time) }
}
const canRun = (user: SessionUser) => can(user, 'requests.manage')

/** The person a schedule acts as when it makes visits on its own (its creator), as a session-like actor. */
async function actorOf(plan: any): Promise<SessionUser | null> {
  const u = await User.findById(plan.createdBy).select('name role roles status deletedAt').lean<any>()
  if (!u || u.status !== 'ACTIVE' || u.deletedAt) return null
  return { id: String(u._id), name: u.name, role: u.role, roles: [u.role, ...(u.roles ?? [])], permissions: null, client: 'web', jti: 'schedule' } as any
}

async function teamNumbers(ids: unknown[]) {
  const people = await User.find({ _id: { $in: ids.filter(Boolean) } }).select('phone whatsapp').lean<any[]>()
  return people.map((p) => waNumber(p.whatsapp || p.phone)).filter(Boolean)
}

/** Make one planned visit: create → confirm (quiet) → assign the team (if set). */
async function makeVisit(plan: any, slot: Slot, actor: SessionUser, meta: Meta) {
  const { date, time } = slot
  const services: any[] = plan.services ?? []
  const r: any = await createRequest(
    {
      patientId: String(plan.patientId),
      serviceCodes: services.filter((s) => s.code !== 'OTHER').map((s) => s.code),
      otherService: services.filter((s) => s.code === 'OTHER').map((s) => s.name).join(', ') || undefined,
      tests: (plan.tests ?? []).filter((t: string) => !(plan.testItems ?? []).some((i: any) => i.name === t)),
      testItems: plan.testItems ?? [],
      priority: (plan.priority as any) ?? 'ROUTINE',
      preferredDate: date,
      preferredTime: time,
      expectedDurationMin: plan.durationMin ?? undefined,
      complaint: plan.complaint ?? undefined,
      estimatedFee: plan.fee ?? undefined,
      transportNeeded: !!plan.car?.needed,
      source: 'PHONE',
      remarks: `Schedule · ${describeSchedule(plan.pattern, plan.end)}`,
      carePlanId: String(plan._id),
      ignoreDuplicate: true,
      notify: [],
    } as any,
    actor,
    { ...meta, client: 'schedule' },
  )
  r.scheduleSlot = slotKey(slot) // saved by confirm
  await confirm(r, { date, time, notify: [] } as any, actor, { ...meta, client: 'schedule' }, { quiet: true })
  const { team: t, instructions, car } = teamOf(plan, time)
  if (t?.primaryStaffId) {
    const teamIds = [t.primaryStaffId, ...(t.secondaryStaffIds ?? [])]
    await assign(
      r,
      {
        primaryStaffId: String(t.primaryStaffId),
        secondaryStaffIds: (t.secondaryStaffIds ?? []).map(String),
        supportStaffIds: (t.supportStaffIds ?? []).map(String),
        instructions: instructions ?? undefined,
        ...(plan.car?.needed && car.pickupTime ? car : {}),
        notify: await teamNumbers(teamIds), // assignment + bag link to the team — waits in the WhatsApp Outbox for approval
      } as any,
      actor,
      { ...meta, client: 'schedule' },
    )
  }
  return r
}

/** Create the visits the schedule still needs in its horizon. Safe to call often (one run per plan at a time). */
export async function generate(planId: unknown, meta: Meta = {}) {
  const claim = await CarePlan.findOneAndUpdate(
    { _id: planId, status: 'ACTIVE', deletedAt: null, 'pattern.kind': { $exists: true }, $or: [{ rollingAt: null }, { rollingAt: { $lt: new Date(Date.now() - 5 * 60_000) } }] },
    { $set: { rollingAt: new Date() } },
    { new: true },
  )
  if (!claim) return 0
  const plan: any = claim
  let made = 0
  try {
    const actor = await actorOf(plan)
    if (!actor) return 0
    const today = isoDay()
    const to = addDays(today, horizon(plan))
    const began = Date.now()
    let cut = false
    const existing = await HomecareRequest.find({ carePlanId: plan._id, deletedAt: null }).select(VISIT_KEYS).lean<any[]>()
    for (const s of visitsToMake(plan, existing, to)) {
      if (Date.now() - began > RUN_MS) {
        cut = true
        break
      }
      try {
        const r = await makeVisit(plan, s, actor, meta)
        await CarePlan.updateOne({ _id: plan._id }, { $push: { requestIds: r._id } })
        made++
      } catch (e: any) {
        await audit(null, 'schedule.visit_failed', 'care_plan', plan._id, { after: { date: s.date, time: s.time, error: String(e?.message ?? e).slice(0, 200) }, label: plan.title })
      }
    }
    // a counted / dated schedule with no dates left (and none waiting) has ended
    const left = plan.end?.kind === 'ONGOING' || cut ? 1 : visitsToMake(plan, existing, addDays(today, 800)).length
    const ended = left === 0 && !(await HomecareRequest.exists({ carePlanId: plan._id, deletedAt: null, status: { $in: OPEN } }))
    await CarePlan.updateOne({ _id: plan._id }, { $set: { generatedUntil: to, ...(ended ? { status: 'ENDED' } : {}) } })
    if (made) await audit(null, 'schedule.generate', 'care_plan', plan._id, { after: { made, until: to }, label: plan.title })
  } finally {
    await CarePlan.updateOne({ _id: plan._id }, { $set: { rollingAt: null } })
  }
  return made
}

/** Keep every active schedule made ahead — called from the sweep, at most once an hour across all servers. */
export async function rollSchedules() {
  const claim = await Setting.updateOne(
    { key: 'schedules:rollAt', $or: [{ value: { $exists: false } }, { value: { $lt: new Date(Date.now() - 55 * 60_000).toISOString() } }] },
    { $set: { value: new Date().toISOString() } },
    { upsert: false },
  ).catch(() => null)
  if (!claim?.modifiedCount) {
    // first run ever: create the marker
    const exists = await Setting.exists({ key: 'schedules:rollAt' })
    if (exists) return 0
    await Setting.create({ key: 'schedules:rollAt', value: new Date().toISOString() }).catch(() => null)
  }
  const plans = await CarePlan.find({ status: 'ACTIVE', deletedAt: null, 'pattern.kind': { $exists: true } }).select('_id').lean<any[]>()
  let made = 0
  for (const p of plans) made += await generate(p._id).catch(() => 0)
  return made
}

/** Turn a request into visit #1 of a new repeating schedule, and create the next visits. */
export async function createSchedule(input: z.infer<typeof ScheduleInput>, user: SessionUser, meta: Meta = {}) {
  if (!canRun(user)) throw forbidden()
  const r = await HomecareRequest.findOne({ _id: input.fromRequestId, deletedAt: null })
  if (!r) throw notFound('Request')
  if (r.carePlanId) throw bad('This request is already part of a schedule')
  const start = r.scheduledAt ? isoDay(r.scheduledAt) : r.preferred?.date || isoDay()
  const time = input.time ?? hm(r.scheduledAt) ?? r.preferred?.time ?? '10:00'
  if (input.end.kind === 'UNTIL' && input.end.until! < start) throw bad('The end date is before the first visit')
  // several a day: the first visit is one of the times ("every 6 hours" counts from it)
  const pattern = alignTimes(input.pattern, time)
  const why = pattern.times ? timesProblem(pattern.times) : null
  if (why) throw bad(why, { times: why })
  const patient = await Patient.findById(r.patientId).select('name').lean<any>()
  const services = (r.services ?? []).map((s: any) => ({ serviceTypeId: s.serviceTypeId, code: s.code, name: s.name }))
  const plan = await CarePlan.create({
    patientId: r.patientId,
    title: input.title || `${services.map((s: any) => s.name).join(', ') || 'Visits'} · ${patient?.name ?? ''}`.trim(),
    serviceTypeId: services[0]?.serviceTypeId,
    services,
    tests: r.tests ?? [],
    testItems: r.testItems ?? [],
    pattern,
    end: input.end,
    time,
    slot: r.slot,
    startDate: new Date(`${start}T00:00:00+06:00`),
    ruleFrom: `${start}T${time}`,
    weeks: undefined,
    durationMin: r.expectedDurationMin,
    instructions: r.assignment?.instructions,
    complaint: r.clinical?.complaint,
    fee: r.billing?.estimatedFee,
    priority: r.priority,
    team: input.keepTeam !== false && r.assignment?.primaryStaffId ? { primaryStaffId: r.assignment.primaryStaffId, secondaryStaffIds: r.assignment.secondaryStaffIds ?? [], supportStaffIds: r.assignment.supportStaffIds ?? [] } : undefined,
    car: { needed: !!r.transport?.needed, pickupTime: r.transport?.timesSetAt ? hm(r.transport.pickupAt) : undefined, returnTime: r.transport?.timesSetAt && r.transport.returnAt ? hm(r.transport.returnAt) : undefined, forTime: time },
    status: 'ACTIVE',
    requestIds: [r._id],
    createdBy: user.id,
    householdKey: (r as any).household?.key,
  })
  await HomecareRequest.updateOne({ _id: r._id }, { $set: { carePlanId: plan._id, scheduleSlot: `${start}T${time}` } })
  await audit(user, 'schedule.create', 'care_plan', plan._id, { after: { from: r.requestNo, pattern, end: input.end, time }, label: plan.title }, meta)
  const made = await generate(plan._id, meta)
  return { id: String(plan._id), made }
}

/**
 * Assign drawer "use this team for…": every visit of the schedule, or (several a day) every visit at this visit's time.
 * Saved on the schedule for the visits still to be made, and given to the coming ones: the un-assigned ones, and with
 * several visits a day also those that had another team (a night team replacing the day team). `from` = the visit the
 * team was put on; its car times move with each visit's own time.
 */
export async function applyTeamToSeries(planId: unknown, input: any, user: SessionUser, meta: Meta, from: any) {
  const plan = await CarePlan.findById(planId)
  if (!plan) return 0
  const multi = isMulti(plan.pattern)
  const time = keyOf(from).slice(11) || plan.time
  const at = hm(from.scheduledAt) ?? time // its real time (a moved visit): the car times were chosen for this
  const ownCar = input.pickupTime ? shiftCar(input, at, time) : {}
  const byTime = multi && input.seriesScope === 'time'
  const team = { primaryStaffId: input.primaryStaffId, secondaryStaffIds: input.secondaryStaffIds ?? [], supportStaffIds: input.supportStaffIds ?? [] }
  if (byTime) {
    plan.teams = [...(plan.teams ?? []).filter((t: any) => t.time !== time), { time, ...team, instructions: input.instructions || undefined, ...ownCar }]
    if (input.pickupTime && !plan.car?.needed) plan.set('car.needed', true)
  } else {
    plan.team = team
    plan.teams = []
    if (input.pickupTime) plan.car = { needed: true, ...ownCar, forTime: time }
    if (input.instructions) plan.instructions = input.instructions
  }
  await plan.save()
  let n = 0
  const others = await HomecareRequest.find({
    carePlanId: plan._id,
    _id: { $ne: from._id },
    deletedAt: null,
    scheduledAt: { $gt: new Date() },
    ...(multi ? { status: { $in: ['CONFIRMED', 'RESCHEDULED', 'ASSIGNED', 'ACCEPTED'] } } : { status: { $in: ['CONFIRMED', 'RESCHEDULED'] }, 'assignment.primaryStaffId': null }),
  }).sort({ scheduledAt: 1 })
  const people = (primary: unknown, rest: unknown[]) => [String(primary ?? ''), ...rest.map(String).sort()].join()
  const want = people(team.primaryStaffId, [...new Set([...team.secondaryStaffIds, ...team.supportStaffIds].map(String))])
  for (const r of others) {
    if (byTime && keyOf(r).slice(11) !== time) continue
    if (r.assignment?.primaryStaffId && people(r.assignment.primaryStaffId, r.assignment.secondaryStaffIds ?? []) === want) continue
    try {
      const car = input.pickupTime ? shiftCar(input, at, hm(r.scheduledAt) ?? time) : {}
      await assign(r, { ...input, ...car, applyToSeries: false, seriesScope: undefined, date: undefined, time: undefined, slot: undefined, acceptNow: undefined } as any, user, meta)
      n++
    } catch {}
  }
  await audit(user, 'schedule.team', 'care_plan', plan._id, { after: { primaryStaffId: input.primaryStaffId, ...(byTime ? { time } : {}), assigned: n }, label: plan.title }, meta)
  return n
}

/** Cancel the coming visits (all, one day's, or one). release: paused / changed — they may be made again later.
 *  quiet: replaced by other visits of the same schedule, so the patient isn't told "cancelled". */
async function cancelFuture(plan: any, reason: string, user: SessionUser, meta: Meta, opts: { date?: string; time?: string; release?: boolean; quiet?: boolean } = {}) {
  const future = await HomecareRequest.find({ carePlanId: plan._id, deletedAt: null, status: { $in: OPEN }, scheduledAt: { $gt: new Date() } })
  let n = 0
  for (const r of future) {
    if (opts.date && (opts.time ? keyOf(r) !== `${opts.date}T${opts.time}` : isoDay(r.scheduledAt) !== opts.date)) continue
    if (opts.release) r.scheduleReleased = true // saved by cancel
    await cancel(r, { reason }, user, meta, { quietPatient: opts.quiet })
    n++
  }
  return n
}

/** Pause · resume · stop · skip one date · delete. Pausing / stopping / deleting cancels the visits not started yet;
 *  done visits are always kept. Delete is soft (hidden everywhere, kept for history and the audit). */
export async function scheduleAction(id: string, input: z.infer<typeof ScheduleAction>, user: SessionUser, meta: Meta = {}) {
  if (!canRun(user)) throw forbidden()
  if (!isOid(id)) throw notFound('Schedule')
  const plan = await CarePlan.findById(id)
  if (!plan || plan.deletedAt) throw notFound('Schedule')
  let cancelled = 0
  let made = 0
  if (input.action === 'delete') {
    if (plan.status !== 'ENDED') cancelled = await cancelFuture(plan, input.reason || 'Schedule deleted', user, meta)
    plan.status = 'ENDED'
    plan.deletedAt = new Date()
    plan.deletedBy = user.id
    await plan.save()
  } else if (input.action === 'skip') {
    if (!input.date) throw bad('Which date?')
    // one visit of a day with several, or the whole day
    const time = isMulti(plan.pattern) ? input.time : undefined
    plan.skipDates = [...new Set([...(plan.skipDates ?? []), time ? `${input.date}T${time}` : input.date])]
    await plan.save()
    cancelled = await cancelFuture(plan, input.reason || 'Skipped in the schedule', user, meta, { date: input.date, time })
  } else if (input.action === 'pause' || input.action === 'stop') {
    if (plan.status === 'ENDED') throw bad('This schedule has ended')
    plan.status = input.action === 'pause' ? 'PAUSED' : 'ENDED'
    await plan.save()
    cancelled = await cancelFuture(plan, input.reason || (input.action === 'pause' ? 'Schedule paused' : 'Schedule stopped'), user, meta, { release: input.action === 'pause' })
  } else {
    if (plan.status === 'ENDED') throw bad('This schedule has ended — make a new one')
    plan.status = 'ACTIVE'
    await plan.save()
    made = await generate(plan._id, meta)
  }
  await audit(user, `schedule.${input.action}`, 'care_plan', plan._id, { after: { status: plan.status, date: input.date, time: input.time, cancelled, made, reason: input.reason }, label: plan.title }, meta)
  return { status: plan.status, cancelled, made }
}

/** Change the days / times / end: visits not started yet are replaced by ones that follow the new rule, which counts
 *  from now ("after N visits" = N more). */
export async function editSchedule(id: string, input: z.infer<typeof ScheduleEdit>, user: SessionUser, meta: Meta = {}) {
  if (!canRun(user)) throw forbidden()
  if (!isOid(id)) throw notFound('Schedule')
  const plan = await CarePlan.findById(id)
  if (!plan || plan.deletedAt) throw notFound('Schedule')
  const { pattern: wasPattern, end: wasEnd, time: wasTime, title: wasTitle, groupText: wasText } = plan.toObject()
  const before = { pattern: wasPattern, end: wasEnd, time: wasTime, title: wasTitle, ...(input.groupText !== undefined && { groupText: wasText ?? null }) }
  const changed = !!(input.pattern || input.end || input.time)
  if (changed) {
    const today = isoDay()
    if (input.end?.kind === 'UNTIL' && input.end.until! < today) throw bad('The end date has passed')
    const time = input.time ?? plan.time
    const pattern = alignTimes((input.pattern ?? plan.toObject().pattern) as SchedPattern, time)
    const why = pattern.times ? timesProblem(pattern.times) : null
    if (why) throw bad(why, { times: why })
    const rows = await HomecareRequest.find({ carePlanId: plan._id, deletedAt: null }).select(VISIT_KEYS).lean<any[]>()
    const done = rows.filter(countsAsDone).length
    // "every 3 days" kept as it is: the next visit stays on its day; anything else counts from today
    const old = ruleOf(plan)
    const same = pattern.kind === 'EVERY_N' && old.pattern.kind === 'EVERY_N' && pattern.everyDays === old.pattern.everyDays
    const first = same ? scheduleSlots({ ...old, pattern, time, end: { kind: 'ONGOING' }, skip: [] }, today, addDays(today, 61)).find((s) => slotAt(s) > Date.now()) : null
    const total = (plan.countBase ?? 0) + (plan.end?.count ?? 0)
    if (plan.car?.pickupTime && !plan.car.forTime) plan.set('car.forTime', plan.time)
    if (input.end) plan.end = input.end
    else if (plan.end?.kind === 'COUNT') plan.end = { kind: 'COUNT', count: Math.max(1, total - done) }
    plan.countBase = done
    // not started yet: it still starts on its first day, at the new time
    const firstDay = startsOn(plan)
    plan.ruleFrom = firstDay && `${firstDay}T${time}` > nowKey() ? `${firstDay}T${time}` : first ? slotKey(first) : nowKey()
    plan.pattern = pattern
    plan.time = time
    // teams of times that are no longer in the rule
    plan.teams = (plan.teams ?? []).filter((t: any) => pattern.times?.includes(t.time))
  }
  if (input.title) plan.title = input.title
  // the group message only: no visit is cancelled or made again
  if (input.groupText !== undefined) plan.groupText = input.groupText?.trim() ? input.groupText.replace(/\r\n/g, '\n').trim() : undefined
  await plan.save()
  let cancelled = 0
  if (changed) cancelled = await cancelFuture(plan, 'Schedule changed', user, meta, { release: true, quiet: true })
  const made = changed && plan.status === 'ACTIVE' ? await generate(plan._id, meta) : 0
  await audit(user, 'schedule.edit', 'care_plan', plan._id, { before, after: { pattern: plan.pattern, end: plan.end, time: plan.time, title: plan.title, ...(input.groupText !== undefined && { groupText: plan.groupText ?? null }), cancelled, made }, label: plan.title }, meta)
  return { cancelled, made }
}

/**
 * A visit of a schedule, for its group message: the plan in words, "Visit 2 of 4" (no total when ongoing) and the next
 * visit after this one (a made one, else the next planned date). Null when the plan is gone.
 */
export async function seriesInfo(planId: unknown, requestId: unknown): Promise<{ schedule: string; visitOf: string; nextVisit: string; groupText: string } | null> {
  const p = await CarePlan.findById(planId).select('pattern end time ruleFrom startDate skipDates countBase status groupText deletedAt').lean<any>()
  if (!p?.pattern?.kind || p.deletedAt) return null
  const rows = await HomecareRequest.find({ carePlanId: p._id, deletedAt: null }).select(VISIT_KEYS).lean<any[]>()
  const live = rows.filter((r) => r.status !== 'CANCELLED' && r.scheduledAt).sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt))
  const at = (r: any) => new Date(r.scheduledAt).getTime()
  const me = live.findIndex((r) => String(r._id) === String(requestId))
  const ahead = p.status === 'ACTIVE' ? visitsToMake(p, rows, addDays(isoDay(), p.end?.kind === 'ONGOING' ? 30 : 800)) : []
  const total = p.end?.kind === 'ONGOING' ? null : p.end?.kind === 'COUNT' ? (p.countBase ?? 0) + (p.end.count ?? 0) : live.length + ahead.length
  const mine = me >= 0 ? live[me] : null
  const later = mine ? live.find((r) => at(r) > at(mine)) : live.find((r) => at(r) > Date.now())
  const fmt = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('en-US', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' })
  const slot = !later && ahead.find((s) => !mine || slotAt(s) > at(mine))
  return {
    schedule: ruleText(p.pattern, p.end, p.time),
    visitOf: me >= 0 ? `Visit ${me + 1}${total ? ` of ${Math.max(total, me + 1)}` : ''}` : '',
    nextVisit: later ? fmt(new Date(later.scheduledAt)) : slot ? fmt(new Date(slotAt(slot))) : '',
    groupText: p.groupText ?? '',
  }
}

/** The Schedules page: every repeating schedule with its next visit, progress and team. */
export async function listSchedules(user: SessionUser) {
  if (!can(user, 'requests.readAll') && !canRun(user)) throw forbidden()
  const plans = await CarePlan.find({ 'pattern.kind': { $exists: true }, deletedAt: null }).sort({ status: 1, updatedAt: -1 }).limit(200).lean<any[]>()
  const [patients, reqs, staff] = await Promise.all([
    Patient.find({ _id: { $in: plans.map((p) => p.patientId) } }).select('name ageYears gender address.area').lean<any[]>(),
    HomecareRequest.find({ carePlanId: { $in: plans.map((p) => p._id) }, deletedAt: null }).select('carePlanId status scheduledAt').lean<any[]>(),
    User.find({ _id: { $in: plans.flatMap((p) => [p.team?.primaryStaffId, ...(p.teams ?? []).map((t: any) => t.primaryStaffId)]).filter(Boolean) } }).select('name').lean<any[]>(),
  ])
  const now = Date.now()
  return plans.map((p) => {
    const mine = reqs.filter((r) => String(r.carePlanId) === String(p._id) && r.status !== 'CANCELLED')
    const next = mine.filter((r) => r.scheduledAt && new Date(r.scheduledAt).getTime() > now).sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt))[0]
    const pt = patients.find((x) => String(x._id) === String(p.patientId))
    return {
      id: String(p._id),
      title: p.title as string,
      status: p.status as string,
      rule: ruleText(p.pattern, p.end, p.time),
      services: (p.services ?? []).map((s: any) => s.name),
      patient: pt ? { id: String(pt._id), name: pt.name, area: pt.address?.area ?? null } : null,
      team: [...new Set([p.team?.primaryStaffId, ...(p.teams ?? []).map((t: any) => t.primaryStaffId)].map((x) => staff.find((u) => String(u._id) === String(x))?.name).filter(Boolean))].join(', ') || null,
      done: mine.filter((r) => ['COMPLETED', 'CLOSED'].includes(r.status)).length,
      planned: mine.length,
      total: p.end?.kind === 'COUNT' ? (p.countBase ?? 0) + p.end.count : null,
      nextAt: next?.scheduledAt ? new Date(next.scheduledAt).toISOString() : null,
      car: !!p.car?.needed,
    }
  })
}

/** One schedule with its visits (past and coming) and the next planned dates not created yet. */
export async function scheduleDetail(id: string, user: SessionUser) {
  if (!can(user, 'requests.readAll') && !canRun(user)) throw forbidden()
  if (!isOid(id)) throw notFound('Schedule')
  const p = await CarePlan.findById(id).lean<any>()
  if (!p || !p.pattern?.kind || p.deletedAt) throw notFound('Schedule')
  const [patient, visits, team] = await Promise.all([
    Patient.findById(p.patientId).select('name ageYears gender phone address.area').lean<any>(),
    HomecareRequest.find({ carePlanId: p._id, deletedAt: null }).select(`requestNo assignment.primaryStaffId ${VISIT_KEYS}`).sort({ scheduledAt: 1 }).lean<any[]>(),
    User.find({ _id: { $in: [p.team?.primaryStaffId, ...(p.team?.secondaryStaffIds ?? []), ...(p.teams ?? []).flatMap((t: any) => [t.primaryStaffId, ...(t.secondaryStaffIds ?? [])])].filter(Boolean) } }).select('name').lean<any[]>(),
  ])
  const today = isoDay()
  const multi = isMulti(p.pattern)
  const upcoming = p.status === 'ACTIVE' ? visitsToMake(p, visits, addDays(today, 60)).slice(0, multi ? 24 : 12) : []
  const nameOf = (id: unknown) => team.find((u) => String(u._id) === String(id))?.name as string | undefined
  const names = (t: any) => [t?.primaryStaffId, ...(t?.secondaryStaffIds ?? [])].map(nameOf).filter(Boolean) as string[]
  const done = visits.filter(countsAsDone).length
  return {
    id: String(p._id),
    title: p.title as string,
    status: p.status as string,
    rule: ruleText(p.pattern, p.end, p.time),
    multi,
    aheadDays: horizon(p),
    pattern: p.pattern,
    // what is left of "after N visits" — a change counts from now
    end: (p.end?.kind === 'COUNT' ? { ...p.end, count: Math.max(1, (p.countBase ?? 0) + (p.end.count ?? 0) - done) } : p.end) as SchedEnd,
    time: p.time as string,
    services: (p.services ?? []).map((s: any) => s.name),
    patient: patient ? { id: String(patient._id), name: patient.name, area: patient.address?.area ?? null } : null,
    team: names(p.team),
    /** several a day: who goes at each time (own team of that time, else the schedule's) */
    teams: multi ? [...p.pattern.times].sort().map((time: string) => ({ time, names: names(teamOf(p, time).team) })) : [],
    car: p.car ?? null,
    skipDates: p.skipDates ?? [],
    /** the day the schedule was made (Dhaka) — the page says so when the first visit is on another day */
    madeOn: p.createdAt ? isoDay(p.createdAt) : null,
    groupText: (p.groupText as string | undefined) ?? '',
    visits: visits.map((v) => ({ id: String(v._id), requestNo: v.requestNo, status: v.status, at: v.scheduledAt ? new Date(v.scheduledAt).toISOString() : null, slot: keyOf(v), /** cancelled by a pause or a change (made again by the new rule) */ replaced: released(v) })),
    upcoming,
    startsOn: startsOn(p),
  }
}
