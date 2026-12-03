import 'server-only'
// "Send a message": ready-made WhatsApp messages sent by hand — staff request to the head of department, bill request
// to the billing people, and any type an admin adds in Settings → Message types. Each message waits in the Outbox for
// approval like every other WhatsApp (queueWhatsApp). No request number in the text (stripRequestNo in queueWhatsApp).
import { z } from 'zod'
import { HomecareRequest, Patient, User } from '../models'
import { can, FIELD_ROLES } from '../constants'
import { getSettings, type QuickPerson, type QuickType } from '../settings'
import { renderText } from '../templates'
import { stripRequestNo, waNumber } from '../messaging'
import { canQueue } from '../wa/status'
import { audit, type Meta } from '../audit'
import { bad, forbidden } from '../api'
import { clock, phone as fmtPhone, time as fmtTime } from '../format'
import { requestTests } from '../visit-details'
import type { SessionUser } from '../auth'
import { loadRequest, templateVars, withPeople } from './requests'

export const BUILTIN_TYPES: QuickType[] = [
  {
    id: 'staff_request',
    name: 'Staff request to HOD',
    body: 'Respected Sir/Madam, we need staff for a home care visit.\nService: {serviceType}\nTests: {tests}\nPatient: {patientName} ({ageSex})\nArea: {area}\nDate & time: {date}, {slot}\nPlease reply with the name of the staff member.\n— {senderName}, Unico HomeCare',
    to: ['HOD'],
    groups: [],
    people: [],
    visit: true,
    app: true,
    active: true,
  },
  {
    id: 'bill_request',
    name: 'Bill request',
    body: 'Respected Sir/Madam, please make the H360 bill for this home care visit.\nPatient: {patientName}{uhidTag}\nPhone: {patientPhone}\nService: {serviceType}\n{billItems}\nVisit: {date}, {slot}\n— {senderName}, Unico HomeCare',
    to: [],
    groups: [],
    people: [],
    visit: true,
    app: true,
    active: true,
  },
]
export const BUILTIN_IDS = new Set(BUILTIN_TYPES.map((t) => t.id))

/** Saved types over the built-ins: a built-in keeps its place and can be edited or switched off, never deleted. */
export async function quickTypes(): Promise<QuickType[]> {
  const saved = ((await getSettings()).quickMessages?.types ?? []) as QuickType[]
  const out = BUILTIN_TYPES.map((b) => ({ ...b, ...(saved.find((s) => s.id === b.id) ?? {}) }))
  for (const s of saved) if (!BUILTIN_IDS.has(s.id)) out.push(s)
  return out
}

export type QuickRecipient = { key: string; name: string; role: string; phone: string; on: boolean }
export type QuickOption = { id: string; name: string; text: string; recipients: QuickRecipient[]; needsVisit: boolean; note?: string }

const isField = (user: SessionUser) => FIELD_ROLES.includes(user.role)

/** "1. CBC (H360 1234)" — one line per test with its H360 code when there is one. */
function billItems(r: any) {
  const items: any[] = (r.testItems ?? []).filter((t: any) => t?.name)
  const named = new Set(items.map((t) => String(t.name).toLowerCase()))
  const typed = requestTests(r).filter((t) => !named.has(String(t).toLowerCase())) // tests typed by hand (no H360 code)
  const rows = [...items.map((t) => `${t.name}${t.code ? ` (H360 ${t.code})` : ''}`), ...typed]
  return rows.map((t, i) => `${i + 1}. ${t}`).join('\n')
}

/** Everything the visit can fill in, for every message type (no short links: these go to staff, not the patient). */
async function visitVars(r: any, user: SessionUser) {
  const base = await templateVars(r)
  const ps = r.patientSnapshot ?? {}
  const start = r.scheduledAt ? new Date(r.scheduledAt) : null
  const raw = String(r.slot ?? r.preferred?.slot ?? '')
  const slot = /\d\s*[–-]\s*\d/.test(raw) ? clock(raw) : start ? `${fmtTime(start)} – ${fmtTime(new Date(start.getTime() + (Number(r.expectedDurationMin) || 45) * 60_000))}` : clock(raw) || 'any time'
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => [`${p.name}${p.designation ? ` (${p.designation})` : ''}`, p.phone ? fmtPhone(p.phone) : ''].filter(Boolean).join(' · '))
  return {
    ...base,
    requestLink: '',
    trackLink: '',
    feedbackLink: '',
    slot,
    patientPhone: ps.phone ? fmtPhone(ps.phone) : '',
    ageSex: [ps.ageYears != null ? `${ps.ageYears} y` : '', ps.gender ?? ''].filter(Boolean).join(' · '),
    area: ps.area ?? '',
    team: team.join(', '),
    billItems: billItems(r),
    senderName: user.name,
  }
}

function render(body: string, vars: Record<string, unknown>) {
  const text = renderText(body, vars)
    .split('\n')
    .filter((l) => !/\{\w+\}/.test(l)) // a placeholder with nothing to fill → the line goes
    .join('\n')
  return stripRequestNo(text)
}

async function recipientsFor(t: QuickType, r: any | null): Promise<QuickRecipient[]> {
  const out: QuickRecipient[] = []
  const seen = new Set<string>()
  const add = (name: string, role: string, phone?: string | null) => {
    const n = waNumber(phone)
    if (!n || n.length < 10 || seen.has(n)) return
    seen.add(n)
    out.push({ key: n, name, role, phone: fmtPhone(phone!), on: true })
  }
  if (r && t.to.includes('HOD')) {
    const { hodRecipients } = await import('./hod')
    // heads of the visit's service only — not the "live updates" group (coordinators who hear about every request)
    for (const c of await hodRecipients(r)) if (c.group.system !== 'live') add(c.name, [c.designation, c.group.name].filter(Boolean).join(' · '), c.phone)
  }
  if (r && t.to.includes('TEAM')) {
    const ids = [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].filter(Boolean)
    const users = ids.length ? await User.find({ _id: { $in: ids } }).select('name phone whatsapp').lean<any[]>() : []
    for (const u of users) add(u.name, 'Care team', u.whatsapp || u.phone)
  }
  if (r && t.to.includes('DRIVER') && r.transport?.driverId) {
    const d = await User.findById(r.transport.driverId).select('name phone whatsapp').lean<any>()
    if (d) add(d.name, 'Driver', d.whatsapp || d.phone)
  }
  if (r && t.to.includes('PATIENT') && r.patientId) {
    const p = await Patient.findById(r.patientId).select('name phone whatsapp consent').lean<any>()
    if (p && p.consent?.whatsapp !== false) add(p.name, 'Patient', p.whatsapp || p.phone)
  }
  if (t.groups.length) {
    const s = await getSettings()
    const groups = (s.hodAlerts?.groups ?? []) as any[]
    for (const c of (s.hodAlerts?.contacts ?? []) as any[]) {
      if (!c.active || !t.groups.includes(c.groupId)) continue
      add(c.name, [c.designation, groups.find((g) => g.id === c.groupId)?.name].filter(Boolean).join(' · '), c.phone)
    }
  }
  for (const p of t.people as QuickPerson[]) if (p.active !== false) add(p.name, p.designation || 'Saved person', p.phone)
  return out
}

/** Every type this user may send now, with the text filled for the visit and who gets it (one call for the form). */
export async function quickOptions(user: SessionUser, requestId?: string | null): Promise<{ options: QuickOption[]; visit: { id: string; label: string } | null; free: boolean }> {
  if (!can(user, 'messages.send')) throw forbidden()
  if (!(await canQueue())) throw bad('WhatsApp is not paired — pair it in Settings → WhatsApp first')
  let r: any = null
  if (requestId) {
    const doc = await loadRequest(requestId, user)
    r = doc.toObject()
    await withPeople([r])
  } else if (!can(user, 'messages.approve')) throw bad('Open a visit to send a message')
  const vars = r ? await visitVars(r, user) : { senderName: user.name }
  const field = isField(user)
  const types = (await quickTypes()).filter((t) => t.active && (!field || t.app) && (!t.visit || r))
  const options: QuickOption[] = []
  for (const t of types) {
    const recipients = await recipientsFor(t, r)
    const note = !recipients.length ? (t.id === 'bill_request' ? 'No billing person set — add them in Settings → Message types' : t.to.includes('HOD') ? 'No head of department is set for this service (Settings → Notification rules)' : 'Nobody to send this to yet') : undefined
    options.push({ id: t.id, name: t.name, text: render(t.body, vars), recipients, needsVisit: t.visit, note })
  }
  const label = r ? [r.patientSnapshot?.name, (r.services ?? []).map((s: any) => s.name).join(', ')].filter(Boolean).join(' · ') : ''
  return { options, visit: r ? { id: String(r._id), label } : null, free: !field }
}

export const SendQuick = z.object({
  typeId: z.string().min(1).max(40), // 'custom' = an own message
  requestId: z.string().max(40).optional().nullable(),
  text: z.string().trim().min(2, 'Write a message').max(1500),
  to: z.array(z.string().max(20)).max(40),
  extra: z.array(z.object({ name: z.string().trim().min(2, 'Give the extra number a name').max(80), phone: z.string().trim().refine((v) => v.replace(/\D/g, '').length >= 10, 'Enter a full mobile number') })).max(10).optional(),
})

/** One WhatsApp per ticked person, each waiting in the Outbox for approval. */
export async function sendQuick(user: SessionUser, input: z.infer<typeof SendQuick>, meta?: Meta) {
  const { options, visit, free } = await quickOptions(user, input.requestId)
  const custom = input.typeId === 'custom'
  const opt = custom ? null : options.find((o) => o.id === input.typeId)
  if (!custom && !opt) throw bad('This message type is not available')
  if (!free && (custom || input.extra?.length)) throw bad('From the app you can send the ready messages to the people listed')
  // who may get it: the type's own list (any type's list for an own message), plus extra numbers typed by office users
  const allowed = new Map<string, QuickRecipient>()
  for (const o of custom ? options : [opt!]) for (const p of o.recipients) allowed.set(p.key, p)
  const people = input.to.map((k) => allowed.get(waNumber(k))).filter(Boolean) as QuickRecipient[]
  for (const x of input.extra ?? []) {
    const n = waNumber(x.phone)
    if (!people.some((p) => p.key === n)) people.push({ key: n, name: x.name, role: 'Typed number', phone: x.phone, on: true })
  }
  if (!people.length) throw bad('Tick at least one person')
  const templateKey = custom ? 'custom' : BUILTIN_IDS.has(opt!.id) ? opt!.id : `quick_${opt!.id}`
  const { queueWhatsApp } = await import('../wa/service')
  const r = visit ? await HomecareRequest.findById(visit.id).select('requestNo patientId').lean<any>() : null
  const ids: string[] = []
  for (const p of people) {
    const log = await queueWhatsApp({ to: p.phone, toName: `${p.name}${p.role ? ` (${p.role})` : ''}`, text: input.text, templateKey, requestId: r?._id, initiatedBy: user.id })
    ids.push(String(log._id))
  }
  await audit(user, 'message.quick', r ? 'request' : 'message', r?._id ?? ids[0], { after: { type: opt?.name ?? 'Own message', to: people.map((p) => p.name) }, label: r?.requestNo ?? opt?.name ?? 'Own message' }, meta)
  return { queued: ids.length, ids }
}
