import 'server-only'
import { AutomationTemplate, Designation, HomecareRequest, MessageLog, Patient, User, Vehicle, isOid } from '../models'
import { audit } from '../audit'
import { bad, forbidden, notFound } from '../api'
import { can, ROLE_LABEL, type Role } from '../constants'
import { getTemplate, notifyUsers, waNumber } from '../messaging'
import { renderText } from '../templates'
import { getSettings } from '../settings'
import { addressLine, date as fmtDate, time as fmtTime } from '../format'
import { displayName } from '../feedback'
import { requestTests } from '../visit-details'
import { canQueue } from '../wa/status'
import { normGender } from '../salutation'
import type { SessionUser } from '../auth'
import {
  builtInSetup,
  DEFAULT_TIMES,
  dueAt,
  EVE,
  HAS_APP,
  kindOfKey,
  MAX_TIMES,
  REMINDER_KEYS,
  REMINDER_TEMPLATE,
  ROLE_KINDS,
  sortTimes,
  timeLeftText,
  dayGreeting,
  USES_PICKUP,
  validTime,
  nextDue,
  type AutomationTemplateDto,
  type PersonKind,
  type Plan,
  type PlanPerson,
  type RoleKind,
  type RoleSetup,
  type RoleSetups,
  type SentState,
} from '../reminders'

// Visit automation: each person on a visit (patient, care team, driver, supervisors, coordinators, people added by
// hand) gets their own reminders before the visit — app notification and / or WhatsApp, waiting in the Outbox or sent
// directly, per person. Switched on per visit (or by a template's auto-start). No server of our own: runReminders()
// is driven by the 5-minute health ping, the sweep, and the open Automation tab (see app/api/v1/health).

const g = globalThis as unknown as { _hcLastReminders?: number; _hcNoAutoStartUntil?: number }
/** statuses in which reminders run; before = waiting for confirmation, after = the visit has started / ended */
export const PRE_VISIT = ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE']
const WAITING = ['NEW', 'VERIFIED', 'RESCHEDULED']
/** a reminder later than this is not sent any more (the timer runs about every 5 minutes) */
const LATE_MS = 20 * 60_000
const LATE_EVE_MS = 3 * 3600_000

export type Ctx = { coords?: any[]; carSups?: any[]; tpls?: Map<string, any>; msg?: Map<string, Promise<{ body: string; active: boolean }>>; hospitalPhone?: string }

const cleanSetup = (x: any, kind: PersonKind): RoleSetup | null =>
  x && typeof x === 'object' && typeof x.on === 'boolean'
    ? { on: x.on, times: sortTimes((x.times ?? []).filter(validTime)).slice(0, MAX_TIMES), app: x.app !== false && HAS_APP[kind], wa: x.wa !== false, direct: x.direct === true, text: String(x.text ?? '').trim() || undefined }
    : null

/** the role's standard message; asked for once per run, also when several callers want it at the same moment */
function messageOf(kind: PersonKind, ctx: Ctx) {
  ctx.msg ??= new Map()
  const key = REMINDER_TEMPLATE[kind]
  let p = ctx.msg.get(key)
  if (!p) ctx.msg.set(key, (p = getTemplate(key).then((t) => ({ body: t.body, active: t.isActive !== false }))))
  return p
}

async function templateOf(id: unknown, ctx: Ctx) {
  if (!id) return null
  ctx.tpls ??= new Map()
  const k = String(id)
  if (!ctx.tpls.has(k)) ctx.tpls.set(k, await AutomationTemplate.findOne({ _id: id, deletedAt: null }).lean<any>())
  return ctx.tpls.get(k)
}

const hasRole = (...roles: Role[]) => ({ $or: [{ role: { $in: roles } }, { roles: { $in: roles } }], status: 'ACTIVE', deletedAt: null })

/** Who is on this visit and what each of them gets: the stored choices over the visit's template over the built-in plan. */
export async function resolvePlan(r: any, ctx: Ctx = {}): Promise<Plan> {
  const a = r.automation ?? {}
  const visitAt: Date | null = r.scheduledAt ? new Date(r.scheduledAt) : null
  const car = r.transport?.needed === true
  const pickupAt: Date | null = car && r.transport?.pickupAt ? new Date(r.transport.pickupAt) : null
  const stage: Plan['stage'] = !visitAt ? 'NONE' : PRE_VISIT.includes(r.status) ? 'PRE' : WAITING.includes(r.status) ? 'WAIT' : 'DONE'
  const base: Plan = { on: a.on === true, onAt: a.onAt ? new Date(a.onAt).toISOString() : undefined, templateId: a.templateId ? String(a.templateId) : undefined, templateName: a.templateName || undefined, visitAt: visitAt?.toISOString() ?? null, pickupAt: pickupAt?.toISOString() ?? null, stage, people: [] }
  if (!visitAt) return base

  const staffIds = [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].filter(Boolean).map(String)
  const driverId = car && r.transport?.driverId ? String(r.transport.driverId) : null
  const who = 'name phone whatsapp photoUrl role designationId hisDesignation gender'
  // everything that needs only the visit is asked for at once (one trip to the database instead of eight)
  const [tpl, coords, carSups, pat, users, vehicle, security, hospitalPhone] = await Promise.all([
    templateOf(a.templateId, ctx),
    // coordinators, and the admins who do the same work where there is no coordinator account
    ctx.coords ?? User.find(hasRole('HC_ADMIN', 'SUPER_ADMIN')).sort({ name: 1 }).select(who).lean<any[]>(),
    car ? ctx.carSups ?? User.find(hasRole('TRANSPORT_SUPERVISOR')).sort({ name: 1 }).select(who).lean<any[]>() : undefined,
    r.patientId ? Patient.findById(r.patientId).select('name phone whatsapp consent uhid address gender').lean<any>() : null,
    staffIds.length || driverId ? User.find({ _id: { $in: [...staffIds, ...(driverId ? [driverId] : [])] } }).select(who).lean<any[]>() : [],
    car && r.transport?.vehicleId ? Vehicle.findById(r.transport.vehicleId).select('name plate model').lean<any>() : null,
    car ? import('./transport-docs').then((m) => m.onCallSupervisors(pickupAt ?? visitAt)) : [],
    ctx.hospitalPhone ?? getSettings().then((x) => x.general.hospitalPhone),
    Promise.all(ROLE_KINDS.map((k) => messageOf(k, ctx))), // the standard messages, ready for the people below
  ])
  ctx.coords = coords
  if (carSups) ctx.carSups = carSups
  ctx.hospitalPhone = hospitalPhone
  const everyone = [...users, ...(ctx.coords ?? []), ...(car ? ctx.carSups ?? [] : [])]
  const desigIds = [...new Set(everyone.map((u) => u.designationId).filter(Boolean).map(String))]
  const desigs = desigIds.length ? await Designation.find({ _id: { $in: desigIds } }).select('title').lean<any[]>() : []
  const roleOf = (u: any) => desigs.find((d) => String(d._id) === String(u.designationId))?.title ?? u.hisDesignation ?? ROLE_LABEL[u.role as Role] ?? ''
  const user = (id: string) => users.find((u) => String(u._id) === id)

  const team = staffIds.map(user).filter(Boolean)
  const driver = driverId ? user(driverId) : null
  const address = addressLine(r.patientSnapshot?.address, pat?.address)
  const uhid = String(r.patientSnapshot?.uhid || pat?.uhid || '').trim()
  const lat = pat?.address?.lat
  const lng = pat?.address?.lng
  const common: Record<string, string> = {
    patientName: r.patientSnapshot?.name ?? '',
    patientGreetName: displayName(r.patientSnapshot?.name),
    uhid,
    uhidTag: uhid ? ` · UHID ${uhid}` : '',
    requestNo: r.requestNo ?? '',
    serviceType: (r.services ?? []).map((x: any) => x.name).join(', '),
    tests: requestTests(r).join(', '),
    date: fmtDate(visitAt),
    visitTime: fmtTime(visitAt),
    slot: fmtTime(visitAt),
    address,
    mapLink: lat != null && lng != null ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : '',
    patientPhone: r.patientSnapshot?.phone ?? '',
    age: r.patientSnapshot?.ageYears != null ? String(r.patientSnapshot.ageYears) : '',
    gender: r.patientSnapshot?.gender ?? '',
    notes: r.assignment?.instructions || r.clinical?.complaint || '',
    teamNames: team.map((u: any) => u.name).join(', '),
    staffName: team[0]?.name ?? '',
    designation: team[0] ? roleOf(team[0]) : '',
    pickupTime: car ? fmtTime(pickupAt ?? visitAt) : '',
    vehicle: vehicle ? [vehicle.name || vehicle.model, vehicle.plate].filter(Boolean).join(' · ') : '',
    driverName: driver?.name ?? '',
    driverPhone: driver?.phone ?? '',
    hospitalPhone: ctx.hospitalPhone ?? '',
  }

  const stored = new Map<string, any>((a.people ?? []).map((p: any) => [p.key, p]))
  const now = Date.now()
  const people: PlanPerson[] = []
  const add = async (x: { key: string; kind: PersonKind; name: string; role: string; phone?: string; userId?: string; photoUrl?: string; gender?: unknown; blocked?: string; primary?: boolean; vars?: Record<string, string> }) => {
    if (people.some((p) => p.key === x.key)) return
    const st = stored.get(x.key)
    const fromTpl = x.kind !== 'CUSTOM' ? cleanSetup(tpl?.roles?.[x.kind], x.kind) : null
    const d = fromTpl ?? builtInSetup(x.kind)
    // a coordinator is on by default only when they assigned the visit; a template's "send directly" counts only
    // when someone who may approve WhatsApp applied it
    const dOn = x.kind === 'COORDINATOR' ? d.on && !!x.primary : d.on
    const msg = await messageOf(x.kind, ctx)
    const baseBody = fromTpl?.text || msg.body
    const anchor = (USES_PICKUP[x.kind] ? pickupAt ?? visitAt : visitAt).toISOString()
    const phone = x.phone && waNumber(x.phone) ? x.phone : undefined
    const p: PlanPerson = {
      key: x.key,
      kind: x.kind,
      name: x.name,
      role: x.role,
      phone,
      userId: x.userId,
      photoUrl: x.photoUrl,
      gender: normGender(x.gender) ?? undefined,
      primary: x.primary,
      anchor,
      blocked: x.blocked ?? (phone ? undefined : 'No WhatsApp number'),
      on: typeof st?.on === 'boolean' ? st.on : dOn,
      times: Array.isArray(st?.times) ? sortTimes(st.times.filter(validTime)) : d.times,
      app: (typeof st?.app === 'boolean' ? st.app : d.app) && HAS_APP[x.kind] && !!x.userId,
      wa: typeof st?.wa === 'boolean' ? st.wa : d.wa,
      direct: typeof st?.direct === 'boolean' ? st.direct : d.direct && a.directOk === true,
      text: String(st?.text ?? '').trim() || undefined,
      sent: (st?.sent ?? []).map((s: any) => ({ t: s.t, forAt: new Date(s.forAt).toISOString(), at: new Date(s.at).toISOString(), state: s.state as SentState, note: s.note || undefined })),
      body: String(st?.text ?? '').trim() || baseBody,
      baseBody,
      vars: {},
    }
    const nd = nextDue(p, now)
    const leftMs = nd ? (nd.t === EVE ? new Date(anchor).getTime() - nd.at.getTime() : nd.t * 60_000) : Math.max(60_000, new Date(anchor).getTime() - now)
    // the preview greets by the hour the next reminder goes at (now, when none is left)
    p.vars = { ...common, ...(x.vars ?? {}), personName: x.name, timeLeft: timeLeftText(leftMs, x.kind === 'PATIENT', nd?.t === EVE), dayGreeting: dayGreeting(nd?.at ?? now, x.kind === 'PATIENT') }
    // only the template's own text can be switched off in Settings → Templates
    if (!msg.active && !p.text && !fromTpl?.text) p.blocked ??= 'This message is switched off in Settings → Templates'
    people.push(p)
  }

  await add({ key: 'PATIENT', kind: 'PATIENT', name: r.patientSnapshot?.name ?? pat?.name ?? 'Patient', role: 'Patient', gender: r.patientSnapshot?.gender ?? pat?.gender, phone: pat?.whatsapp || pat?.phone || r.patientSnapshot?.whatsapp || r.patientSnapshot?.phone, blocked: pat?.consent?.whatsapp === false ? 'Opted out of WhatsApp' : undefined })
  for (const u of team) await add({ key: `STAFF:${u._id}`, kind: 'STAFF', name: u.name, role: roleOf(u) || 'Care team', phone: u.whatsapp || u.phone, userId: String(u._id), photoUrl: u.photoUrl, gender: u.gender, vars: { staffName: u.name, designation: roleOf(u) } })
  if (driver) await add({ key: `DRIVER:${driver._id}`, kind: 'DRIVER', name: driver.name, role: 'Driver', phone: driver.whatsapp || driver.phone, userId: String(driver._id), photoUrl: driver.photoUrl, gender: driver.gender })
  if (car) {
    for (const u of ctx.carSups ?? []) await add({ key: `CARSUP:${u._id}`, kind: 'CAR_SUPERVISOR', name: u.name, role: 'Car supervisor', phone: u.whatsapp || u.phone, userId: String(u._id), photoUrl: u.photoUrl, gender: u.gender })
    for (const s of security) await add({ key: `SEC:${waNumber(s.phone)}`, kind: 'SECURITY', name: s.name, role: 'Security supervisor (on call)', phone: s.phone })
  }
  const assigner = String(r.assignment?.assignedBy ?? r.createdBy ?? '')
  for (const u of ctx.coords ?? []) {
    if (staffIds.includes(String(u._id))) continue // already on the care team
    await add({ key: `COORD:${u._id}`, kind: 'COORDINATOR', name: u.name, role: roleOf(u) || 'Coordinator', phone: u.whatsapp || u.phone, userId: String(u._id), photoUrl: u.photoUrl, gender: u.gender, primary: String(u._id) === assigner })
  }
  for (const e of a.extra ?? []) if (e?.key) await add({ key: e.key, kind: 'CUSTOM', name: e.name || 'Added person', role: e.role || 'Added person', phone: e.phone })
  return { ...base, people }
}

// ---------------------------------------------------------------- sending

type Delivered = { state: SentState; note?: string; logId?: unknown }

/** One reminder to one person now: app notification and / or WhatsApp (Outbox, or directly when their switch says so). */
async function deliver(r: any, p: PlanPerson, opts: { user?: SessionUser | null; text?: string; t?: number } = {}): Promise<Delivered> {
  const left = new Date(p.anchor).getTime() - Date.now()
  const vars: Record<string, string> = { ...p.vars, timeLeft: timeLeftText(Math.max(60_000, left), p.kind === 'PATIENT', opts.t === EVE), dayGreeting: dayGreeting(Date.now(), p.kind === 'PATIENT') }
  const text = renderText(opts.text?.trim() || p.body, vars).trim()
  const notes: string[] = []
  let appSent = false
  if (p.app && p.userId) {
    const what = USES_PICKUP[p.kind] && p.vars.pickupTime ? 'Pick-up' : 'Visit'
    await notifyUsers([p.userId], {
      type: 'REMINDER',
      title: `${what} ${vars.timeLeft} · ${vars.patientName}`,
      body: `${vars.date}, ${USES_PICKUP[p.kind] && vars.pickupTime ? `pick-up ${vars.pickupTime}` : vars.visitTime} · ${vars.serviceType}`,
      requestId: r._id,
      url: p.kind === 'STAFF' || p.kind === 'DRIVER' ? `/m/visits/${r._id}` : `/requests/${r._id}?tab=automation`,
      priority: left < 35 * 60_000 ? 'high' : 'normal',
    })
    appSent = true
  }
  let wa: Delivered | null = null
  if (p.wa) {
    if (p.blocked) notes.push(p.blocked)
    else if (!text) notes.push('Empty message')
    else if (!(await canQueue())) notes.push('WhatsApp not connected')
    else {
      const { queueWhatsApp } = await import('../wa/service')
      const log = await queueWhatsApp({
        to: p.phone!,
        toName: p.kind === 'PATIENT' ? p.name : `${p.name} (${p.role})`,
        text,
        templateKey: REMINDER_TEMPLATE[p.kind],
        requestId: r._id,
        patientId: p.kind === 'PATIENT' ? r.patientId : undefined,
        initiatedBy: opts.user?.id,
        approved: p.direct ? true : undefined,
        priority: 10,
      })
      wa = log.status === 'PENDING' ? { state: 'OUTBOX', logId: log._id } : log.status === 'SKIPPED' ? { state: 'SKIPPED', note: log.error, logId: log._id } : { state: 'SENT', logId: log._id }
      if (wa.note) notes.push(wa.note)
    }
  }
  if (wa && wa.state !== 'SKIPPED') return wa
  if (appSent) return { state: 'APP', note: notes[0], logId: wa?.logId }
  return { state: 'SKIPPED', note: notes[0] ?? 'Nothing to send (App and WhatsApp are both off)', logId: wa?.logId }
}

/** Take a reminder so that only one server sends it. */
async function claim(id: unknown, key: string, t: number, forAt: Date, state: SentState, note?: string) {
  await HomecareRequest.updateOne({ _id: id, 'automation.people.key': { $ne: key } }, { $push: { 'automation.people': { key, sent: [] } } }, { timestamps: false })
  const res = await HomecareRequest.updateOne(
    { _id: id, 'automation.people': { $elemMatch: { key, sent: { $not: { $elemMatch: { t, forAt } } } } } },
    { $push: { 'automation.people.$.sent': { t, forAt, at: new Date(), state, note } } },
    { timestamps: false },
  )
  return res.modifiedCount === 1
}

const settle = (id: unknown, key: string, t: number, forAt: Date, d: Delivered) =>
  HomecareRequest.updateOne(
    { _id: id },
    { $set: { 'automation.people.$[p].sent.$[s].state': d.state, 'automation.people.$[p].sent.$[s].note': d.note ?? null, 'automation.people.$[p].sent.$[s].logId': d.logId ?? null } },
    { arrayFilters: [{ 'p.key': key }, { 's.t': t, 's.forAt': forAt }], timestamps: false },
  )

/** New visits of a template's services start reminders by themselves (only templates with Auto-start on). */
async function autoStart(now: number, dry?: boolean) {
  // nothing has auto-start (the usual case): remembered for 5 minutes, so an idle run costs one small query
  if (g._hcNoAutoStartUntil && now < g._hcNoAutoStartUntil) return 0
  const tpls = await AutomationTemplate.find({ autoStart: true, deletedAt: null, 'services.0': { $exists: true } }).select('name services').lean<any[]>()
  if (!tpls.length) {
    g._hcNoAutoStartUntil = now + 5 * 60_000
    return 0
  }
  let started = 0
  for (const tpl of tpls) {
    const rows = await HomecareRequest.find({
      status: { $in: ['CONFIRMED', 'ASSIGNED', 'ACCEPTED'] },
      scheduledAt: { $gt: new Date(now), $lt: new Date(now + 7 * 86400_000) },
      deletedAt: null,
      'services.code': { $in: tpl.services },
      'automation.on': { $ne: true },
      'automation.autoChecked': { $ne: true },
    })
      .select('requestNo')
      .limit(100)
      .lean<any[]>()
    for (const r of rows) {
      if (dry) {
        started++
        continue
      }
      const res = await HomecareRequest.updateOne(
        { _id: r._id, 'automation.autoChecked': { $ne: true } },
        { $set: { 'automation.on': true, 'automation.onAt': new Date(now), 'automation.autoChecked': true, 'automation.templateId': tpl._id, 'automation.templateName': tpl.name, 'automation.directOk': true } },
        { timestamps: false },
      )
      if (!res.modifiedCount) continue
      await audit(null, 'automation.autostart', 'request', r._id, { after: { on: true, template: tpl.name }, label: r.requestNo })
      started++
    }
  }
  return started
}

/**
 * Send every reminder that is due. Safe to call often and from several servers (each reminder is claimed first).
 * A reminder goes only: after automation was switched on, before the person's anchor time, and at most 20 minutes
 * late (the evening one: 3 hours). When two of one person's reminders are due together only the later one is sent.
 * `dry` lists what would happen and changes nothing.
 */
export async function runReminders(opts: { dry?: boolean; onlyId?: string; force?: boolean } = {}) {
  const now = Date.now()
  // kept light on purpose (server CPU is limited): at most one run every 2 minutes per server, and an idle run is
  // one or two small indexed queries — a visit's people are only looked up when one of its times can be due
  if (!opts.dry && !opts.onlyId && !opts.force) {
    if (g._hcLastReminders && now - g._hcLastReminders < 120_000) return { skipped: true }
    g._hcLastReminders = now
  }
  const out = { started: 0, sent: 0, outbox: 0, app: 0, skipped: 0, plan: [] as { requestNo: string; person: string; t: number; state: string }[] }
  if (!opts.onlyId) out.started = await autoStart(now, opts.dry)
  const light = await HomecareRequest.find({
    'automation.on': true,
    status: { $in: PRE_VISIT },
    deletedAt: null,
    scheduledAt: { $gt: new Date(now - 60_000), $lt: new Date(now + 49 * 3600_000) },
    ...(opts.onlyId ? { _id: opts.onlyId } : {}),
  })
    .select('scheduledAt transport.needed transport.pickupAt automation.templateId automation.people.times')
    .lean<any[]>()
  const ctx: Ctx = {}
  for (const l of light) {
    // could any reminder time of this visit be due right now? (every time anyone on it can have)
    const tpl = await templateOf(l.automation?.templateId, ctx)
    const times = new Set<number>([...DEFAULT_TIMES, ...(l.automation?.people ?? []).flatMap((x: any) => x.times ?? []), ...ROLE_KINDS.flatMap((k) => tpl?.roles?.[k]?.times ?? [])])
    const anchors = [l.scheduledAt, l.transport?.needed && l.transport?.pickupAt].filter(Boolean)
    const maybe = anchors.some((an: Date) => [...times].some((t) => validTime(t) && ((x) => x <= now && now - x <= (t === EVE ? LATE_EVE_MS : LATE_MS))(dueAt(an, t).getTime())))
    if (!maybe) continue
    const r = await HomecareRequest.findById(l._id).lean<any>()
    // checked again on the visit itself: nothing is ever sent for a visit whose reminders are not switched on
    if (!r || r.automation?.on !== true || !PRE_VISIT.includes(r.status)) continue
    const plan = await resolvePlan(r, ctx)
    const floor = plan.onAt ? new Date(plan.onAt).getTime() : 0
    for (const p of plan.people) {
      if (!p.on) continue
      const anchor = new Date(p.anchor)
      if (anchor.getTime() <= now) continue
      const due = p.times
        .map((t) => ({ t, at: dueAt(anchor, t).getTime() }))
        .filter((x) => x.at <= now && x.at >= floor && now - x.at <= (x.t === EVE ? LATE_EVE_MS : LATE_MS) && !p.sent.some((s) => s.t === x.t && s.forAt === p.anchor))
        .sort((a, b) => b.at - a.at)
      if (!due.length) continue
      const [send, ...older] = due
      if (opts.dry) {
        out.plan.push({ requestNo: r.requestNo, person: `${p.name} (${p.role})`, t: send.t, state: p.wa && !p.blocked ? (p.direct ? 'WhatsApp directly' : 'WhatsApp → Outbox') : p.app ? 'app only' : 'nothing' })
        continue
      }
      for (const o of older) await claim(r._id, p.key, o.t, anchor, 'MISSED', 'A later reminder was sent instead')
      if (!(await claim(r._id, p.key, send.t, anchor, 'SENDING'))) continue
      const d = await deliver(r, p, { t: send.t }).catch((e): Delivered => ({ state: 'FAILED', note: String(e?.message ?? e).slice(0, 200) }))
      await settle(r._id, p.key, send.t, anchor, d)
      if (d.state === 'SENT') out.sent++
      else if (d.state === 'OUTBOX') out.outbox++
      else if (d.state === 'APP') out.app++
      else out.skipped++
    }
  }
  return out
}

// ---------------------------------------------------------------- the visit's plan (Automation tab)

const loadVisit = async (id: string) => {
  if (!isOid(id)) throw bad('Unknown visit')
  const r = await HomecareRequest.findOne({ _id: id, deletedAt: null }).lean<any>()
  if (!r) throw notFound('Visit')
  return r
}

export type PlanInput = {
  on: boolean
  templateId?: string | null
  people: { key: string; on: boolean; direct: boolean; app: boolean; wa: boolean; text?: string; times: number[] }[]
  extra: { name: string; phone: string; role?: string }[]
}

export async function savePlan(user: SessionUser, id: string, input: PlanInput) {
  if (!can(user, 'requests.manage')) throw forbidden()
  const r = await loadVisit(id)
  const a = r.automation ?? {}
  const canApprove = can(user, 'messages.approve')
  // people typed in by hand
  const extra: { key: string; name: string; phone: string; role: string }[] = []
  for (const e of input.extra) {
    const n = waNumber(e.phone)
    if (!n || n.length < 10) throw bad(`“${e.phone}” is not a valid WhatsApp number`)
    if (!extra.some((x) => x.key === `CUSTOM:${n}`)) extra.push({ key: `CUSTOM:${n}`, name: e.name.trim() || 'Added person', phone: e.phone.trim(), role: e.role?.trim() || 'Added person' })
  }
  const tpl = input.templateId ? await AutomationTemplate.findOne({ _id: input.templateId, deletedAt: null }).select('name').lean<any>() : null
  const next = { ...a, extra, templateId: tpl?._id, templateName: tpl?.name, directOk: tpl ? (String(a.templateId ?? '') === String(tpl._id) ? a.directOk === true : canApprove) : false }
  const plan = await resolvePlan({ ...r, automation: next })
  const set: Record<string, unknown> = {
    'automation.on': input.on,
    'automation.autoChecked': true,
    'automation.extra': extra,
    'automation.templateId': tpl?._id ?? null,
    'automation.templateName': tpl?.name ?? null,
    'automation.directOk': next.directOk,
  }
  if (input.on && a.on !== true) {
    set['automation.onAt'] = new Date()
    set['automation.onBy'] = user.id
  }
  if (!input.on && a.on === true) set['automation.offAt'] = new Date()
  const filters: Record<string, unknown>[] = []
  let i = 0
  for (const inp of input.people) {
    const p = plan.people.find((x) => x.key === inp.key)
    if (!p) continue
    // "send directly" = approved in advance: only someone who may approve WhatsApp can switch it on
    const direct = inp.direct && (canApprove || p.direct)
    const text = String(inp.text ?? '').trim()
    await HomecareRequest.updateOne({ _id: r._id, 'automation.people.key': { $ne: p.key } }, { $push: { 'automation.people': { key: p.key, sent: [] } } }, { timestamps: false })
    const f = `p${i++}`
    filters.push({ [`${f}.key`]: p.key })
    const at = `automation.people.$[${f}]`
    set[`${at}.on`] = !!inp.on
    set[`${at}.direct`] = direct
    set[`${at}.app`] = !!inp.app && HAS_APP[p.kind]
    set[`${at}.wa`] = !!inp.wa
    set[`${at}.text`] = text && text !== p.baseBody.trim() ? text.slice(0, 1500) : ''
    set[`${at}.times`] = sortTimes(inp.times.filter(validTime)).slice(0, MAX_TIMES)
  }
  await HomecareRequest.updateOne({ _id: r._id }, { $set: set }, { arrayFilters: filters, timestamps: false })
  const on = input.people.filter((p) => p.on).length
  await audit(user, 'automation.update', 'request', r._id, { before: { on: a.on === true, template: a.templateName ?? null }, after: { on: input.on, template: tpl?.name ?? null, people: on, direct: input.people.filter((p) => p.on && p.direct).length }, label: r.requestNo })
  if (input.on) await runReminders({ onlyId: String(r._id) }).catch(() => null)
  return { ok: true }
}

/** One message now to one person on the visit (their own text, or the reminder text). */
export async function sendNow(user: SessionUser, id: string, key: string, text?: string) {
  if (!can(user, 'requests.manage')) throw forbidden()
  const r = await loadVisit(id)
  const plan = await resolvePlan(r)
  // a reminder is about a visit still to come: not before it is confirmed, not after it started
  if (plan.stage !== 'PRE') throw bad(plan.stage === 'WAIT' ? 'Confirm the visit first — then reminders can go' : 'This visit has started or is over — reminders are finished')
  const p = plan.people.find((x) => x.key === key)
  if (!p) throw notFound('Person')
  // from the tab the person's switches may not be saved yet: this message goes by WhatsApp when they have a number
  // a changed text goes out without the Outbox only from a person who may approve WhatsApp
  const sameText = !text?.trim() || text.trim() === p.body.trim()
  const d = await deliver(r, { ...p, wa: true, app: p.app, direct: p.direct && (sameText || can(user, 'messages.approve')) }, { user, text })
  await audit(user, 'automation.send', 'request', r._id, { after: { to: `${p.name} (${p.role})`, state: d.state, note: d.note ?? null }, label: r.requestNo })
  return d
}

/** Switch automation on (with a template) or off for several visits. */
export async function bulkSet(user: SessionUser, ids: string[], input: { on: boolean; templateId?: string | null }) {
  if (!can(user, 'requests.manage')) throw forbidden()
  const tpl = input.on && input.templateId ? await AutomationTemplate.findOne({ _id: input.templateId, deletedAt: null }).select('name').lean<any>() : null
  if (input.on && input.templateId && !tpl) throw notFound('Template')
  const rows = await HomecareRequest.find({ _id: { $in: ids.filter(isOid) }, deletedAt: null, status: { $in: [...PRE_VISIT, ...WAITING] } }).select('requestNo automation.on automation.templateName').lean<any[]>()
  const now = new Date()
  for (const r of rows) {
    const was = r.automation?.on === true
    const set: Record<string, unknown> = { 'automation.on': input.on, 'automation.autoChecked': true }
    const unset: Record<string, 1> = {}
    if (input.on && !was) {
      set['automation.onAt'] = now
      set['automation.onBy'] = user.id
    }
    if (!input.on && was) set['automation.offAt'] = now
    if (tpl) {
      set['automation.templateId'] = tpl._id
      set['automation.templateName'] = tpl.name
      set['automation.directOk'] = can(user, 'messages.approve')
      // each person follows the template again (their sent marks stay)
      for (const f of ['on', 'direct', 'app', 'wa', 'text', 'times']) unset[`automation.people.$[].${f}`] = 1
    }
    await HomecareRequest.updateOne({ _id: r._id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { timestamps: false })
    await audit(user, 'automation.update', 'request', r._id, { before: { on: was, template: r.automation?.templateName ?? null }, after: { on: input.on, template: tpl?.name ?? r.automation?.templateName ?? null, bulk: true }, label: r.requestNo })
  }
  return { ok: true, changed: rows.length }
}

/** This patient's most recent other visit that had a reminder setup, at role level (the people differ per visit). */
export async function lastPlanFor(patientId: unknown, exceptId: unknown) {
  if (!patientId) return null
  const r = await HomecareRequest.findOne({ patientId, _id: { $ne: exceptId }, deletedAt: null, 'automation.people': { $elemMatch: { on: { $in: [true, false] } } } })
    .sort({ scheduledAt: -1 })
    .select('requestNo scheduledAt automation')
    .lean<any>()
  if (!r) return null
  const roles: Partial<Record<PersonKind, RoleSetup>> = {}
  for (const p of r.automation.people ?? []) {
    const kind = kindOfKey(p.key)
    const s = cleanSetup({ ...p, times: p.times ?? [] }, kind)
    if (!s) continue
    // one setup per role: the first person, but a switched-on one wins
    if (!roles[kind] || (!roles[kind]!.on && s.on)) roles[kind] = s
  }
  return { requestNo: r.requestNo as string, date: r.scheduledAt ? fmtDate(r.scheduledAt) : '', roles, extra: ((r.automation.extra ?? []) as any[]).map((e) => ({ name: e.name as string, phone: e.phone as string, role: e.role as string })) }
}

/** Live WhatsApp delivery for each sent mark (waiting in Outbox → sent ✓ → delivered ✓✓ → read): for the screens only. */
export async function withDelivery(r: any, plan: Plan): Promise<Plan> {
  const ids = ((r.automation?.people ?? []) as any[]).flatMap((p) => (p.sent ?? []).map((s: any) => s.logId).filter(Boolean))
  if (!ids.length) return plan
  const logs = await MessageLog.find({ _id: { $in: ids } }).select('status error').lean<any[]>()
  const byId = new Map(logs.map((m) => [String(m._id), m]))
  const raw = new Map<string, any>(((r.automation?.people ?? []) as any[]).map((p) => [p.key, p]))
  for (const p of plan.people)
    for (const s of p.sent) {
      const m = (raw.get(p.key)?.sent ?? []).find((x: any) => x.t === s.t && new Date(x.forAt).toISOString() === s.forAt)
      const log = m?.logId ? byId.get(String(m.logId)) : null
      if (log) {
        s.delivery = log.status
        if (log.status === 'FAILED' && log.error) s.note = log.error
      }
    }
  return plan
}

/** What went out for this visit (WhatsApp reminders; app notifications show on the time chips). */
export async function visitActivity(requestId: unknown) {
  const rows = await MessageLog.find({ requestId, templateKey: { $in: REMINDER_KEYS } }).sort({ at: -1 }).limit(60).select('toName to templateKey status at renderedText error').lean<any[]>()
  return rows.map((m) => ({ id: String(m._id), to: m.toName || m.to, status: m.status as string, at: new Date(m.at ?? m.createdAt ?? Date.now()).toISOString(), text: String(m.renderedText ?? '').slice(0, 400), error: m.error as string | undefined }))
}

// ---------------------------------------------------------------- templates

const toDto = (t: any): AutomationTemplateDto => {
  const roles: RoleSetups = {}
  for (const k of ROLE_KINDS) {
    const s = cleanSetup(t.roles?.[k], k)
    if (s) roles[k] = s
  }
  return { id: String(t._id), name: t.name, note: t.note || undefined, isDefault: !!t.isDefault, services: t.services ?? [], autoStart: !!t.autoStart, roles, updatedAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : undefined, updatedBy: t.updatedByName || undefined }
}

export async function listTemplates(): Promise<AutomationTemplateDto[]> {
  const rows = await AutomationTemplate.find({ deletedAt: null }).sort({ isDefault: -1, name: 1 }).lean<any[]>()
  return rows.map(toDto)
}

export type TemplateInput = { name: string; note?: string; isDefault?: boolean; services: string[]; autoStart: boolean; roles: Partial<Record<RoleKind, { on: boolean; times: number[]; app: boolean; wa: boolean; direct: boolean; text?: string }>> }

export async function saveTemplate(user: SessionUser, id: string | null, input: TemplateInput) {
  if (!can(user, 'templates.manage')) throw forbidden()
  const cur = id ? await AutomationTemplate.findOne({ _id: isOid(id) ? id : null, deletedAt: null }) : null
  if (id && !cur) throw notFound('Template')
  const canApprove = can(user, 'messages.approve')
  const roles: Record<string, RoleSetup> = {}
  for (const k of ROLE_KINDS) {
    const s = cleanSetup(input.roles[k] ?? builtInSetup(k), k) ?? builtInSetup(k)
    // "send directly" needs someone who may approve WhatsApp (an existing one stays as it was)
    s.direct = s.direct && (canApprove || cur?.roles?.[k]?.direct === true)
    roles[k] = { ...s, text: s.text?.slice(0, 1500) }
  }
  const name = input.name.trim()
  if (!name) throw bad('Give the template a name', { name: 'Required' })
  const doc = cur ?? new AutomationTemplate({ createdBy: user.id })
  const before = cur ? { name: cur.name, autoStart: cur.autoStart, services: cur.services } : null
  doc.set({ name, note: input.note?.trim() || undefined, services: [...new Set(input.services)], autoStart: !!input.autoStart && input.services.length > 0, roles, updatedBy: user.id, updatedByName: user.name })
  if (input.isDefault !== undefined) doc.isDefault = !!input.isDefault
  await doc.save()
  g._hcNoAutoStartUntil = 0
  if (doc.isDefault) await AutomationTemplate.updateMany({ _id: { $ne: doc._id }, isDefault: true }, { $set: { isDefault: false } })
  await audit(user, cur ? 'automation.template.update' : 'automation.template.create', 'automation_template', doc._id, { before, after: { name: doc.name, autoStart: doc.autoStart, services: doc.services, isDefault: doc.isDefault }, label: doc.name })
  return toDto(doc.toObject())
}

export async function deleteTemplate(user: SessionUser, id: string) {
  if (!can(user, 'templates.manage')) throw forbidden()
  const cur = await AutomationTemplate.findOne({ _id: isOid(id) ? id : null, deletedAt: null })
  if (!cur) throw notFound('Template')
  cur.deletedAt = new Date()
  cur.autoStart = false
  cur.isDefault = false
  await cur.save()
  await audit(user, 'automation.template.delete', 'automation_template', cur._id, { before: { name: cur.name }, label: cur.name })
  return { ok: true }
}

// ---------------------------------------------------------------- the Automation page

export type UpcomingVisit = {
  id: string
  requestNo: string
  patient: string
  service: string
  serviceCodes: string[]
  visitAt: string
  status: string
  team: string
  on: boolean
  templateName?: string
  people: number
  whatsapp: number
  next: { name: string; role: string; at: string } | null
}

/** Visits of the next `days` days that can have reminders, with each one's automation state. */
export async function upcomingVisits(opts: { days?: number; service?: string; state?: 'on' | 'off' } = {}) {
  const now = Date.now()
  const m: Record<string, any> = { deletedAt: null, status: { $in: [...PRE_VISIT, ...WAITING] }, scheduledAt: { $gt: new Date(now), $lt: new Date(now + (opts.days ?? 7) * 86400_000) } }
  if (opts.service) m['services.code'] = opts.service
  if (opts.state === 'on') m['automation.on'] = true
  if (opts.state === 'off') m['automation.on'] = { $ne: true }
  const rows = await HomecareRequest.find(m).sort({ scheduledAt: 1 }).limit(120).lean<any[]>()
  const ctx: Ctx = {}
  const ids = [...new Set(rows.flatMap((r) => [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])]).filter(Boolean).map(String))]
  const staff = ids.length ? await User.find({ _id: { $in: ids } }).select('name').lean<any[]>() : []
  const nameOf = (id: unknown) => staff.find((u) => String(u._id) === String(id))?.name
  const out: UpcomingVisit[] = []
  for (const r of rows) {
    const on = r.automation?.on === true
    let next: UpcomingVisit['next'] = null
    let people = 0
    let whatsapp = 0
    if (on) {
      const plan = await resolvePlan(r, ctx)
      for (const p of plan.people) {
        if (!p.on) continue
        people++
        if (p.wa && !p.blocked) whatsapp += p.times.filter((t) => dueAt(p.anchor, t).getTime() > now).length
        const nd = nextDue(p, now)
        if (nd && (!next || nd.at.toISOString() < next.at)) next = { name: p.name, role: p.role, at: nd.at.toISOString() }
      }
    }
    out.push({
      id: String(r._id),
      requestNo: r.requestNo,
      patient: r.patientSnapshot?.name ?? '',
      service: (r.services ?? []).map((x: any) => x.name).join(', '),
      serviceCodes: (r.services ?? []).map((x: any) => x.code),
      visitAt: new Date(r.scheduledAt).toISOString(),
      status: r.status,
      team: [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].map(nameOf).filter(Boolean).join(', '),
      on,
      templateName: r.automation?.templateName || undefined,
      people,
      whatsapp,
      next,
    })
  }
  return out
}

/** Reminders across visits, newest first (WhatsApp; the Outbox shows the waiting ones too). */
export async function reminderActivity(limit = 80) {
  const rows = await MessageLog.find({ templateKey: { $in: REMINDER_KEYS } }).sort({ at: -1 }).limit(limit).select('toName to templateKey status at renderedText error requestId').lean<any[]>()
  const reqs = await HomecareRequest.find({ _id: { $in: [...new Set(rows.map((m) => m.requestId).filter(Boolean).map(String))] } }).select('requestNo patientSnapshot.name').lean<any[]>()
  return rows.map((m) => {
    const r = reqs.find((x) => String(x._id) === String(m.requestId))
    return { id: String(m._id), to: (m.toName || m.to) as string, status: m.status as string, at: new Date(m.at ?? m.createdAt ?? Date.now()).toISOString(), text: String(m.renderedText ?? '').slice(0, 300), error: m.error as string | undefined, requestId: m.requestId ? String(m.requestId) : undefined, requestNo: r?.requestNo as string | undefined, patient: r?.patientSnapshot?.name as string | undefined }
  })
}

export async function reminderCounts() {
  const start = new Date(Date.now() - 24 * 3600_000)
  const [sent, outbox, failed] = await Promise.all([
    MessageLog.countDocuments({ templateKey: { $in: REMINDER_KEYS }, at: { $gte: start }, status: { $in: ['SENT', 'SENT_CONFIRMED', 'DELIVERED', 'OPENED', 'QUEUED'] } }),
    MessageLog.countDocuments({ templateKey: { $in: REMINDER_KEYS }, status: 'PENDING' }),
    MessageLog.countDocuments({ templateKey: { $in: REMINDER_KEYS }, at: { $gte: start }, status: 'FAILED' }),
  ])
  return { sent, outbox, failed }
}

/** The sidebar badge: visits whose reminders are running. */
export const runningCount = () => HomecareRequest.countDocuments({ 'automation.on': true, status: { $in: PRE_VISIT }, deletedAt: null, scheduledAt: { $gt: new Date() } })

// ---------------------------------------------------------------- what the screens load

/** The standard message of each role (Settings → Templates), with {placeholders}. */
export async function roleBodies(ctx: Ctx = {}): Promise<Record<RoleKind, string>> {
  const out = {} as Record<RoleKind, string>
  for (const k of ROLE_KINDS) out[k] = (await messageOf(k, ctx)).body
  return out
}

/** Everything the visit's Automation tab shows, in one go. */
export async function automationView(r: any) {
  const ctx: Ctx = {}
  const [plan, templates, last, activity, bodies, waReady] = await Promise.all([resolvePlan(r, ctx).then((p) => withDelivery(r, p)), listTemplates(), lastPlanFor(r.patientId, r._id), visitActivity(r._id), roleBodies(ctx), canQueue()])
  const codes = new Set<string>(((r.services ?? []) as any[]).map((s) => s.code))
  const suggested = templates.find((t) => t.services.some((c) => codes.has(c))) ?? templates.find((t) => t.isDefault)
  return { plan, templates, last, activity, bodies, waReady, suggestedId: suggested?.id }
}
