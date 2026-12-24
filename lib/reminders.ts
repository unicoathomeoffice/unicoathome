// Visit automation (reminders): shared types, default times, labels and due-time maths. Client-safe (no server
// imports). The engine is lib/services/reminders.ts; the screens are components/request-detail/AutomationTab.tsx and
// components/automation/*.

export const ROLE_KINDS = ['PATIENT', 'STAFF', 'DRIVER', 'CAR_SUPERVISOR', 'SECURITY', 'COORDINATOR'] as const
export type RoleKind = (typeof ROLE_KINDS)[number]
/** a person on a visit: one of the roles, or someone typed in by hand */
export type PersonKind = RoleKind | 'CUSTOM'

export const KIND_LABEL: Record<PersonKind, string> = {
  PATIENT: 'Patient',
  STAFF: 'Care team',
  DRIVER: 'Driver',
  CAR_SUPERVISOR: 'Car supervisor',
  SECURITY: 'Security supervisor',
  COORDINATOR: 'Coordinator',
  CUSTOM: 'Added person',
}

/** the message template each kind uses unless the person has their own text (lib/templates.ts) */
export const REMINDER_TEMPLATE: Record<PersonKind, string> = {
  PATIENT: 'reminder_patient',
  STAFF: 'reminder_staff',
  DRIVER: 'reminder_driver',
  CAR_SUPERVISOR: 'reminder_supervisor',
  SECURITY: 'reminder_supervisor',
  COORDINATOR: 'reminder_supervisor',
  CUSTOM: 'reminder_supervisor',
}
export const REMINDER_KEYS = ['reminder_patient', 'reminder_staff', 'reminder_driver', 'reminder_supervisor'] as const

/** who has the staff app (bell + phone notification) */
export const HAS_APP: Record<PersonKind, boolean> = { PATIENT: false, STAFF: true, DRIVER: true, CAR_SUPERVISOR: true, SECURITY: false, COORDINATOR: true, CUSTOM: false }
/** the driver and the car people count down to the car's pick-up time; everyone else to the visit time */
export const USES_PICKUP: Record<PersonKind, boolean> = { PATIENT: false, STAFF: false, DRIVER: true, CAR_SUPERVISOR: true, SECURITY: true, COORDINATOR: false, CUSTOM: false }

/** A reminder time = minutes before the anchor; EVE = the evening before the visit day, 8 PM (Dhaka). */
export const EVE = -1
export const DEFAULT_TIMES = [EVE, 120, 60, 30, 15]
export const PRESET_TIMES = [EVE, 180, 120, 60, 30, 15, 5]
export const MAX_BEFORE_MIN = 2880 // custom times: up to 2 days before
export const MAX_TIMES = 8

export type RoleSetup = { on: boolean; times: number[]; app: boolean; wa: boolean; direct: boolean; text?: string }
export type RoleSetups = Partial<Record<RoleKind, RoleSetup>>

export const builtInSetup = (kind: PersonKind): RoleSetup => ({ on: true, times: [...DEFAULT_TIMES], app: HAS_APP[kind], wa: true, direct: false })

export type SentState = 'SENDING' | 'SENT' | 'OUTBOX' | 'APP' | 'FAILED' | 'MISSED' | 'SKIPPED'
/** `delivery` = the WhatsApp message's live status (PENDING · QUEUED · SENT · DELIVERED · OPENED · FAILED · SKIPPED) */
export type SentMark = { t: number; forAt: string; at: string; state: SentState; note?: string; delivery?: string }

/** One label for a reminder that went out: what the person on the screen needs to know. */
export function deliveryOf(s: Pick<SentMark, 'state' | 'delivery'>): { label: string; tone: 'ok' | 'read' | 'wait' | 'bad' | 'mute'; ticks: 0 | 1 | 2 } {
  switch (s.delivery) {
    case 'OPENED':
      return { label: 'Read', tone: 'read', ticks: 2 }
    case 'DELIVERED':
      return { label: 'Delivered', tone: 'ok', ticks: 2 }
    case 'SENT':
    case 'SENT_CONFIRMED':
      return { label: 'Sent', tone: 'ok', ticks: 1 }
    case 'QUEUED':
      return { label: 'Sending…', tone: 'wait', ticks: 0 }
    case 'PENDING':
      return { label: 'Waiting in Outbox', tone: 'wait', ticks: 0 }
    case 'FAILED':
      return { label: 'Failed', tone: 'bad', ticks: 0 }
    case 'SKIPPED':
      return { label: 'Not sent', tone: 'bad', ticks: 0 }
  }
  switch (s.state) {
    case 'SENT':
      return { label: 'Sent', tone: 'ok', ticks: 1 }
    case 'OUTBOX':
      return { label: 'Waiting in Outbox', tone: 'wait', ticks: 0 }
    case 'APP':
      return { label: 'App notification', tone: 'ok', ticks: 0 }
    case 'SENDING':
      return { label: 'Sending…', tone: 'wait', ticks: 0 }
    case 'MISSED':
      return { label: 'Missed', tone: 'mute', ticks: 0 }
    case 'FAILED':
      return { label: 'Failed', tone: 'bad', ticks: 0 }
    default:
      return { label: 'Not sent', tone: 'mute', ticks: 0 }
  }
}

export type PlanPerson = RoleSetup & {
  key: string
  kind: PersonKind
  name: string
  role: string
  phone?: string
  userId?: string
  photoUrl?: string
  /** known gender: the greeting becomes Sir or Madam (the same swap the sending does) */
  gender?: 'M' | 'F'
  /** what this person counts down to (ISO): the visit time or the car pick-up time */
  anchor: string
  /** why WhatsApp cannot reach them (opted out, no number) */
  blocked?: string
  sent: SentMark[]
  /** the template's text for this kind (with {placeholders}) and the values to fill it with */
  body: string
  /** the text they get when they have no text of their own (role text of the template, else the message template) */
  baseBody: string
  vars: Record<string, string>
  /** coordinators: the one who assigned the visit (on by default) */
  primary?: boolean
}

export type Plan = {
  on: boolean
  onAt?: string
  templateId?: string
  templateName?: string
  visitAt: string | null
  pickupAt: string | null
  /** PRE = reminders can run · WAIT = not confirmed yet · DONE = visit started / finished / cancelled · NONE = no visit time */
  stage: 'PRE' | 'WAIT' | 'DONE' | 'NONE'
  people: PlanPerson[]
}

export type AutomationTemplateDto = { id: string; name: string; note?: string; isDefault: boolean; services: string[]; autoStart: boolean; roles: RoleSetups; updatedAt?: string; updatedBy?: string }

const DHAKA_MS = 6 * 3600_000

/** When reminder `t` is due for an anchor time. */
export function dueAt(anchor: string | Date, t: number): Date {
  const a = new Date(anchor)
  if (t !== EVE) return new Date(a.getTime() - t * 60_000)
  // the evening before the anchor's Dhaka day, 20:00 (= 14:00 UTC)
  const d = new Date(a.getTime() + DHAKA_MS)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - 1, 14, 0, 0))
}

/** "Eve 8 PM" · "2 h" · "45 min" · "1 day" */
export function timeLabel(t: number) {
  if (t === EVE) return 'Evening before · 8 PM'
  if (t % 1440 === 0) return `${t / 1440} day${t === 1440 ? '' : 's'} before`
  if (t >= 60 && t % 60 === 0) return `${t / 60} h before`
  if (t > 60) return `${Math.floor(t / 60)} h ${t % 60} min before`
  return `${t} min before`
}
export function timeShort(t: number) {
  if (t === EVE) return 'Eve 8 PM'
  if (t % 1440 === 0) return `${t / 1440} d`
  if (t >= 60 && t % 60 === 0) return `${t / 60} h`
  if (t > 60) return `${Math.floor(t / 60)}h ${t % 60}m`
  return `${t} min`
}

/** "in 2 hours" / "in 45 minutes" / "tomorrow" (Bangla: "2 ঘণ্টা পর" / "আগামীকাল") for the message — from the real
 *  time left, so a reminder that goes a little late is still true. */
export function timeLeftText(ms: number, bn = false, eve = false) {
  // the evening-before reminder always speaks of tomorrow ("in 13 hours" reads oddly at 8 PM)
  if (eve) return bn ? 'আগামীকাল' : 'tomorrow'
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min >= 20 * 60) {
    const days = Math.round(min / 1440)
    if (days <= 1) return bn ? 'আগামীকাল' : 'tomorrow'
    return bn ? `${days} দিন পর` : `in ${days} days`
  }
  if (min >= 60) {
    const h = Math.floor(min / 60)
    const m = Math.round((min % 60) / 5) * 5
    if (bn) return m ? `${h} ঘণ্টা ${m} মিনিট পর` : `${h} ঘণ্টা পর`
    return m ? `in ${h} h ${m} min` : `in ${h} hour${h === 1 ? '' : 's'}`
  }
  return bn ? `${min} মিনিট পর` : `in ${min} minute${min === 1 ? '' : 's'}`
}

/** "Good morning" / "Good afternoon" / "Good evening" (patient: "শুভ সকাল" / "শুভ অপরাহ্ন" / "শুভ সন্ধ্যা") by the
 *  clock in Dhaka at the moment the reminder goes: morning 5 AM – 12 noon, afternoon 12 – 5 PM, evening after that. */
export function dayGreeting(at: Date | number = Date.now(), bn = false) {
  const h = (new Date(at).getUTCHours() + 6) % 24 // Asia/Dhaka is UTC+6 all year
  if (h >= 5 && h < 12) return bn ? 'শুভ সকাল' : 'Good morning'
  if (h >= 12 && h < 17) return bn ? 'শুভ অপরাহ্ন' : 'Good afternoon'
  return bn ? 'শুভ সন্ধ্যা' : 'Good evening'
}

/** sort latest-first in time (EVE is the earliest reminder) */
export const sortTimes = (times: number[]) => [...new Set(times)].sort((a, b) => (a === EVE ? -1 : b === EVE ? 1 : b - a))

export const validTime = (t: number) => t === EVE || (Number.isInteger(t) && t >= 1 && t <= MAX_BEFORE_MIN)

/** PATIENT · STAFF:<id> · DRIVER:<id> · CARSUP:<id> · SEC:<number> · COORD:<id> · CUSTOM:<number> */
export function kindOfKey(key: string): PersonKind {
  const p = key.split(':')[0]
  return p === 'PATIENT' ? 'PATIENT' : p === 'STAFF' ? 'STAFF' : p === 'DRIVER' ? 'DRIVER' : p === 'CARSUP' ? 'CAR_SUPERVISOR' : p === 'SEC' ? 'SECURITY' : p === 'COORD' ? 'COORDINATOR' : 'CUSTOM'
}

/** Placeholders offered in the message editors (all filled by lib/services/reminders.ts). */
export const REMINDER_PLACEHOLDERS = ['dayGreeting', 'personName', 'patientName', 'patientGreetName', 'timeLeft', 'visitTime', 'date', 'serviceType', 'address', 'mapLink', 'patientPhone', 'teamNames', 'staffName', 'pickupTime', 'vehicle', 'driverName', 'driverPhone', 'tests', 'hospitalPhone'] as const

/** The next reminder still to come for a person (on, not sent for this anchor), or null. */
export function nextDue(p: Pick<PlanPerson, 'on' | 'times' | 'anchor' | 'sent'>, now: number): { t: number; at: Date } | null {
  if (!p.on) return null
  let best: { t: number; at: Date } | null = null
  for (const t of p.times) {
    const at = dueAt(p.anchor, t)
    if (at.getTime() <= now) continue
    if (p.sent.some((s) => s.t === t && s.forAt === p.anchor)) continue
    if (!best || at < best.at) best = { t, at }
  }
  return best
}

/** Sample values for message previews where no visit is open (the template maker on the Automation page). */
export const SAMPLE_VARS: Record<string, string> = {
  personName: 'Shirin Akhter',
  patientName: 'MST. RAHIMA BEGUM',
  patientGreetName: 'Rahima Begum',
  uhid: '20261234',
  uhidTag: ' · UHID 20261234',
  timeLeft: 'in 2 hours',
  dayGreeting: 'Good morning',
  visitTime: '10:00 AM',
  slot: '10:00 AM',
  date: '25 Dec 2026',
  serviceType: 'Sample collection',
  tests: 'CBC, S. Creatinine',
  address: 'House 12, Road 5, Dhanmondi, Dhaka',
  mapLink: 'https://www.google.com/maps/search/?api=1&query=23.7461,90.3742',
  patientPhone: '+880 1711-000000',
  teamNames: 'Shirin Akhter, Md. Khairul Hasan',
  staffName: 'Shirin Akhter',
  designation: 'Staff Nurse',
  pickupTime: '9:20 AM',
  vehicle: 'Car 1 · Dhaka Metro-Cha 11-2233',
  driverName: 'Md Karim',
  driverPhone: '+880 1811-000000',
  hospitalPhone: '+880 1841-996655',
}
export const sampleVars = (kind: PersonKind): Record<string, string> => (kind === 'PATIENT' ? { ...SAMPLE_VARS, timeLeft: '2 ঘণ্টা পর', dayGreeting: 'শুভ সকাল' } : SAMPLE_VARS)
