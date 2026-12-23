import 'server-only'
import { cache } from 'react'
import { Setting } from './models'
import { db } from './db'
import { SLOTS, type AlertEvent } from './constants'
import { forget, memo } from './memo'

export const HOD_CATEGORIES = ['Doctor', 'Nursing', 'Lab', 'Physio'] as const
/** groupId: which alert group; services: optional ServiceType codes this person is limited to.
 *  category: first-version field (contacts keyed by category) — read as group `cat-<category>`. */
export type HodContact = { id: string; groupId?: string; category?: (typeof HOD_CATEGORIES)[number]; name: string; designation: string; phone: string; /** "Respected Sir" (M) / "Madam" (F) in messages */ gender?: 'M' | 'F'; services?: string[]; active: boolean }
/** category: built-in group following a ServiceType category; services: codes, or 'ALL'; message: own WhatsApp text
 *  (new requests only); events: what the group hears about (missing = new requests only); system: built-in Security /
 *  Transport group (lib/services/hod.ts), can't be deleted */
export type HodGroup = { id: string; name: string; category?: string; services: 'ALL' | string[]; message?: string; active: boolean; events?: AlertEvent[]; system?: 'security' | 'transport' | 'live' }

/** "Send a message" (Settings → Message types; lib/services/quick-messages.ts) */
export type QuickPerson = { id: string; name: string; designation?: string; phone: string; gender?: 'M' | 'F'; active: boolean }
export const QUICK_TO = ['HOD', 'TEAM', 'DRIVER', 'PATIENT'] as const
/** to: HOD = heads of the visit's service · TEAM = the care team · DRIVER · PATIENT; groups: alert-group ids
 *  (Notification rules); people: fixed people (e.g. the billing desk); visit: the text needs a visit;
 *  app: field staff may send it from the phone app; builtin: one of the two that come with the system */
export type QuickType = { id: string; name: string; body: string; to: (typeof QUICK_TO)[number][]; groups: string[]; people: QuickPerson[]; visit: boolean; app: boolean; active: boolean }
/** An optional ready line to tick under the group message ("@… please prepare the bill copy.") */
export type GroupLine = { id: string; label: string; text: string; active: boolean }

/** Non-secret configuration editable from Settings (W15 / A5). Secrets stay in env vars. */
export const DEFAULT_SETTINGS = {
  general: {
    hospitalName: 'Unico Hospitals PLC',
    department: 'Family Medicine · Home Care',
    hospitalPhone: process.env.HOSPITAL_PHONE ?? '+880 1841-996655',
    address: 'Plot 1, Road 12, Dhaka',
    workingHours: { from: '08:00', to: '20:00' },
    /** pin of the hospital: return-trip tracking ends when staff come within radiusM of it */
    hospitalLocation: { lat: null as number | null, lng: null as number | null, radiusM: 150 },
    slots: [...SLOTS] as string[],
  },
  /** Public online booking (home page): slot grid, capacity and closures — managed in Settings → Online booking */
  booking: {
    enabled: true,
    from: '09:00',
    to: '17:00',
    slotMin: 60, // visit slot length
    bufferMin: 0, // travel / gap after each slot
    capacity: 1, // visits that can run in the same slot (teams)
    leadMin: 120, // minimum notice before a slot starts
    daysAhead: 14,
    closedWeekdays: [] as number[], // 0 = Sunday … 6 = Saturday
    closedDates: [] as string[], // YYYY-MM-DD holidays
    blocked: [] as string[], // 'YYYY-MM-DD HH:MM' slots blocked by hand
    holdNew: false, // unconfirmed (new) requests also occupy their slot
  },
  /** Google Maps cost control (free tier). Public pages fall back to OpenStreetMap when a cap is reached. */
  /** AI writing help (lib/ai, Settings → AI) — runs only when a person presses an AI button; key in env DEEPSEEK_API_KEY */
  ai: {
    enabled: true,
    model: 'deepseek-chat',
    monthlyUsd: 5,
    dailyUsd: 0, // 0 = auto (monthly ÷ 15)
    perUserDaily: 100, // AI presses per person per day
    economyAtPct: 80, // economy mode from this share of the monthly budget
    economy: false, // economy mode switched on by hand
    maskPatientData: true, // patient names, numbers, UHID and address never reach DeepSeek
    memory: true, // answer repeats from what was learned (free)
    suggestions: true, // "Common here" chips from accepted answers
    dictionary: true, // learned spelling / Banglish words
    retentionMonths: 12,
    bdtPerUsd: 120,
    /** US$ per 1M tokens — check DeepSeek's pricing page and update here if it changes */
    prices: { input: 0.28, cacheHit: 0.028, output: 0.42 },
    /** actions switched off, e.g. ['en_to_bn'] */
    off: [] as string[],
    /** optional daily caps per action, e.g. { summary: 30 } */
    actionCaps: {} as Record<string, number>,
    /** admin's own instruction per action (blank = built-in) */
    prompts: {} as Record<string, string>,
    // ---- writing style (Settings → AI → Writing style), added to every AI instruction
    style: 'professional' as 'professional' | 'warm' | 'concise' | 'detailed',
    length: 'standard' as 'short' | 'standard' | 'detailed',
    /** how patient messages open */
    greeting: 'respected' as 'respected' | 'dear' | 'salam',
    signature: 'Unico Hospitals · Home Care, Family Medicine Department',
    /** the hospital's own rules for every answer, e.g. "Never promise a time" */
    houseRules: '',
    /** messages FOR a patient / family: Bangla first (with English below), Bangla only, or English only */
    patientLang: 'bn_en' as 'bn_en' | 'bn' | 'en',
    /** visit tools (summary, handover, follow-up, team message) on DeepSeek's reasoning model — better, dearer */
    highQuality: false,
    /** web search (Brave free plan: 2,000 a month) — the app stops at these; 0 = no daily limit */
    webSearchMonthly: 1900,
    webSearchDaily: 80,
  },
  maps: {
    useGoogle: true, // when false, everything runs on free OpenStreetMap even if a key exists
    monthlyFree: 10000, // Google's free calls per month per API, Essentials tier (Pro APIs get half: lib/maps-usage.ts)
    reservePct: 10, // keep this share of the monthly allowance unused as a safety margin
    dailyCap: 'none' as 'none' | 'auto' | number, // 'none' = monthly limit only · 'auto' = free left ÷ days left (roll-over)
  },
  sla: {
    confirmRoutineMin: 15,
    confirmUrgentMin: 5,
    assignMin: 30,
    acceptTimeoutMin: 15,
    /** when staff don't accept in time: ASK = keep them on and ask the coordinator; REMOVE = take them off (old way) */
    onAcceptTimeout: 'ASK' as 'ASK' | 'REMOVE',
    lateAfterMin: 10,
    overtimePct: 25,
    reminderBeforeMin: [120, 30],
  },
  email: {
    fromName: process.env.EMAIL_FROM_NAME ?? 'Unico Hospitals · Home Care',
    replyTo: '',
    departmentCc: process.env.DEPARTMENT_EMAIL ? [process.env.DEPARTMENT_EMAIL] : ([] as string[]),
    sendPatientEmails: true,
    sendDepartmentReport: true,
    dailyDigest: true,
  },
  whatsapp: { defaultCountry: process.env.WA_DEFAULT_COUNTRY ?? '880', mode: 'deeplink' as 'deeplink' | 'cloud' | 'baileys', autoSend: true, approval: 'ALL' as 'ALL' | 'OFF' }, // ALL: every WhatsApp waits in the Outbox until an admin sends it
  /** extra email addresses that get a copy of the patient's message per event (Settings → Notification rules) */
  emailCopies: {} as Record<string, string[]>,
  /** WhatsApp alert to the heads of department when a new request comes in (Settings → Notification rules).
   *  category = ServiceType.category (Doctor · Nursing · Lab · Physio); several people per category. */
  hodAlerts: {
    enabled: true,
    groups: [] as HodGroup[], // empty = the four built-in category groups (lib/services/hod.ts)
    contacts: [] as HodContact[],
  },
  features: {
    autoAssign: false,
    gpsRequiredCheckIn: false, // no GPS fix → check-in blocked
    checkInGpsLocked: true, // GPS always attached at check-in; staff get no switch to turn it off
    liveTracking: true, // share location from Start journey to check-in (and back to the hospital)
    shareTrackingWithPatient: true, // the patient gets a live tracking link on WhatsApp
    otpConfirmation: true,
    transportModule: true,
    pettyCash: true,
  },
  /** Unico car paperwork (Settings → Fleet & drivers): Vehicle Requisition Form (Annex-3) + gate pass, sent on WhatsApp */
  transportDocs: {
    sendRequisition: true, // as soon as a Unico car is requested
    /** make a gate pass when a car is allotted and send it to security. OFF unless switched on in Settings → Fleet &
     *  drivers (a new key on purpose: the older `sendGatePass` was saved as on and is no longer read). The driver gets
     *  the trip details as text, never a gate pass. */
    gatePass: false,
    vehicleType: 'Car' as 'Car' | 'Micro' | 'Ambulance',
    /** Section B of the requisition: the car's number plate and the driver's name are left out unless switched on
     *  (the Unico car's plate is "Unknown" and the driver a shared "Driver On Call" account); the car's name and the
     *  driver's phone always print */
    showVehicleNo: false,
    showDriverName: false,
    approverId: '' as string, // dept. head whose signature is stamped (only if they allowed it on their account)
    emailCopy: '' as string, // e.g. ruhul.security@unicohospitals.com
    /** on-call security supervisors; from/to = shift (HH:MM, may cross midnight); empty = always on call */
    supervisors: [] as { id: string; name: string; phone: string; from: string; to: string; active: boolean }[],
    /** no car free → own transport: who pays the petty cash (gets the voucher on WhatsApp) and the usual amount */
    pettyCash: { name: 'Accounts / cash counter', phone: '', defaultAmount: 600 },
  },
  /** WhatsApp sending safety for the QR-paired hospital number (lib/wa/guard.ts) — keeps it looking like a careful
   *  person: rate limits with a warm-up, pauses and "typing…", number check, no duplicates, quiet hours, STOP opt-out,
   *  and an automatic pause when WhatsApp pushes back. Nothing makes an unofficial session ban-proof. */
  whatsappSafety: {
    perMinute: 6,
    perHour: 60,
    perDay: 300,
    perRecipientHour: 4,
    perRecipientDay: 12,
    delayMinSec: 2,
    delayMaxSec: 6,
    typing: true,
    checkNumbers: true,
    dedupeMin: 10,
    quietHours: true, // uses quietHours (22:00–07:00) for routine automatic messages
    warmUpDays: 7,
    optOut: true,
  },
  /** daily WhatsApp summary (lib/services/daily.ts): sent once a day at the first activity after `time` */
  dailyWhatsApp: {
    enabled: true,
    time: '20:00',
    toHods: false,
    toUpdateNumbers: true,
    extra: [] as { id: string; name: string; phone: string }[],
  },
  /** short WhatsApp update after each visit (lib/services/updates.ts) */
  visitUpdates: {
    enabled: true,
    toHods: true, // heads of the visit's service categories (hodAlerts list)
    extra: [] as { id: string; name: string; phone: string }[], // more WhatsApp numbers (managers…)
    toPatient: false, // a friendlier summary for the patient
  },
  quietHours: { from: '22:00', to: '07:00' },
  /** "Send a message" types (empty = the built-in ones: staff request to HOD, bill request) */
  quickMessages: { types: [] as QuickType[] },
  /** "Respected Sir" / "Madam" picked in the Outbox for numbers whose gender is known nowhere else (last 10 digits) */
  saluteBook: {} as Record<string, 'M' | 'F'>,
  /** group message (copied to the team's WhatsApp group): optional ready lines the sender can tick */
  groupMessage: {
    lines: [
      { id: 'bill', label: 'Prepare bill', text: '@Sanak Vai PGR UHP, Please prepare the bill copy.', active: true },
      { id: 'transport', label: 'Arrange transport', text: '@Security Supervisor UHP, Please arrange the transport.', active: true },
      { id: 'assign', label: 'Assign staff', text: '@Sanak Vai PGR UHP, Please assign a PGR assistant to accompany with this service.', active: true },
    ] as GroupLine[],
  },
  /** bKash by QR: the hospital's own printed Bangla QR picture (uploaded as is, never re-generated) and its merchant number */
  payments: { bkash: { enabled: false, merchantNumber: '01805955105', qrAttachmentId: '' as string } },
  /** Native Android app control (Settings → App control, GET /api/v1/app/config) */
  app: {
    /** newest released build: the app offers the update when its own build number is lower */
    latestBuild: 0,
    latestVersion: '',
    releaseNotes: '',
    /** attachment id of the signed APK the in-app updater downloads */
    apkAttachmentId: null as string | null,
    /** builds below this must update before they can be used */
    minBuild: 0,
    /** shown on every phone and blocks use while set */
    maintenance: '',
    /** replacement API address for installed apps (empty = keep the built-in one) */
    apiBase: '',
    /** modules switched off per role: { NURSE: ['store'] } (keys from lib/app-modules.ts) */
    hiddenModules: {} as Record<string, string[]>,
    /** quick actions per role, in order (empty = automatic: what each person uses most) */
    quickActions: {} as Record<string, string[]>,
  },
  /** visit report layouts per service (Settings → Report templates; lib/report-blocks.ts) */
  reportTemplates: [] as import('./report-blocks').ReportTemplate[],
  /** printable visit checklists per service (Settings → Visit checklists; lib/checklist-forms.ts) — only forms that differ
   *  from the built-ins, plus forms an admin added */
  checklistForms: [] as import('./checklist-forms').CkForm[],
  /** Settings → Sample tubes: edited / added tubes and test → tube rules over the built-ins (lib/tubes.ts) */
  testTubes: { tubes: [] as import('./tubes').Tube[], rules: [] as import('./tubes').TubeRule[] },
  /** E4 notification matrix: event → recipients → channels */
  notificationRules: {
    REQUEST_CREATED: { HC_ADMIN: ['inapp', 'push'] },
    CONFIRMED: { PATIENT: ['whatsapp', 'email'], FRONT_DESK: ['inapp'] },
    ASSIGNED: { STAFF: ['push', 'inapp', 'whatsapp'], PATIENT: ['whatsapp'], HC_ADMIN: ['inapp'] },
    ACCEPTED: { HC_ADMIN: ['inapp', 'push'] },
    DECLINED: { HC_ADMIN: ['inapp', 'push'] },
    REMINDER: { STAFF: ['push'], PATIENT: ['whatsapp'] },
    EN_ROUTE: { PATIENT: ['whatsapp'], HC_ADMIN: ['inapp'] },
    CHECK_IN: { PATIENT: ['whatsapp'], HC_ADMIN: ['inapp'] },
    ABNORMAL_VITALS: { HC_ADMIN: ['push', 'inapp'], DOCTOR: ['push'] },
    COMPLETED: { HC_ADMIN: ['inapp'], PATIENT: ['whatsapp', 'email'], DEPARTMENT: ['email'] },
    OVERDUE: { STAFF: ['push'], HC_ADMIN: ['push', 'inapp'] },
    RESCHEDULED: { STAFF: ['push'], PATIENT: ['whatsapp'] },
    CANCELLED: { STAFF: ['push'], PATIENT: ['whatsapp'] },
    DAILY_DIGEST: { HC_ADMIN: ['email'], VIEWER: ['email'] },
  } as Record<string, Record<string, string[]>>,
}
export type Settings = typeof DEFAULT_SETTINGS

function merge(base: any, over: any): any {
  if (Array.isArray(base) || typeof base !== 'object' || base == null) return over ?? base
  const out: any = { ...base }
  for (const k of Object.keys(over ?? {})) out[k] = merge(base[k], over[k])
  return out
}

const SETTINGS_TTL_MS = 30_000

/** Settings rows are read at most every 30 s per instance; saveSetting() clears that at once on this instance.
 *  Only the configuration keys are loaded (the collection also holds OTPs and other runtime rows). */
export const getSettings = cache(async function getSettings(): Promise<Settings> {
  // Connect first: pages like /my/login read settings before any other query, and with bufferCommands off a
  // cold instance would otherwise throw "before initial connection is complete".
  await db()
  const rows = await memo('settings:rows', SETTINGS_TTL_MS, () => Setting.find({ key: { $in: Object.keys(DEFAULT_SETTINGS) } }).select('key value').lean<any[]>())
  const over: any = {}
  for (const r of rows) over[r.key] = r.value
  return merge(DEFAULT_SETTINGS, structuredClone(over)) // a fresh object per request, never the shared cached rows
})

/** Map notification types used in code onto the event rows of the E4 matrix. */
const EVENT_ALIAS: Record<string, string> = { ESCALATION: 'DECLINED', TRANSPORT: 'TRANSPORT_ASSIGNED' }

/**
 * E4 notification matrix check: rules[event][recipient] = channels[].
 * Anything not configured is allowed, so new events never go silent by accident.
 * For in-app delivery, either 'inapp' or 'push' counts (the web app has no separate push).
 */
export function ruleAllows(rules: Settings['notificationRules'], event: string, recipient: string, channel: 'inapp' | 'push' | 'email' | 'whatsapp') {
  const row = rules?.[EVENT_ALIAS[event] ?? event]
  const list = row?.[recipient]
  if (!Array.isArray(list)) return true
  if (event === 'ASSIGNED' && recipient === 'STAFF') return true // locked on (plan §5.7)
  return channel === 'inapp' ? list.includes('inapp') || list.includes('push') : list.includes(channel)
}

export async function saveSetting(key: keyof Settings | string, value: unknown, userId?: string) {
  await db()
  await Setting.updateOne({ key }, { value, updatedBy: userId }, { upsert: true })
  forget('settings:')
}
