// Domain vocabulary shared by API, services and UI. Source: ui/design/uploads/UNICO_HOME_CARE_MODULE_PLAN.md

export const ROLES = [
  'SUPER_ADMIN',
  'HC_ADMIN',
  'FRONT_DESK',
  'DOCTOR',
  'NURSE',
  'ALLIED',
  'DRIVER',
  'TRANSPORT_SUPERVISOR',
  'PGR',
  'VIEWER',
] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super admin',
  HC_ADMIN: 'Home Care Coordinator',
  FRONT_DESK: 'Front desk',
  DOCTOR: 'Doctor',
  NURSE: 'Nurse',
  ALLIED: 'Allied health',
  DRIVER: 'Driver',
  TRANSPORT_SUPERVISOR: 'Car supervisor',
  PGR: 'PGR (Patient & Guest Relations)',
  VIEWER: 'Management (read-only)',
}

export const ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'HC_ADMIN']
export const DESK_ROLES: Role[] = ['SUPER_ADMIN', 'HC_ADMIN', 'FRONT_DESK']
export const FIELD_ROLES: Role[] = ['DOCTOR', 'NURSE', 'ALLIED']
export const WEB_DEFAULT_ROLES: Role[] = ['SUPER_ADMIN', 'HC_ADMIN', 'FRONT_DESK', 'VIEWER']

/** Roles a person may ask for on the Google sign-up page (/join) — the admin can change it when approving. Never SUPER_ADMIN. */
export const SIGNUP_ROLES = ['DOCTOR', 'NURSE', 'ALLIED', 'FRONT_DESK', 'HC_ADMIN', 'DRIVER', 'TRANSPORT_SUPERVISOR', 'PGR', 'VIEWER'] as const satisfies readonly Role[]

export function defaultPlatformAccess(role: Role): ('web' | 'app')[] {
  if (role === 'VIEWER') return ['web']
  return WEB_DEFAULT_ROLES.includes(role) ? ['web', 'app'] : ['app']
}

// ---- Permissions (plan §3.3, plus transport roles) ----
export const PERMISSIONS = {
  'users.manage': ['SUPER_ADMIN'],
  'users.read': ['SUPER_ADMIN', 'HC_ADMIN', 'TRANSPORT_SUPERVISOR'],
  'master.manage': ['SUPER_ADMIN'],
  'settings.manage': ['SUPER_ADMIN'],
  'templates.manage': ['SUPER_ADMIN', 'HC_ADMIN'],
  // announcements on everyone's home screen + push; grant it to others with a custom role (Settings → Roles)
  'announcements.manage': ['SUPER_ADMIN', 'HC_ADMIN'],
  // every staff member can ask for home care for someone (the coordinator verifies it)
  'requests.create': ['SUPER_ADMIN', 'HC_ADMIN', 'FRONT_DESK', 'DOCTOR', 'NURSE', 'ALLIED', 'DRIVER', 'TRANSPORT_SUPERVISOR', 'PGR', 'VIEWER'],
  'requests.readAll': ['SUPER_ADMIN', 'HC_ADMIN', 'FRONT_DESK', 'PGR', 'VIEWER'],
  'patients.edit': ['SUPER_ADMIN', 'HC_ADMIN', 'FRONT_DESK'],
  'requests.manage': ['SUPER_ADMIN', 'HC_ADMIN'], // verify / confirm / reschedule / cancel / close
  'requests.assign': ['SUPER_ADMIN', 'HC_ADMIN'],
  'requests.delete': ['SUPER_ADMIN', 'HC_ADMIN'],
  // enter a home-care visit that already happened outside the system (a past date) — saved Completed, nothing sent
  'requests.pastEntry': ['SUPER_ADMIN', 'HC_ADMIN'], // remove unwanted / duplicate requests (soft delete, audited)
  // force-assign (accept for staff), do visit steps for the team, complete directly, car + any driver
  'requests.override': ['SUPER_ADMIN'],
  'visit.execute': ['DOCTOR', 'NURSE', 'ALLIED'],
  'billing.invoice': ['SUPER_ADMIN', 'HC_ADMIN', 'FRONT_DESK', 'PGR'], // PGR: the bill copy
  'transport.manage': ['SUPER_ADMIN', 'HC_ADMIN', 'TRANSPORT_SUPERVISOR'],
  'transport.drive': ['DRIVER'],
  // car papers: resend the requisition / gate pass and upload a signed copy of either (e.g. given to one PGR person)
  'papers.update': ['SUPER_ADMIN', 'HC_ADMIN', 'TRANSPORT_SUPERVISOR', 'PGR'],
  'messages.send': ['SUPER_ADMIN', 'HC_ADMIN', 'FRONT_DESK', 'DOCTOR', 'NURSE', 'ALLIED'],
  // the hospital WhatsApp (inbox, outbox, sending from the hospital number): super admins, and whoever a super admin
  // gives it to on their staff page (user.grants)
  'messages.approve': ['SUPER_ADMIN'],
  'store.manage': ['SUPER_ADMIN', 'HC_ADMIN'], // the Family Medicine store: receive, count, consume by hand, match with H360 // WhatsApp Outbox: preview, edit and send what waits for approval
  'reports.view': ['SUPER_ADMIN', 'HC_ADMIN', 'VIEWER'],
  // Reviews page: follow up low ratings, resend the feedback link, show good reviews on the booking page
  'reviews.manage': ['SUPER_ADMIN', 'HC_ADMIN'],
  'audit.view': ['SUPER_ADMIN', 'HC_ADMIN'],
  'approvals.decide': ['SUPER_ADMIN', 'HC_ADMIN'],
  // AI writing help (DeepSeek) on text boxes — only when the person presses an AI button (Settings → AI)
  'ai.use': ['SUPER_ADMIN', 'HC_ADMIN'],
} as const satisfies Record<string, readonly Role[]>
export type Permission = keyof typeof PERMISSIONS

/**
 * Something that holds permissions: a role code, or a signed-in user. A user may hold several roles
 * (`roles` = primary role + "also acts as" roles, e.g. a nurse who is also a coordinator) and an optional
 * custom role whose permission list replaces the role matrix entirely.
 */
export type Actor = Role | string | undefined | null | { role: string; roles?: string[] | null; permissions?: string[] | null; grants?: string[] | null }

/** Every role the actor holds (primary first). */
export function rolesOf(who: Actor): string[] {
  if (!who) return []
  if (typeof who === 'string') return [who]
  return [who.role, ...(who.roles ?? []).filter((r) => r !== who.role)]
}
export const hasRole = (who: Actor, role: Role | string) => rolesOf(who).includes(role)
export const hasAnyRole = (who: Actor, roles: readonly (Role | string)[]) => rolesOf(who).some((r) => roles.includes(r))

/**
 * Permission check. Pass the signed-in user (preferred) so extra roles and a custom role (A2) are honoured;
 * passing a bare role code checks the fixed role matrix only.
 */
export function can(who: Actor, perm: Permission): boolean {
  if (!who) return false
  // given to this one person by a super admin
  if (typeof who === 'object' && Array.isArray(who.grants) && who.grants.includes(perm)) return true
  if (typeof who === 'object' && Array.isArray(who.permissions)) return who.permissions.includes(perm)
  const allowed = PERMISSIONS[perm] as readonly string[]
  return rolesOf(who).some((r) => allowed.includes(r))
}

/** Every permission the actor holds — handed to client components (sidebar) that can't call can() on the session. */
export const permissionsFor = (who: Actor) => (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(who, p))

/** Coordinator-level desk: sees everyone's notes, messages and attachments (admins, or a custom role that can manage requests). */
export const isCoordinator = (who: Actor) => can(who, 'requests.manage')
/** Messages page + message export: the desk and management, i.e. anyone who reads all requests and sends or reports. */
export const canViewMessages = (who: Actor) => can(who, 'requests.readAll') && (can(who, 'messages.send') || can(who, 'reports.view'))
/** Re-send a logged message: desk roles only (management is read-only). */
export const canResendMessages = (who: Actor) => can(who, 'requests.readAll') && can(who, 'messages.send')
/** Settings hub (general, integrations, notification rules). */
export const canOpenSettings = (who: Actor) => can(who, 'settings.manage') || can(who, 'templates.manage')

/** Default permission list of a fixed role (used to seed custom roles). */
export const permissionsOf = (role: Role | string) => (Object.keys(PERMISSIONS) as Permission[]).filter((p) => (PERMISSIONS[p] as readonly string[]).includes(role))

// ---- Lifecycle (plan §4) ----
export const STATUSES = [
  'NEW',
  'VERIFIED',
  'CONFIRMED',
  'ASSIGNED',
  'ACCEPTED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'COMPLETED',
  'CLOSED',
  'RESCHEDULED',
  'CANCELLED',
] as const
export type Status = (typeof STATUSES)[number]

export const STATUS_LABEL: Record<Status, string> = {
  NEW: 'New',
  VERIFIED: 'Verified',
  CONFIRMED: 'Confirmed',
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  EN_ROUTE: 'En route',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CLOSED: 'Closed',
  RESCHEDULED: 'Rescheduled',
  CANCELLED: 'Cancelled',
}

/** [background, text, dot] — exact values from the design system */
export const STATUS_COLORS: Record<Status, [string, string, string]> = {
  NEW: ['#F1F5F9', '#475569', '#64748B'],
  VERIFIED: ['#DBEAFE', '#1D4ED8', '#2563EB'],
  CONFIRMED: ['#E0E7FF', '#4338CA', '#4F46E5'],
  ASSIGNED: ['#EDE9FE', '#6D28D9', '#7C3AED'],
  ACCEPTED: ['#E8F5FB', '#0072A3', '#0090CA'],
  EN_ROUTE: ['#CFFAFE', '#0E7490', '#0891B2'],
  IN_PROGRESS: ['#FEF3C7', '#B45309', '#F59E0B'],
  COMPLETED: ['#DCFCE7', '#15803D', '#16A34A'],
  CLOSED: ['#D1FAE5', '#065F46', '#065F46'],
  RESCHEDULED: ['#FFEDD5', '#C2410C', '#F97316'],
  CANCELLED: ['#FEE2E2', '#B91C1C', '#DC2626'],
}

export const TRANSITIONS: Record<Status, Status[]> = {
  NEW: ['VERIFIED', 'CONFIRMED', 'CANCELLED'],
  VERIFIED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ASSIGNED', 'RESCHEDULED', 'CANCELLED'],
  ASSIGNED: ['ACCEPTED', 'CONFIRMED', 'ASSIGNED', 'RESCHEDULED', 'CANCELLED'],
  ACCEPTED: ['EN_ROUTE', 'IN_PROGRESS', 'ASSIGNED', 'RESCHEDULED', 'CANCELLED'],
  EN_ROUTE: ['IN_PROGRESS'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: ['CLOSED'],
  CLOSED: [],
  RESCHEDULED: ['CONFIRMED', 'CANCELLED'],
  CANCELLED: [],
}

/** Board columns (W03) */
export const BOARD_COLUMNS: { key: string; label: string; statuses: Status[] }[] = [
  { key: 'new', label: 'New', statuses: ['NEW', 'VERIFIED'] },
  { key: 'confirmed', label: 'Confirmed', statuses: ['CONFIRMED', 'RESCHEDULED'] },
  { key: 'assigned', label: 'Assigned', statuses: ['ASSIGNED', 'ACCEPTED'] },
  { key: 'progress', label: 'In progress', statuses: ['EN_ROUTE', 'IN_PROGRESS'] },
  { key: 'completed', label: 'Completed', statuses: ['COMPLETED'] },
  { key: 'closed', label: 'Closed', statuses: ['CLOSED'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['CANCELLED'] },
]

export const ACTIVE_STATUSES: Status[] = ['NEW', 'VERIFIED', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE', 'IN_PROGRESS', 'RESCHEDULED']

export const PRIORITIES = ['ROUTINE', 'URGENT', 'EMERGENCY'] as const
export type Priority = (typeof PRIORITIES)[number]

/** Minutes allowed for NEW → CONFIRMED by priority (plan §4.4) */
export const SLA_CONFIRM_MIN: Record<Priority, number> = { ROUTINE: 15, URGENT: 5, EMERGENCY: 2 }
export const SLA_ASSIGN_MIN = 30
export const SLA_ACCEPT_MIN = 15
export const LATE_AFTER_MIN = 10

export const DECLINE_REASONS = ['Unavailable', 'Too far', 'Skill mismatch', 'Sick', 'Other'] as const

export const SLOTS = ['09–11', '11–13', '15–17', '17–19'] as const

export const ZONES = ['Dhanmondi', 'Mohammadpur', 'Uttara', 'Mirpur', 'Gulshan', 'Banani', 'Motijheel', 'Savar', 'Bashundhara', 'Badda']

export const SKILLS = [
  'iv_cannulation',
  'wound_care',
  'catheter_care',
  'ecg',
  'sample_collection',
  'physio_neuro',
  'paediatric',
  'injection',
  'vaccination',
  'palliative',
  'consultation',
]

export const SHIFTS = ['MORNING', 'EVENING', 'NIGHT', 'FLEX'] as const
export const AVAILABILITY = ['ON_DUTY', 'OFF_DUTY', 'ON_LEAVE'] as const
export const AVAILABILITY_LABEL = { ON_DUTY: 'On duty', OFF_DUTY: 'Off duty', ON_LEAVE: 'On leave' } as const

export const PAYMENT_METHODS = ['CASH', 'BKASH', 'NAGAD', 'CARD'] as const
export const PAYMENT_METHOD_LABEL = { CASH: 'Cash', BKASH: 'bKash', NAGAD: 'Nagad', CARD: 'Card' } as const

/** "Service provided by" in the original Google Form */
export const TRANSPORT_MODES = ['UNICO_CAR', 'UBER', 'PATHAO', 'CNG', 'RICKSHAW', 'OTHER'] as const

// ---------------------------------------------------------------- patient profile (lists as in H360 registration)
/** H360 patient types (Registration → Patient Type). Stored as H360 writes them; shown with patientCategoryLabel(). */
export const PATIENT_CATEGORIES = ['GENERAL', 'CORPORATE', 'STUDENT', 'Unico Hospital-Staff', 'STAFFDEPENDENT', 'STAFFDEPENDENTCHILD', 'New Born Baby', 'Unico Director & Share Holder Family'] as const
const CATEGORY_LABEL: Record<string, string> = { GENERAL: 'General', CORPORATE: 'Corporate', STUDENT: 'Student', STAFFDEPENDENT: 'Staff dependent', STAFFDEPENDENTCHILD: 'Staff dependent child' }
export const patientCategoryLabel = (c?: string | null) => (c ? CATEGORY_LABEL[c.toUpperCase()] ?? c : '')
export const RELATIONS = ['Father', 'Mother', 'Husband', 'Wife', 'Son', 'Daughter', 'Brother', 'Sister', 'Father In Law', 'Friend', 'Colleague', 'Others'] as const
export const RELIGIONS = ['Islam', 'Hindu', 'Christian', 'Buddha', 'Others'] as const
export const MARITAL_STATUSES = ['Single', 'Married', 'Separated', 'Widow'] as const
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const
/** Senior citizen: 60 years or older (from the date of birth when known). Not an H360 type — shown as an extra tag. */
export function isSeniorCitizen(p: { ageYears?: number | null; dob?: string | Date | null }) {
  if (p.dob) {
    const b = new Date(p.dob)
    if (!Number.isNaN(b.getTime())) return Date.now() - b.getTime() >= 60 * 365.25 * 86400_000
  }
  return (p.ageYears ?? 0) >= 60
}

/** What an alert group (Settings → Notification rules) can be WhatsApped about. Car events are for a Unico car. */
export const ALERT_EVENTS = ['NEW_REQUEST', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'DECLINED', 'NO_RESPONSE', 'EN_ROUTE', 'CHECKED_IN', 'CHECKED_OUT', 'COMPLETED', 'BACK_AT_HOSPITAL', 'RESCHEDULED', 'CANCELLED', 'CAR_REQUESTED', 'CAR_ALLOTTED', 'CAR_DOCS', 'CAR_OWN', 'CAR_CHANGED', 'CAR_CANCELLED', 'CAR_OUT', 'CAR_BACK', 'CLAIM'] as const
export type AlertEvent = (typeof ALERT_EVENTS)[number]
export const ALERT_EVENT_LABEL: Record<AlertEvent, string> = {
  NEW_REQUEST: 'New request',
  CONFIRMED: 'Confirmed',
  ASSIGNED: 'Staff assigned',
  ACCEPTED: 'Staff accepted',
  DECLINED: 'Staff declined',
  NO_RESPONSE: 'No reply from staff',
  EN_ROUTE: 'On the way',
  CHECKED_IN: 'Checked in',
  CHECKED_OUT: 'Checked out',
  COMPLETED: 'Completed',
  BACK_AT_HOSPITAL: 'Team back at hospital',
  RESCHEDULED: 'Rescheduled',
  CANCELLED: 'Cancelled',
  CAR_REQUESTED: 'Car requested',
  CAR_ALLOTTED: 'Car & driver allotted',
  CAR_DOCS: 'Requisition & gate pass (PDF)',
  CAR_OWN: 'No car · own transport + petty cash',
  CAR_CHANGED: 'Trip time changed',
  CAR_CANCELLED: 'Trip cancelled',
  CAR_OUT: 'Car left hospital',
  CAR_BACK: 'Car back at hospital',
  CLAIM: 'Expense claims (PDF)',
}
/** every step of a visit, for the built-in "Live updates" group (lib/services/hod.ts visitAlert) */
export const VISIT_EVENTS = ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'DECLINED', 'NO_RESPONSE', 'EN_ROUTE', 'CHECKED_IN', 'CHECKED_OUT', 'COMPLETED', 'BACK_AT_HOSPITAL', 'RESCHEDULED', 'CANCELLED'] as const satisfies readonly AlertEvent[]
export type VisitEvent = (typeof VISIT_EVENTS)[number]
/** the transport + security events (everything except new requests) */
export const CAR_EVENTS: AlertEvent[] = ['CAR_REQUESTED', 'CAR_ALLOTTED', 'CAR_DOCS', 'CAR_OWN', 'CAR_CHANGED', 'CAR_CANCELLED', 'CAR_OUT', 'CAR_BACK', 'CLAIM']
export const TRANSPORT_MODE_LABEL = {
  UNICO_CAR: 'Unico @ Home car',
  CNG: 'CNG',
  RICKSHAW: 'Rickshaw',
  UBER: 'Uber',
  PATHAO: 'Pathao',
  OTHER: 'Other',
} as const

export const PETTY_CASH_PURPOSES = ['Consumables', 'Rickshaw / Uber', 'Patient item', 'Other'] as const

export const REQUEST_SOURCES = ['PHONE', 'WALK_IN', 'WHATSAPP', 'WEBSITE', 'APP'] as const

/** "Test / Procedure Details" options from the Google Form */
export const TESTS_PROCEDURES = [
  'CBC',
  'CBC With ESR',
  'Blood Grouping & Rh Factor',
  'Alkaline Phosphatase (ALP)',
  'Fasting Lipid Profile',
  'HBsAg Screening (ICT)',
  'HbA1C',
  'Liver Function Test (LFT)',
  'Phosphate (PO4)',
  'Serum Bilirubin (Total, Direct & Indirect)',
  'Serum Calcium',
  'Serum Creatinine',
  'Serum Uric Acid',
  'Serum Electrolytes',
  'Thyroid Stimulating Hormone (TSH)',
  'Triiodothyronine (T3)',
  'Thyroxine (T4)',
  'Urine Routine Examination',
  'Vitamin D (25-OH)',
  'Dressing',
  'ECG',
  'I/V Injection Pushing',
  'I/M Injection Pushing',
  'S/C Injection Pushing',
  'X-Chest PA View',
  'Ultrasonography of Whole Abdomen',
  'Nebulisation',
] as const

export const VITALS = [
  { key: 'bpSys', label: 'BP systolic', unit: 'mmHg', min: 90, max: 140 },
  { key: 'bpDia', label: 'BP diastolic', unit: 'mmHg', min: 60, max: 90 },
  { key: 'pulse', label: 'Pulse', unit: 'bpm', min: 60, max: 100 },
  { key: 'tempC', label: 'Temperature', unit: '°C', min: 36.1, max: 37.5 },
  { key: 'spo2', label: 'SpO₂', unit: '%', min: 95, max: 100 },
  { key: 'rbs', label: 'RBS', unit: 'mmol/L', min: 3.9, max: 7.8 },
  { key: 'weightKg', label: 'Weight', unit: 'kg', min: 0, max: 300 },
  { key: 'painScore', label: 'Pain score', unit: '/10', min: 0, max: 3 },
] as const

export const NOTE_TYPES = ['GENERAL', 'PATIENT', 'HANDOVER', 'CLINICAL'] as const
export const NOTE_VISIBILITY = ['TEAM', 'COORDINATOR', 'PRIVATE'] as const

export const APPROVAL_TYPES = ['NEW_USER', 'ROLE_CHANGE', 'RESCHEDULE', 'CANCEL', 'HANDOVER', 'PETTY_CASH', 'SERVICE_PROPOSAL'] as const

export const VEHICLE_STATUSES = ['FREE', 'ON_TRIP', 'IN_SERVICE'] as const

export const TZ = 'Asia/Dhaka'
