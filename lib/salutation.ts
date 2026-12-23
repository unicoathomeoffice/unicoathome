import 'server-only'
import { HisEmployee, Patient, User } from './models'
import { memo } from './memo'

// "Respected Sir/Madam" → "Respected Sir" / "Respected Madam" from the RECIPIENT's gender. Applied once where every
// WhatsApp / email is logged (queueWhatsApp, prepareWhatsApp, queueEmail), so default templates, templates edited in
// Settings and typed messages all get it. Unknown gender (or a WhatsApp group) keeps "Sir/Madam".

type G = 'M' | 'F' | null

/** "Male" / "female" / "M" / "F" → 'M' | 'F'; anything else → null. */
export function normGender(v: unknown): G {
  const s = String(v ?? '').trim().toLowerCase()
  if (s === 'm' || s.startsWith('male')) return 'M'
  if (s === 'f' || s.startsWith('female')) return 'F'
  return null
}

const SIR_MADAM = /Sir\s*\/\s*Madam/g
// Bangla patient messages: "সম্মানিত স্যার/ম্যাডাম"
const SIR_MADAM_BN = /স্যার\s*\/\s*ম্যাডাম/g

export const needsSalute = (text?: string | null) => !!text && (/Sir\s*\/\s*Madam/.test(text) || /স্যার\s*\/\s*ম্যাডাম/.test(text))

export function salute(text: string, g: G) {
  if (!g) return text
  return text.replace(SIR_MADAM, g === 'M' ? 'Sir' : 'Madam').replace(SIR_MADAM_BN, g === 'M' ? 'স্যার' : 'ম্যাডাম')
}

const last10 = (p?: string | null) => String(p ?? '').replace(/\D/g, '').slice(-10)
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

async function byPhone(phone: string, patientId?: unknown): Promise<G> {
  const d = last10(phone)
  if (d.length < 10) return null
  const re = new RegExp(`${d}$`)
  // 0) picked by an admin in the Outbox for a number known nowhere else ("greeting book")
  const { getSettings } = await import('./settings')
  const book = ((await getSettings()) as any).saluteBook?.[d]
  if (book === 'M' || book === 'F') return book
  // 1) one of our staff: their own gender, else the hospital roster's (same employee ID)
  const u = await User.findOne({ $or: [{ phone: re }, { whatsapp: re }], deletedAt: null }).select('gender employeeId').lean<any>()
  if (u) {
    const g = normGender(u.gender)
    if (g) return g
    const his = u.employeeId ? await HisEmployee.findById(String(u.employeeId)).select('gender').lean<any>() : null
    if (normGender(his?.gender)) return normGender(his?.gender)
  }
  // 2) a department head / alert-group contact with Sir or Madam set (Settings → Notification rules)
  const s = await getSettings()
  const hc = (s.hodAlerts?.contacts ?? []).find((c: any) => c.gender && last10(c.phone) === d)
  if (hc) return normGender(hc.gender)
  // a saved person of a "Send a message" type (e.g. the billing desk), Settings → Message types
  const qp = (s.quickMessages?.types ?? []).flatMap((t: any) => t.people ?? []).find((p: any) => p.gender && last10(p.phone) === d)
  if (qp) return normGender(qp.gender)
  // 3) any hospital employee by phone (department heads, supervisors, alert groups)
  const his = await HisEmployee.findOne({ phoneDigits: d }).select('gender').lean<any>()
  if (normGender(his?.gender)) return normGender(his?.gender)
  // 4) the patient — only when this number really is the patient's (a staff message can carry a patientId too)
  if (patientId) {
    const p = await Patient.findById(patientId).select('gender phone altPhone whatsapp').lean<any>()
    if (p && [p.phone, p.altPhone, p.whatsapp].some((x) => last10(x) === d)) return normGender(p.gender)
  }
  const p = await Patient.findOne({ phone: re }).select('gender').lean<any>()
  return normGender(p?.gender)
}

async function byEmail(email: string): Promise<G> {
  const e = email.trim().toLowerCase()
  if (!e.includes('@')) return null
  const u = await User.findOne({ email: e, deletedAt: null }).select('gender employeeId').lean<any>()
  if (u) {
    const g = normGender(u.gender)
    if (g) return g
    const his = u.employeeId ? await HisEmployee.findById(String(u.employeeId)).select('gender').lean<any>() : null
    if (normGender(his?.gender)) return normGender(his?.gender)
  }
  const p = await Patient.findOne({ email: new RegExp(`^${esc(e)}$`, 'i') }).select('gender').lean<any>()
  return normGender(p?.gender)
}

/** The recipient's gender (cached 2 min per address, so a change in Settings shows soon). WhatsApp groups → unknown. */
export function recipientGender(o: { phone?: string | null; email?: string | null; patientId?: unknown }): Promise<G> {
  if (o.email) return memo(`salute:e:${o.email.toLowerCase()}`, 2 * 60_000, () => byEmail(o.email!)).catch(() => null)
  const to = String(o.phone ?? '')
  if (!to || /^(g|lid):/i.test(to)) return Promise.resolve(null)
  return memo(`salute:p:${last10(to)}:${o.patientId ?? ''}`, 2 * 60_000, () => byPhone(to, o.patientId)).catch(() => null)
}

/** Fill the salutation in a message for this recipient (no lookups when the text has no "Sir/Madam"). */
export async function saluteFor(text: string, o: { phone?: string | null; email?: string | null; patientId?: unknown }) {
  if (!needsSalute(text)) return text
  return salute(text, await recipientGender(o))
}
