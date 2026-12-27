'use client'
import { AiInput, AiTextarea } from '@/components/client/AiAssist'
import { RepeatPicker, REPEAT_DEFAULT, repeatToInput, type Repeat } from '@/components/schedule/RepeatPicker'
import Link from 'next/link'
import { H360TestPicker } from '@/components/client/H360TestPicker'
import { testsTotal, type TestItem } from '@/lib/schemas'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CalendarCheck, Check, ChevronLeft, ChevronRight, History, Loader2, MapPin, Plus, Repeat2, Search, X } from 'lucide-react'
import { btnClass, StatusChip } from '@/components/ui'
import { api, Segmented, Toggle, useToast } from '@/components/client'
import { AddressBlock, ADDRESS_LABELS_EN, composeFull, roadOf } from '@/components/client/AddressBlock'
import { ACTIVE_STATUSES, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, REQUEST_SOURCES, type Status } from '@/lib/constants'
import { ageGender, cx, dayNum, initialsOf, phone as fmtPhone, taka, time as fmtTime } from '@/lib/format'
import { firstOpen, SlotPicker, slotLabel, type SlotBooking } from './SlotPicker'
import { openConfirmLink, reserveTab } from '@/components/request-detail/PatientWhatsApp'
import { NotifyPicker, type NotifyParams } from '@/components/client/NotifyPicker'
import { TeamPicker, type Candidate } from '@/components/assign/TeamPicker'
import { H360PatientSearch, type H360Hit } from '@/components/client/H360PatientSearch'
import { ampm, PickupQuickPicks } from '@/components/client/PickupQuickPicks'
import { DoctorPicker } from './DoctorPicker'

export type FormPatient = {
  _id: string
  name: string
  phone: string
  altPhone?: string
  /** WhatsApp number when it differs from the phone */
  whatsapp?: string
  ageYears?: number
  gender?: string
  uhid?: string
  email?: string
  address?: { area?: string; full?: string; house?: string; flat?: string; landmark?: string; lat?: number | null; lng?: number | null }
  allergies?: string[]
  latest?: { requestId: string; requestNo: string; status: string; scheduledAt?: string; count: number } | null
}
type Service = { code: string; name: string; category: string; fee: number; duration: number }
export type RepeatFrom = {
  requestNo: string
  when: string | null
  serviceCodes: string[]
  otherService: string
  tests: string[]
  testItems: TestItem[]
  transport: boolean
  duration: number | null
  complaint: string
  priority: string
  refDoctor: string
  instructions: string
}

const SOURCE_LABEL: Record<string, string> = { PHONE: 'Phone call', WALK_IN: 'Walk-in', WHATSAPP: 'WhatsApp', WEBSITE: 'Website', APP: 'App' }
const DRAFT_KEY = 'hc:new-request-draft'

type Primary = 'phone' | 'alt'
/** whatsapp: only when the patient's WhatsApp is a different number ('' = same as the primary phone) */
type PhoneSet = { phone: string; altPhone: string; primary?: Primary; whatsapp?: string }
/** The two numbers as stored: the one marked primary becomes the patient's phone, the other the alternate. */
const phonePair = (p: PhoneSet) => {
  const a = p.phone.trim()
  const b = p.altPhone.trim()
  return p.primary === 'alt' && b ? { phone: b, altPhone: a } : { phone: a, altPhone: b }
}
const digitsOk = (p: string) => p.replace(/\D/g, '').length >= 6

const blank = (today: string) => ({
  mode: 'existing' as 'existing' | 'new',
  patient: null as FormPatient | null,
  np: { name: '', phone: '', altPhone: '', whatsapp: '', primary: 'phone' as Primary, ageYears: '', gender: '' as '' | 'M' | 'F' | 'O', uhid: '', email: '' },
  /** an existing patient's two numbers, editable here (saved to the patient on submit) */
  xp: { phone: '', altPhone: '', whatsapp: '', primary: 'phone' as Primary },
  addr: { area: '', full: '', house: '', flat: '', landmark: '', lat: null as number | null, lng: null as number | null },
  requester: { type: 'SELF' as 'SELF' | 'RELATIVE', name: '', relation: '', phone: '' },
  serviceCodes: [] as string[],
  otherService: '',
  tests: [] as string[],
  testItems: [] as TestItem[], // from H360's catalog (code + price)
  priority: 'ROUTINE' as 'ROUTINE' | 'URGENT' | 'EMERGENCY',
  date: today,
  timeMode: 'slot' as 'slot' | 'time',
  slot: '',
  time: '',
  duration: '',
  transport: true, // most visits go by the Unico car
  pickup: '', // car pick-up at the hospital (HH:mm) — needed for Save & assign
  ret: '', // back at the hospital (optional)
  complaint: '',
  notes: '',
  refDoctor: '',
  allergies: '',
  fee: '',
  payment: '' as '' | (typeof PAYMENT_METHODS)[number],
  source: 'PHONE' as (typeof REQUEST_SOURCES)[number],
  remarks: '',
  // one visit, or repeating on a schedule (lib/services/schedules.ts makes the next visits)
  repeating: false,
  repeat: REPEAT_DEFAULT as Repeat,
  // a visit that already happened outside the system (admins): saved Completed with these times, nothing sent
  past: false,
  arrived: '', // HH:mm the team arrived
  left: '', // HH:mm the team left
  carUsed: false,
  driverId: '',
  vehicleId: '',
  bill: '', // bill amount (৳), optional — or filled later on the request page
  reason: '',
})
type F = ReturnType<typeof blank>
/** a driver / vehicle for a past visit's car */
export type PastPick = { id: string; name: string }
const PAST_REASONS = ['Phone booking, not entered at the time', 'App / internet was down', 'Emergency visit, entered later', 'Entered late by staff']
/** minutes between two HH:mm (a visit past midnight counts on to the next day) */
const spanMin = (a: string, b: string) => {
  if (!/^\d{2}:\d{2}$/.test(a) || !/^\d{2}:\d{2}$/.test(b)) return null
  const m = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3))
  const d = m(b) - m(a)
  return d > 0 ? d : d + 1440
}

const STEPS = [
  { n: 1, title: 'Patient & address', sub: 'Search or create' },
  { n: 2, title: 'Service & schedule', sub: 'Type, priority, slot' },
  { n: 3, title: 'Clinical & source', sub: 'Complaint, notes, remarks' },
  { n: 4, title: 'Assign staff', sub: 'Optional · care team, WhatsApp' },
] as const
type Step = 1 | 2 | 3 | 4
type Kind = 'save' | 'confirm' | 'assign' | 'past'
/** a visit that already happened: the same steps, the last one is who did it */
const PAST_STEPS = [
  { n: 1, title: 'Patient & address', sub: 'Search or create' },
  { n: 2, title: 'Service & visit time', sub: 'Day, arrived, left, car' },
  { n: 3, title: 'Clinical & source', sub: 'Complaint, notes, remarks' },
  { n: 4, title: 'Who did the visit', sub: 'Team, bill, reason' },
] as const
/** the time now in Dhaka as HH:mm */
const nowHm = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false })

/** W05 — new request form. Creates the request (NEW); "Save & confirm" / "Save & assign" confirm it and put the
 *  care team on it in the same call (step 4, optional), so the record shows who was assigned from the start. */
export function RequestForm({
  nextNo,
  today,
  slots,
  booking,
  zones,
  services,
  initialPatient,
  initialQuery,
  canConfirm,
  canAssign,
  waPaired,
  repeat,
  canPast = false,
  startPast = false,
  drivers = [],
  vehicles = [],
  hospital = null,
}: {
  nextNo: string
  today: string
  slots: string[]
  booking: SlotBooking
  zones: string[]
  services: Service[]
  initialPatient: FormPatient | null
  /** opened from Patients → H360 result: the search box starts with this */
  initialQuery?: string
  canConfirm: boolean
  canAssign: boolean
  /** hospital WhatsApp paired: the confirmation goes out automatically */
  waPaired: boolean
  /** "Book again": the earlier request this one copies (services, tests, car, duration, notes — the date is new) */
  repeat?: RepeatFrom | null
  /** may enter a visit that already happened (requests.pastEntry) */
  canPast?: boolean
  /** opened as "Add a past visit" (?past=1) */
  startPast?: boolean
  drivers?: PastPick[]
  vehicles?: PastPick[]
  /** the hospital's pin — "≈ km from the hospital" under the address */
  hospital?: { lat: number | null; lng: number | null } | null
}) {
  const router = useRouter()
  const toast = useToast()
  // default day: the first one with an open slot, like the public form
  const startDate = booking.enabled ? firstOpen(booking.days, today) : today
  const [f, setF] = useState<F>(() => {
    const base0 = initialPatient ? pickPatient(blank(startDate), initialPatient) : blank(startDate)
    const base = canPast && startPast ? { ...base0, past: true, date: today, transport: false } : base0
    if (!repeat) return base
    return {
      ...base,
      serviceCodes: repeat.serviceCodes,
      otherService: repeat.otherService,
      tests: repeat.tests,
      testItems: repeat.testItems,
      transport: repeat.transport,
      duration: repeat.duration ? String(repeat.duration) : '',
      complaint: repeat.complaint,
      priority: (repeat.priority as F['priority']) || 'ROUTINE',
      refDoctor: repeat.refDoctor,
      remarks: `Again after ${repeat.requestNo}`,
    }
  })
  const [step, setStep] = useState<Step>(1)
  const [errors, setErrors] = useState<Record<string, string>>({})
  // the visit's start (HH:mm) — for the car's "45 min before" picks and the pick-up check
  const visitHm = f.timeMode === 'time' ? f.time : f.slot && /^\d{2}:\d{2}/.test(f.slot) ? f.slot.slice(0, 5) : ''
  const [busy, setBusy] = useState<null | Kind>(null)
  const [dup, setDup] = useState<{ message: string; requestNo?: string; kind: Kind } | null>(null)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  // step 4: the care team ([0] primary) and what the visit is confirmed with
  const [team, setTeam] = useState<string[]>([])
  const [outside, setOutside] = useState<string[]>([]) // outside staff from the HIS (no app): accepted for them on save
  const [teamSize, setTeamSize] = useState(1)
  const [instructions, setInstructions] = useState(repeat?.instructions ?? '')
  const [notify, setNotify] = useState<string[] | null>(null) // "Notify on WhatsApp" (null = Settings defaults)
  const restored = useRef(false)
  const past = canPast && f.past
  const steps = (past ? PAST_STEPS : STEPS).filter((s) => s.n < 4 || canAssign || past)
  const lastStep = steps[steps.length - 1].n as Step

  const set = <K extends keyof F>(k: K, v: F[K]) => setF((x) => ({ ...x, [k]: v }))
  const setIn = <K extends 'np' | 'addr' | 'requester' | 'xp'>(k: K, patch: Partial<F[K]>) => setF((x) => ({ ...x, [k]: { ...x[k], ...patch } }))

  // ---------------------------------------------------------------- draft autosave (per browser)
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    if (initialPatient || repeat) return
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      if (!raw) return
      const d = JSON.parse(raw)
      if (d?.f && Date.now() - new Date(d.at).getTime() < 24 * 3600_000) {
        const date = d.f.date && (d.f.date >= today || (canPast && d.f.past)) ? d.f.date : d.f.repeating ? today : startDate
        // an old fixed-list slot ("09–11") is not on the live grid: drop it so the coordinator picks again
        const slot = booking.enabled && d.f.slot && !/^\d{2}:\d{2}/.test(d.f.slot) ? '' : (d.f.slot ?? '')
        const xp = d.f.patient && !d.f.xp?.phone && !d.f.xp?.altPhone ? { phone: d.f.patient.phone ?? '', altPhone: d.f.patient.altPhone ?? '', whatsapp: d.f.patient.whatsapp ?? '', primary: 'phone' as const } : d.f.xp
        setF({ ...blank(startDate), ...d.f, ...(xp && { xp }), date, slot, past: canPast && !!d.f.past })
        setSavedAt(new Date(d.at))
        toast('Restored your unsaved draft', 'info')
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!restored.current) return
    const empty = !f.patient && !f.np.name && !f.np.phone && !f.serviceCodes.length && !f.complaint
    const t = setTimeout(() => {
      try {
        if (empty) return localStorage.removeItem(DRAFT_KEY)
        const at = new Date()
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ at, f }))
        setSavedAt(at)
      } catch {}
    }, 800)
    return () => clearTimeout(t)
  }, [f])
  // each step starts at the top of the scrolling content area
  useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0 })
  }, [step])
  const clearForm = () => {
    if (window.confirm('Clear the whole form and start a new request?')) discardDraft()
  }
  const discardDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY)
    } catch {}
    setF(blank(startDate))
    setSavedAt(null)
    setStep(1)
    setErrors({})
    setTeam([])
    setInstructions('')
  }

  // ---------------------------------------------------------------- derived
  const chosen = services.filter((s) => f.serviceCodes.includes(s.code))
  const autoFee = chosen.reduce((a, s) => a + s.fee, 0) + testsTotal(f.testItems) // services + H360 test prices
  const autoDuration = chosen.length ? Math.max(30, ...chosen.map((s) => s.duration)) : 45
  // the patient's confirmation goes to their WhatsApp number when it differs from the phone
  const wa = { paired: waPaired, phone: f.mode === 'existing' ? f.xp?.whatsapp?.trim() || (f.xp?.phone || f.xp?.altPhone ? phonePair(f.xp).phone : f.patient?.whatsapp || f.patient?.phone || '') : f.np.whatsapp?.trim() || phonePair(f.np).phone, optOut: false }
  const notifyParams: NotifyParams = {
    events: step === 4 && team.length ? ['NEW_REQUEST', 'ASSIGNED'] : canConfirm ? ['NEW_REQUEST', 'CONFIRMED'] : ['NEW_REQUEST'],
    serviceCodes: f.serviceCodes,
    patient: { name: f.mode === 'existing' ? f.patient?.name : f.np.name.trim(), phone: wa.phone },
    transportNeeded: f.transport,
    staffIds: step === 4 ? team : undefined,
  }

  function validate(upTo: 1 | 2 | 3, needDate = false) {
    const e: Record<string, string> = {}
    if (upTo >= 1) {
      if (f.mode === 'existing' && !f.patient) e.patient = 'Search and select a patient, or add a new patient'
      if (f.mode === 'existing' && f.patient && f.xp) {
        const pp = phonePair(f.xp)
        if (!digitsOk(pp.phone)) e.phone = 'Enter a valid phone number'
        if (pp.altPhone && !digitsOk(pp.altPhone)) e.altPhone = 'Enter a valid phone number'
      }
      if (f.mode === 'new') {
        if (f.np.name.trim().length < 2) e.name = 'Enter the patient’s name'
        const pp = phonePair(f.np)
        if (!digitsOk(pp.phone)) e.phone = 'Enter a valid phone number'
        if (pp.altPhone && !digitsOk(pp.altPhone)) e.altPhone = 'Enter a valid phone number'
        if (f.np.email && !/^\S+@\S+\.\S+$/.test(f.np.email)) e.email = 'Invalid email'
        if (f.np.ageYears && (Number(f.np.ageYears) < 0 || Number(f.np.ageYears) > 120)) e.ageYears = '0–120'
      }
      if (f.addr.full.trim().length < 3) e.full = 'Enter the address for this visit'
    }
    if (upTo >= 2) {
      if (!f.serviceCodes.length && !f.otherService.trim()) e.services = 'Pick at least one service'
      if (needDate && !f.date) e.date = 'Pick the date of service to confirm'
      if (f.timeMode === 'time' && f.time && !/^\d{2}:\d{2}$/.test(f.time)) e.time = 'Use HH:mm'
      if (f.repeating && !past) {
        const plan = repeatToInput(f.repeat, { start: f.date, time: visitHm || undefined })
        if (typeof plan === 'string') e.repeat = plan
      }
      if (past) {
        if (!f.date || f.date > today) e.date = 'Pick the day of the visit (today or earlier)'
        else if (!/^\d{2}:\d{2}$/.test(f.arrived)) e.arrived = 'When did the team arrive?'
        else if (!/^\d{2}:\d{2}$/.test(f.left)) e.left = 'When did the team leave?'
        else if (f.date === today && f.arrived > nowHm()) e.arrived = 'That time has not come yet today'
      }
    }
    setErrors(e)
    const first = Object.keys(e)[0]
    if (first) {
      const s = ['patient', 'name', 'phone', 'altPhone', 'email', 'ageYears', 'full'].includes(first) ? 1 : ['services', 'date', 'time', 'repeat', 'arrived', 'left'].includes(first) ? 2 : 3
      setStep(s as Step)
      toast(e[first], 'err')
      return false
    }
    return true
  }

  function goTo(n: Step) {
    if (n <= step || validate(Math.min(3, n - 1) as 1 | 2 | 3, n === 4)) setStep(n)
  }

  async function submit(kind: Kind, ignoreDuplicate = false) {
    if (!validate(3, kind !== 'save')) return
    if (kind === 'past') {
      if (!team.length) {
        setStep(4)
        return toast('Pick who did the visit', 'err')
      }
      if (f.reason.trim().length < 3) {
        setStep(4)
        setErrors((e) => ({ ...e, reason: 'Required' }))
        return toast('Say why the visit is entered late', 'err')
      }
    }
    if (kind === 'assign' && !team.length) {
      setStep(4)
      return toast('Pick the care team, or use Save & confirm', 'err')
    }
    // Unico car + Save & assign: the vehicle requisition goes with the assignment and needs the pick-up time
    if (f.transport && kind !== 'save' && kind !== 'past') {
      if (kind === 'assign' && !f.pickup) {
        setStep(2)
        setErrors((e) => ({ ...e, pickupTime: 'Required' }))
        return toast("Set the car's pick-up time — the vehicle requisition goes with the assignment", 'err')
      }
      if (f.pickup && visitHm && f.pickup >= visitHm) {
        setStep(2)
        return toast('Pick-up must be before the visit time', 'err')
      }
      if (f.pickup && f.ret && f.ret <= f.pickup) {
        setStep(2)
        return toast('Back at hospital must be after pick-up', 'err')
      }
    }
    // not paired: the patient's confirmation opens in WhatsApp on this computer (tab opened in the click, filled after saving)
    const tab = kind === 'confirm' ? reserveTab(wa, !!notify?.includes('patient')) : null
    setBusy(kind)
    setDup(null)
    try {
      // Existing patient with changed numbers (added alternate / swapped primary): update the patient first
      if (f.mode === 'existing' && f.patient && f.xp && (f.xp.phone || f.xp.altPhone)) {
        const pp = phonePair(f.xp)
        const waNew = (f.xp.whatsapp ?? '').trim()
        if (pp.phone !== (f.patient.phone ?? '') || pp.altPhone !== (f.patient.altPhone ?? '') || waNew !== (f.patient.whatsapp && f.patient.whatsapp !== f.patient.phone ? f.patient.whatsapp : '')) await api(`/patients/${f.patient._id}`, { method: 'PATCH', body: { phone: pp.phone, altPhone: pp.altPhone, whatsapp: waNew } })
      }
      // Existing patient with a changed address: update the patient record first (keeps address history)
      if (f.mode === 'existing' && f.patient) {
        const a = f.patient.address ?? {}
        const full = composeFull({ road: f.addr.full, house: f.addr.house, flat: f.addr.flat })
        if ((a.full ?? '') !== full || (a.area ?? '') !== f.addr.area || (a.landmark ?? '') !== f.addr.landmark.trim() || (a.lat ?? null) !== (f.addr.lat ?? null) || (a.lng ?? null) !== (f.addr.lng ?? null))
          await api(`/patients/${f.patient._id}`, { method: 'PATCH', body: { address: { area: f.addr.area || undefined, full, house: f.addr.house.trim() || undefined, flat: f.addr.flat.trim() || undefined, landmark: f.addr.landmark.trim() || undefined, lat: f.addr.lat ?? null, lng: f.addr.lng ?? null } } })
      }
      const slot = f.timeMode === 'slot' && f.slot ? f.slot : undefined
      const time = f.timeMode === 'time' && f.time ? f.time : undefined
      const body = {
        ...(f.mode === 'existing' && f.patient
          ? { patientId: f.patient._id }
          : {
              patient: {
                name: f.np.name.trim(),
                phone: phonePair(f.np).phone,
                altPhone: phonePair(f.np).altPhone || undefined,
                whatsapp: f.np.whatsapp?.trim() || undefined,
                ageYears: f.np.ageYears === '' ? undefined : Number(f.np.ageYears),
                gender: f.np.gender || undefined,
                uhid: f.np.uhid.trim() || undefined,
                email: f.np.email.trim() || undefined,
                address: { area: f.addr.area || undefined, full: composeFull({ road: f.addr.full, house: f.addr.house, flat: f.addr.flat }), house: f.addr.house.trim() || undefined, flat: f.addr.flat.trim() || undefined, landmark: f.addr.landmark.trim() || undefined, lat: f.addr.lat ?? undefined, lng: f.addr.lng ?? undefined },
              },
            }),
        requester: f.requester.type === 'RELATIVE' ? { type: 'RELATIVE', name: f.requester.name.trim() || undefined, relation: f.requester.relation.trim() || undefined, phone: f.requester.phone.trim() || undefined } : { type: 'SELF' },
        serviceCodes: f.serviceCodes,
        otherService: f.otherService.trim() || undefined,
        tests: f.tests,
        testItems: f.testItems.length ? f.testItems : undefined,
        priority: f.priority,
        preferredDate: f.date || undefined,
        preferredSlot: slot,
        preferredTime: time,
        expectedDurationMin: kind === 'past' ? (spanMin(f.arrived, f.left) ?? undefined) : f.duration ? Number(f.duration) : undefined,
        complaint: f.complaint.trim() || undefined,
        clinicalNotes: f.notes.trim() || undefined,
        referringDoctor: f.refDoctor.trim() || undefined,
        allergies: f.allergies.trim() ? f.allergies.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
        transportNeeded: f.transport,
        pickupTime: f.transport && kind !== 'save' && kind !== 'past' && f.pickup ? f.pickup : undefined,
        returnTime: f.transport && kind !== 'save' && kind !== 'past' && f.pickup && f.ret ? f.ret : undefined,
        source: f.source,
        remarks: f.remarks.trim() || undefined,
        ignoreDuplicate: ignoreDuplicate || undefined,
        // one call: created, confirmed and (Save & assign) the care team put on it — each step audited
        then: kind === 'confirm' || kind === 'assign' ? kind : undefined,
        assign: kind === 'assign' ? { primaryStaffId: team[0], secondaryStaffIds: team.slice(1), instructions: instructions.trim() || undefined, acceptNow: outside.includes(team[0]) || undefined } : undefined,
        estimatedFee: kind === 'assign' && f.fee !== '' ? Number(f.fee) : undefined,
        paymentMethod: kind === 'assign' ? f.payment || undefined : undefined,
        notify: kind === 'past' ? undefined : (notify ?? undefined),
        // a visit that already happened: saved Completed with these times and this team — nothing is sent
        past:
          kind === 'past'
            ? {
                date: f.date,
                arrived: f.arrived,
                left: f.left,
                team: { primaryStaffId: team[0], secondaryStaffIds: team.slice(1) },
                car: f.carUsed ? { used: true, driverId: f.driverId || undefined, vehicleId: f.vehicleId || undefined, pickup: f.pickup || undefined, back: f.ret || undefined } : undefined,
                billAmount: f.bill !== '' ? Number(f.bill) : undefined,
                paymentMethod: f.payment || undefined,
                reason: f.reason.trim(),
              }
            : undefined,
      }
      const plan = f.repeating && kind !== 'past' ? repeatToInput(f.repeat, { start: f.date, time: visitHm || undefined }) : null
      if (typeof plan === 'string') {
        tab?.close()
        setStep(2)
        toast(plan, 'err')
        return
      }
      // repeating: this request is visit #1 and the schedule (next visits, confirmed, same team once assigned) is made
      // in the same call — the request is never saved without it
      const r = await api<{ id: string; requestNo: string; schedule?: { id: string; made: number } | null; scheduleError?: string | null }>('/requests', {
        body: { ...body, ...(plan ? { repeat: { ...plan, time: f.timeMode === 'time' && f.time ? f.time : undefined } } : {}) },
      })
      try {
        localStorage.removeItem(DRAFT_KEY)
      } catch {}
      if (kind === 'confirm') await openConfirmLink(tab, r.id)
      if (plan) {
        if (r.schedule) toast(`${r.requestNo} created · schedule made with ${r.schedule.made} more visit${r.schedule.made === 1 ? '' : 's'}${plan.end.kind === 'ONGOING' || (plan.end.count ?? 99) > r.schedule.made + 1 ? ' so far, the rest follow by themselves' : ''}`, 'ok')
        else toast(`${r.requestNo} created, but the schedule could not be made: ${r.scheduleError ?? 'error'} — use “Repeat on a schedule” on the request`, 'err')
        // assign the team next — "use this team for every visit" fills the whole schedule
        router.push(`/requests/${r.id}${kind !== 'assign' && canAssign ? '?assign=1' : ''}`)
        return
      }
      if (kind === 'past') {
        toast(`${r.requestNo} recorded for ${dayNum(`${f.date}T12:00:00+06:00`)} — fill in the rest on the request page`, 'ok')
        router.push(`/requests/${r.id}?past=1`)
        return
      }
      toast(kind === 'save' ? `${r.requestNo} created` : kind === 'confirm' ? `${r.requestNo} created and confirmed` : `${r.requestNo} created and assigned`, 'ok')
      // opens the "Share with the team group" pop-up (copy / WhatsApp — nothing is sent by itself)
      router.push(`/requests/${r.id}?share=1`)
    } catch (e: any) {
      tab?.close()
      if (e?.code === 'DUPLICATE') setDup({ message: e.message, requestNo: e.fields?.requestNo, kind })
      else {
        if (e?.fields) setErrors(e.fields)
        toast(e?.message ?? 'Could not save the request', 'err')
      }
    } finally {
      setBusy(null)
    }
  }

  /** into / out of "visit already happened": a future date comes back to today; leaving it drops a past date */
  function setPast(on: boolean) {
    setF((x) => ({ ...x, past: on, date: on ? (x.date && x.date <= today ? x.date : today) : x.date && x.date >= today ? x.date : startDate, transport: on ? false : x.transport, repeating: on ? false : x.repeating }))
    setErrors({})
  }

  // ---------------------------------------------------------------- render
  return (
    <div className="flex min-h-full flex-col gap-6 lg:flex-row">
      {/* stepper */}
      <aside className="flex flex-none flex-col gap-1 lg:w-[240px]">
        <div className="flex gap-1 overflow-x-auto lg:flex-col">
          {steps.map((s) => {
            const on = s.n === step
            const done = s.n < step
            return (
              <button key={s.n} type="button" onClick={() => goTo(s.n)} className={cx('flex flex-none gap-3 rounded-[10px] p-3 text-left', on ? 'bg-white shadow-card' : 'hover:bg-white/60')}>
                <span
                  className={cx(
                    'flex size-7 flex-none items-center justify-center rounded-full text-[13px] font-bold',
                    on ? 'bg-primary text-white' : done ? 'bg-[#DCFCE7] text-[#15803D]' : 'border-2 border-slate-300 text-slate-500',
                  )}
                >
                  {done ? <Check size={15} strokeWidth={3} /> : s.n}
                </span>
                <span>
                  <span className={cx('block text-sm', on ? 'font-bold text-slate-900' : 'font-semibold text-slate-500')}>{s.title}</span>
                  <span className="block text-[12px] text-slate-400">{s.sub}</span>
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-auto hidden px-3 pt-6 text-[12px] leading-[18px] text-slate-400 lg:block">
          Request number is issued on save: <b className="text-slate-500">{nextNo}</b>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {past && (
          <div className="flex flex-wrap items-center gap-2.5 rounded-card bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#92400E] ring-1 ring-[#FDE68A]" role="status">
            <History size={18} className="flex-none" />
            <span className="min-w-0 flex-1">
              <b>Recording a visit that already happened.</b> It is saved as Completed with the real times and team — nothing is sent to anyone (no WhatsApp, email, alerts or car requisition). Vitals, notes, checklist, report and bill are filled on the request page after saving.
            </span>
            <button type="button" onClick={() => setPast(false)} className="font-semibold underline-offset-2 hover:underline">
              Book a new visit instead
            </button>
          </div>
        )}
        {step === 1 && <StepPatient f={f} set={set} setIn={setIn} zones={zones} errors={errors} initialQuery={initialQuery} hospital={hospital} onClear={clearForm} />}
        {step === 2 && <StepService f={f} set={set} services={services} slots={slots} booking={booking} today={today} errors={errors} autoDuration={autoDuration} canPast={canPast} setPast={setPast} drivers={drivers} vehicles={vehicles} />}
        {step === 3 && <StepClinical f={f} set={set} services={chosen} autoFee={autoFee} />}
        {step === 4 && (
          <StepAssign
            f={f}
            set={set}
            team={team}
            setTeam={setTeam}
            teamSize={teamSize}
            setTeamSize={setTeamSize}
            instructions={instructions}
            setInstructions={setInstructions}
            autoFee={autoFee}
            duration={f.duration ? Number(f.duration) : autoDuration}
            onOutside={(ids) => setOutside((x) => [...new Set([...x, ...ids])])}
            past={past}
            errors={errors}
          />
        )}
        {step >= 3 && !past && (
          <div className="max-w-[720px]">
            <NotifyPicker params={notifyParams} value={notify} onChange={setNotify} />
          </div>
        )}

        {dup && (
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg bg-[#FEF3C7] px-3 py-2.5 text-[13px] text-[#B45309]" role="alert">
            <AlertTriangle size={16} className="flex-none" />
            <span className="min-w-0 flex-1">{dup.message}</span>
            {dup.requestNo && (
              <Link href={`/search?q=${encodeURIComponent(dup.requestNo)}`} className="font-bold hover:underline">
                Open {dup.requestNo}
              </Link>
            )}
            <button type="button" onClick={() => submit(dup.kind, true)} className="inline-flex h-8 items-center rounded-lg bg-[#B45309] px-3 text-[13px] font-semibold text-white hover:bg-[#92400E]">
              Create anyway
            </button>
            <button type="button" onClick={() => setDup(null)} aria-label="Dismiss" className="text-[#B45309]/70 hover:text-[#B45309]">
              <X size={16} />
            </button>
          </div>
        )}

        {/* footer */}
        {/* -bottom-6: the scroll area has 24 px bottom padding, which sticky respects — this makes the bar reach the real bottom edge so nothing shows below it */}
        <div className="sticky -bottom-6 z-20 -mx-1 mt-auto flex flex-wrap items-center justify-between gap-3 rounded-t-xl border-t border-slate-200 bg-white/95 px-4 pb-6 pt-3 shadow-[0_-6px_18px_rgba(15,23,42,.06)] backdrop-blur">
          <span className="text-[13px] text-slate-500">
            {savedAt ? (
              <>
                Draft autosaved {fmtTime(savedAt)} ·{' '}
                <button type="button" onClick={clearForm} className="font-semibold text-[#B91C1C] hover:underline">
                  Clear form
                </button>
              </>
            ) : (
              <span className="lg:hidden">
                Request number on save: <b>{nextNo}</b>
              </span>
            )}
          </span>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/requests" className={btnClass('o')}>
              Cancel
            </Link>
            {step > 1 && (
              <button type="button" className={btnClass('o')} onClick={() => setStep((s) => (s - 1) as Step)}>
                <ChevronLeft size={16} /> Back
              </button>
            )}
            {step < 3 ? (
              <button type="button" className={btnClass('p')} onClick={() => goTo((step + 1) as Step)}>
                <ChevronRight size={16} /> Next · {(past ? PAST_STEPS : STEPS)[step as 1 | 2].title}
              </button>
            ) : past ? (
              step === 3 ? (
                <button type="button" className={btnClass('p')} onClick={() => goTo(4)}>
                  <ChevronRight size={16} /> Next · Who did the visit
                </button>
              ) : (
                <button type="button" disabled={!!busy || !team.length} className={btnClass('p')} onClick={() => submit('past')}>
                  {busy === 'past' ? <Loader2 size={16} className="animate-spin" /> : <History size={16} />} Save past visit
                </button>
              )
            ) : (
              <>
                <button type="button" disabled={!!busy} className={btnClass(canConfirm ? 'o' : 'p')} onClick={() => submit('save')}>
                  {busy === 'save' && <Loader2 size={16} className="animate-spin" />} Save
                </button>
                {canConfirm && (
                  <button type="button" disabled={!!busy} className={btnClass(canAssign ? 's' : 'p')} onClick={() => submit('confirm')}>
                    {busy === 'confirm' && <Loader2 size={16} className="animate-spin" />} Save & confirm
                  </button>
                )}
                {canConfirm && canAssign && step === 3 && (
                  <button type="button" className={btnClass('p')} onClick={() => goTo(4)}>
                    <ChevronRight size={16} /> Next · Assign staff
                  </button>
                )}
                {canConfirm && canAssign && step === lastStep && step === 4 && (
                  <button type="button" disabled={!!busy || !team.length} className={btnClass('p')} onClick={() => submit('assign')}>
                    {busy === 'assign' && <Loader2 size={16} className="animate-spin" />} Save & assign{team.length > 1 ? ` team of ${team.length}` : ''}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function pickPatient(f: F, p: FormPatient): F {
  return {
    ...f,
    mode: 'existing',
    patient: p,
    xp: { phone: p.phone ?? '', altPhone: p.altPhone ?? '', whatsapp: p.whatsapp && p.whatsapp !== p.phone ? p.whatsapp : '', primary: 'phone' },
    addr: { area: p.address?.area ?? '', full: roadOf(p.address?.full, p.address?.house, p.address?.flat), house: p.address?.house ?? '', flat: p.address?.flat ?? '', landmark: p.address?.landmark ?? '', lat: p.address?.lat ?? null, lng: p.address?.lng ?? null },
    allergies: f.allergies || (p.allergies ?? []).join(', '),
  }
}

// ==================================================================== shared bits
function SectionCard({ title, right, children }: { title: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-card bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {right}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function Field({ label, error, children, className, hint }: { label: ReactNode; error?: string; children: ReactNode; className?: string; hint?: ReactNode }) {
  return (
    <label className={cx('block min-w-0', className)}>
      <span className="hc-label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[12px] font-semibold text-[#B91C1C]">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-slate-400">{hint}</span> : null}
    </label>
  )
}

const errCls = (e?: string) => (e ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20' : '')

/** Phone + alternate phone; either can be marked primary (that one is saved as the patient's main number). */
function PhonePair({ value, onChange, errors }: { value: PhoneSet; onChange: (v: Partial<PhoneSet>) => void; errors: Record<string, string> }) {
  const primary: Primary = value.primary === 'alt' && value.altPhone.trim() ? 'alt' : 'phone'
  const one = (key: 'phone' | 'altPhone', which: Primary, title: string) => {
    const on = primary === which
    const err = on ? errors.phone : errors.altPhone
    const empty = !value[key].trim()
    return (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="hc-label">
            {title}
            {on && ' *'}
          </span>
          {on ? (
            <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700">
              <Check size={12} /> Primary
            </span>
          ) : (
            <button type="button" disabled={empty} onClick={() => onChange({ primary: which })} title={empty ? 'Enter the number first' : 'Use this as the main number'} className="mb-1 rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">
              Set primary
            </button>
          )}
        </div>
        <input className={cx('hc-input', errCls(err))} value={value[key]} onChange={(e) => onChange({ [key]: e.target.value } as Partial<PhoneSet>)} inputMode="tel" placeholder={which === 'phone' ? '01711 234567' : 'Another number (optional)'} aria-label={title} />
        {err && <span className="mt-1 block text-[12px] font-semibold text-[#B91C1C]">{err}</span>}
      </div>
    )
  }
  return (
    <>
      {one('phone', 'phone', 'Phone')}
      {one('altPhone', 'alt', 'Alternate phone')}
      {/* only when the patient's WhatsApp is another number — every WhatsApp then goes there */}
      <div className="min-w-0">
        <span className="hc-label">WhatsApp number (if different)</span>
        <input className="hc-input" value={value.whatsapp ?? ''} onChange={(e) => onChange({ whatsapp: e.target.value })} inputMode="tel" placeholder="Same as the phone" aria-label="WhatsApp number" />
      </div>
    </>
  )
}

type SetF = <K extends keyof F>(k: K, v: F[K]) => void
type SetIn = <K extends 'np' | 'addr' | 'requester' | 'xp'>(k: K, patch: Partial<F[K]>) => void

// ==================================================================== step 1
function StepPatient({ f, set, setIn, zones, errors, initialQuery, hospital, onClear }: { f: F; set: SetF; setIn: SetIn; zones: string[]; errors: Record<string, string>; initialQuery?: string; hospital?: { lat: number | null; lng: number | null } | null; onClear?: () => void }) {
  const [q, setQ] = useState(initialQuery ?? '')
  const [results, setResults] = useState<FormPatient[] | null>(null)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  // H360's search rows only carry thana / district ID numbers: the readable address comes from the patient's H360
  // profile, read when a record is used. Typing in the address box meanwhile cancels the fill.
  const [addrFrom, setAddrFrom] = useState<'loading' | 'h360' | 'none' | null>(null)
  const addrAsk = useRef(0)
  const addressFromH360 = async (uhid?: string) => {
    const ask = ++addrAsk.current
    if (!uhid?.trim()) return setAddrFrom(null)
    setAddrFrom('loading')
    try {
      const r = await api<{ address: { full: string; area?: string } | null }>(`/h360/patients/${encodeURIComponent(uhid.trim())}`)
      if (ask !== addrAsk.current) return
      if (r.address) setIn('addr', { full: r.address.full, area: r.address.area ?? '' })
      setAddrFrom(r.address ? 'h360' : 'none')
    } catch {
      if (ask === addrAsk.current) setAddrFrom('none')
    }
  }

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setResults(null)
      return
    }
    let live = true
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const r = await api<{ items: FormPatient[] }>(`/patients?q=${encodeURIComponent(term)}&limit=8`)
        if (live) setResults(r.items)
      } catch {
        if (live) setResults([])
      } finally {
        if (live) setLoading(false)
      }
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])

  const shown = results ?? (f.patient ? [f.patient] : null)
  const openLatest = f.patient?.latest && ACTIVE_STATUSES.includes(f.patient.latest.status as Status) ? f.patient.latest : null

  // H360 record → existing HomeCare patient (same UHID / phone) or a pre-filled new patient
  const useH360 = async (h: H360Hit) => {
    if (h.linkedPatientId) {
      try {
        const r = await api<{ patient?: FormPatient } & FormPatient>(`/patients/${h.linkedPatientId}`)
        const p = (r as any).patient ?? r
        choose({ ...p, _id: p._id ?? h.linkedPatientId })
        return
      } catch {}
    }
    const age = h.ageYears ?? (h.dob && !isNaN(Date.parse(h.dob)) ? Math.floor((Date.now() - Date.parse(h.dob)) / (365.25 * 86400_000)) : undefined)
    set('mode', 'new')
    set('patient', null)
    setIn('np', { name: h.name, phone: h.phone ?? '', ageYears: age != null ? String(age) : '', gender: (h.gender as 'M' | 'F' | 'O' | undefined) ?? '', uhid: h.uhid ?? '', altPhone: h.altPhone ?? '', email: h.email ?? '' })
    // a fresh address for this patient (not the previous one's house / flat / pin), filled from H360 below
    set('addr', { area: '', full: h.address ?? '', house: '', flat: '', landmark: '', lat: null, lng: null })
    // the relative: H360's spouse / contact person and the emergency contact's phone
    if (h.guardianName || h.emergencyPhone) setIn('requester', { type: 'RELATIVE', name: h.guardianName ?? 'Emergency contact', relation: h.spouseName && h.guardianName === h.spouseName ? 'Spouse' : '', phone: h.emergencyPhone ?? '' })
    setQ('')
    void addressFromH360(h.uhid)
  }

  const choose = (p: FormPatient) => {
    set('mode', 'existing')
    set('patient', p)
    set('xp', { phone: p.phone ?? '', altPhone: p.altPhone ?? '', whatsapp: p.whatsapp && p.whatsapp !== p.phone ? p.whatsapp : '', primary: 'phone' })
    set('addr', { area: p.address?.area ?? '', full: roadOf(p.address?.full, p.address?.house, p.address?.flat), house: p.address?.house ?? '', flat: p.address?.flat ?? '', landmark: p.address?.landmark ?? '', lat: p.address?.lat ?? null, lng: p.address?.lng ?? null })
    if (!f.allergies && p.allergies?.length) set('allergies', p.allergies.join(', '))
    // a HomeCare patient with no address yet: take it from H360 when we know the UHID
    if (!p.address?.full?.trim() && p.uhid) void addressFromH360(p.uhid)
    else addressFromH360() // cancels a fill still on its way for the previous patient
  }

  return (
    <>
      <SectionCard
        title="Find existing patient"
        right={
          // anything filled (a draft from before, a patient picked): one tap starts clean
          onClear && (f.patient || f.np.name || f.np.phone || f.addr.full || f.serviceCodes.length || f.complaint) ? (
            <button type="button" onClick={onClear} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-[#B91C1C] ring-1 ring-[#FECACA] hover:bg-[#FEF2F2]">
              <X size={14} /> Clear form
            </button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className={cx('flex h-11 flex-1 items-center gap-2 rounded-lg border-[1.5px] bg-white px-3 focus-within:border-primary', errors.patient && f.mode === 'existing' ? 'border-[#DC2626]' : 'border-slate-300')}>
            {loading ? <Loader2 size={18} className="animate-spin text-slate-400" /> : <Search size={18} className="text-slate-500" />}
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="UHID, phone or name — searches HomeCare + H360"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
              aria-label="Find existing patient"
              autoFocus={!f.patient && f.mode === 'existing'}
            />
            {q && (
              <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="text-slate-400 hover:text-slate-700">
                <X size={16} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              set('mode', f.mode === 'new' ? 'existing' : 'new')
              if (f.mode !== 'new') {
                set('patient', null)
                // carry a typed phone / name over to the new-patient form
                const digits = q.replace(/\D/g, '')
                if (digits.length >= 6 && !f.np.phone) setIn('np', { phone: q.trim() })
                else if (q.trim() && !digits && !f.np.name) setIn('np', { name: q.trim() })
              }
            }}
            className={cx('inline-flex h-11 flex-none items-center justify-center gap-2 whitespace-nowrap rounded-lg px-[18px] text-sm font-semibold', f.mode === 'new' ? 'bg-slate-900 text-white hover:bg-slate-800' : 'border-[1.5px] border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}
          >
            {f.mode === 'new' ? (
              <>
                <Search size={16} /> Use existing
              </>
            ) : (
              <>
                <Plus size={16} /> New patient
              </>
            )}
          </button>
        </div>

        {f.mode === 'existing' && shown && (
          <div className="mt-2.5 overflow-hidden rounded-[10px] border border-slate-200">
            {shown.length === 0 && (
              <div className="px-3.5 py-4 text-[13px] text-slate-500">
                No patient found for “{q.trim()}”.{' '}
                <button type="button" className="font-semibold text-primary-700 hover:underline" onClick={() => set('mode', 'new')}>
                  Add as new patient
                </button>
              </div>
            )}
            {shown.map((p) => {
              const on = f.patient?._id === p._id
              return (
                <div key={p._id} className={cx('flex items-center gap-3 border-b border-slate-100 px-3.5 py-2.5 last:border-b-0', on && 'bg-primary-50')}>
                  <span className="flex size-9 flex-none items-center justify-center rounded-full bg-primary-50 text-[13px] font-bold text-primary-700">{initialsOf(p.name)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">
                      {p.name}{' '}
                      <span className="font-normal text-slate-500">
                        {[ageGender(p.ageYears, p.gender), p.uhid && `UHID ${p.uhid}`, p.address?.area].filter(Boolean).map((x) => ` · ${x}`)}
                      </span>
                    </div>
                    <div className="truncate text-[12px] text-slate-500">
                      {fmtPhone(p.phone)}
                      {p.latest ? ` · ${p.latest.count} visit${p.latest.count === 1 ? '' : 's'}${p.latest.scheduledAt ? ` · last ${dayNum(p.latest.scheduledAt)}` : ''}` : ' · first visit'}
                    </div>
                  </div>
                  {on ? (
                    <span className="inline-flex h-[30px] items-center gap-1.5 rounded-lg bg-primary-50 px-3.5 text-sm font-semibold text-primary-700">
                      <Check size={16} /> Selected
                    </span>
                  ) : (
                    <button type="button" onClick={() => choose(p)} className="inline-flex h-[30px] items-center rounded-lg border-[1.5px] border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                      Select
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {f.mode === 'existing' && !shown && <div className="mt-2.5 text-[13px] text-slate-400">Type at least 2 characters — phone numbers match on the last digits.</div>}
        <H360PatientSearch q={q} onUse={useH360} className="mt-2.5" />
        {errors.patient && f.mode === 'existing' && !f.patient && <div className="mt-2 text-[12px] font-semibold text-[#B91C1C]">{errors.patient}</div>}

        {f.mode === 'existing' && f.patient && f.xp && (
          <div className="mt-3 rounded-[10px] border border-slate-200 bg-slate-50/60 p-3">
            <div className="mb-2 text-[12.5px] font-semibold text-slate-700">
              Phone numbers · {f.patient.name}
              <span className="ml-1.5 font-normal text-slate-500">add an alternate number or change the primary — saved to the patient</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <PhonePair value={f.xp} onChange={(v) => setIn('xp', v)} errors={errors} />
            </div>
          </div>
        )}

        {openLatest && (
          <div className="mt-3 flex items-center gap-2.5 rounded-lg bg-[#FEF3C7] px-3 py-2.5 text-[13px] text-[#B45309]">
            <AlertTriangle size={16} className="flex-none" />
            <span className="min-w-0 flex-1">
              Open request for this patient: <b>{openLatest.requestNo}</b> <StatusChip status={openLatest.status} sm />
            </span>
            <Link href={`/requests/${openLatest.requestId}`} className="font-bold hover:underline">
              Open
            </Link>
          </div>
        )}

        {f.mode === 'new' && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Patient name *" error={errors.name} className="xl:col-span-2">
              <input className={cx('hc-input', errCls(errors.name))} value={f.np.name} onChange={(e) => setIn('np', { name: e.target.value })} autoFocus />
            </Field>
            <PhonePair value={f.np} onChange={(v) => setIn('np', v)} errors={errors} />
            <Field label="Age" error={errors.ageYears}>
              <input className={cx('hc-input', errCls(errors.ageYears))} value={f.np.ageYears} onChange={(e) => setIn('np', { ageYears: e.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric" placeholder="Years" />
            </Field>
            <div>
              <span className="hc-label">Gender</span>
              <Segmented
                h={34}
                value={f.np.gender || ('' as any)}
                onChange={(v) => setIn('np', { gender: v as any })}
                items={[
                  { value: 'M', label: 'Male' },
                  { value: 'F', label: 'Female' },
                  { value: 'O', label: 'Other' },
                ]}
              />
            </div>
            <Field label="UHID / MRN">
              <input className="hc-input" value={f.np.uhid} onChange={(e) => setIn('np', { uhid: e.target.value })} placeholder="If registered" />
            </Field>
            <Field label="Email" error={errors.email}>
              <input className={cx('hc-input', errCls(errors.email))} value={f.np.email} onChange={(e) => setIn('np', { email: e.target.value })} type="email" placeholder="For confirmations" />
            </Field>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Address for this visit"
        right={
          addrFrom === 'loading' ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
              <Loader2 size={13} className="animate-spin" /> Getting the address from H360…
            </span>
          ) : addrFrom === 'h360' ? (
            <span className="text-[12px] font-semibold text-[#15803D]">Filled from H360 · check it and add house / flat</span>
          ) : addrFrom === 'none' ? (
            <span className="text-[12px] text-[#B45309]">No address in H360 · type it below</span>
          ) : f.mode === 'existing' && f.patient ? (
            <span className="text-[12px] text-slate-400">Changes update the patient’s address</span>
          ) : undefined
        }
      >
        <AddressBlock
          size="md"
          mapHeight={220}
          idPrefix="rq"
          smart
          noLocate
          hospital={hospital}
          zones={zones}
          value={{ road: f.addr.full, house: f.addr.house, flat: f.addr.flat, area: f.addr.area, landmark: f.addr.landmark, lat: f.addr.lat, lng: f.addr.lng }}
          onChange={(patch) => {
            const { road, ...rest } = patch
            if (addrFrom === 'loading' && (road !== undefined || rest.area !== undefined)) addressFromH360() // typed first: keep theirs
            setIn('addr', { ...rest, ...(road !== undefined ? { full: road } : {}) })
          }}
          errors={{ road: errors.full }}
          labels={{ ...ADDRESS_LABELS_EN, road: 'Full address *', roadPh: 'House, road, block — or search the map', house: 'House / holding no.', flat: 'Flat / floor', area: 'Area / thana', landmark: 'Landmark', onMap: 'Exact location (optional)', mapHint: 'Drag the pin to the door; staff navigate to it.', useLocation: 'Use this device’s location' }}
        >
          <div>
            <span className="hc-label">Requester</span>
            <div className="flex flex-wrap gap-2">
              {(['SELF', 'RELATIVE'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setIn('requester', { type: t })}
                  className={cx('h-10 rounded-lg px-4 text-sm font-semibold', f.requester.type === t ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-50')}
                >
                  {t === 'SELF' ? 'Self' : 'Relative'}
                </button>
              ))}
              {f.requester.type === 'RELATIVE' && (
                <div className="grid min-w-0 flex-1 grid-cols-3 gap-2">
                  <input className="hc-input" placeholder="Name" value={f.requester.name} onChange={(e) => setIn('requester', { name: e.target.value })} aria-label="Requester name" />
                  <input className="hc-input" placeholder="Relation" value={f.requester.relation} onChange={(e) => setIn('requester', { relation: e.target.value })} aria-label="Relation" />
                  <input className="hc-input" placeholder="Phone" value={f.requester.phone} onChange={(e) => setIn('requester', { phone: e.target.value })} inputMode="tel" aria-label="Requester phone" />
                </div>
              )}
            </div>
          </div>
        </AddressBlock>
      </SectionCard>
    </>
  )
}

// ==================================================================== step 2
function StepService({
  f,
  set,
  services,
  slots,
  booking,
  today,
  errors,
  autoDuration,
  canPast,
  setPast,
  drivers,
  vehicles,
}: {
  f: F
  set: SetF
  services: Service[]
  slots: string[]
  booking: SlotBooking
  today: string
  errors: Record<string, string>
  autoDuration: number
  canPast: boolean
  setPast: (on: boolean) => void
  drivers: PastPick[]
  vehicles: PastPick[]
}) {
  const past = canPast && f.past
  const visitHm = f.timeMode === 'time' ? f.time : f.slot && /^\d{2}:\d{2}/.test(f.slot) ? f.slot.slice(0, 5) : ''
  const setVisitTime = (t: string) => {
    set('time', t)
    set('timeMode', 'time')
  }
  // repeating asks the time itself (a slot already picked gives its start time); back to one visit, the slot is there again
  function setRepeating(on: boolean) {
    // the day was only the automatic first free online slot (tomorrow by afternoon): a repeating visit starts today
    const autoDay = booking.enabled ? firstOpen(booking.days, today) : today
    if (on && !f.repeating && f.date === autoDay && autoDay !== today) set('date', today)
    if (on && !f.repeating) setVisitTime(visitHm)
    else if (!on && f.repeating && (!f.time || f.slot.startsWith(f.time))) set('timeMode', 'slot')
    set('repeating', on)
  }
  const toggle = (code: string) => set('serviceCodes', f.serviceCodes.includes(code) ? f.serviceCodes.filter((c) => c !== code) : [...f.serviceCodes, code])
  return (
    <>
      <SectionCard title="Service" right={errors.services ? <span className="text-[12px] font-semibold text-[#B91C1C]">{errors.services}</span> : <span className="text-[12px] text-slate-400">Select one or more</span>}>
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {services.map((s) => {
            const on = f.serviceCodes.includes(s.code)
            return (
              <button
                key={s.code}
                type="button"
                onClick={() => toggle(s.code)}
                aria-pressed={on}
                className={cx('flex items-start gap-2.5 rounded-[10px] border-[1.5px] p-3 text-left transition', on ? 'border-primary bg-primary-50' : 'border-slate-200 bg-white hover:border-slate-300')}
              >
                <span className={cx('mt-0.5 flex size-[18px] flex-none items-center justify-center rounded-md border-2', on ? 'border-primary bg-primary text-white' : 'border-slate-300')}>{on && <Check size={12} strokeWidth={3.5} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{s.name}</span>
                  <span className="block text-[12px] text-slate-500">{[s.category, `${s.duration} min`, s.fee ? taka(s.fee) : null].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            )
          })}
        </div>
        <Field label="Other service (not in the list)" className="mt-3 max-w-md">
          <input className="hc-input" value={f.otherService} onChange={(e) => set('otherService', e.target.value)} placeholder="Describe the service" />
        </Field>
        <div className="mt-4">
          <div className="mb-1.5 text-[12.5px] font-semibold text-slate-700">
            Tests / procedures {f.testItems.length + f.tests.length > 0 && <span className="text-primary-700">· {f.testItems.length + f.tests.length} selected</span>}
            <span className="ml-1 font-normal text-slate-400">· codes and prices from H360 (view only)</span>
          </div>
          <H360TestPicker
            value={f.testItems}
            onChange={(v) => set('testItems', v)}
            plain={f.tests}
            onPlainChange={(v) => set('tests', v)}
            patientType={f.mode === 'existing' ? (f.patient as any)?.category : undefined}
            corporate={f.mode === 'existing' && /corporate/i.test((f.patient as any)?.category ?? '')}
            uhid={f.mode === 'existing' ? (f.patient as any)?.uhid : f.np.uhid}
          />
        </div>
      </SectionCard>

      <SectionCard title="Schedule">
        <div>
          <span className="hc-label">Priority</span>
          <div className="grid max-w-[520px] grid-cols-3 gap-2">
            {(
              [
                ['ROUTINE', 'Routine', 'border-slate-900 bg-slate-900 text-white'],
                ['URGENT', 'Urgent', 'border-[#F59E0B] bg-[#F59E0B] text-white'],
                ['EMERGENCY', 'Emergency', 'border-[#DC2626] bg-[#DC2626] text-white'],
              ] as const
            ).map(([v, label, onCls]) => (
              <button key={v} type="button" onClick={() => set('priority', v)} className={cx('h-10 rounded-lg border text-sm font-semibold', f.priority === v ? onCls : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {canPast && (
          <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200">
            <Toggle on={past} onChange={setPast} label="Visit already happened" />
            <span className="text-sm">
              <b className="text-slate-800">Visit already happened</b>
              <span className="text-slate-500"> · enter a visit done without the system (any earlier date) — saved Completed, nothing sent</span>
            </span>
          </label>
        )}
        {past ? (
          <PastWhen f={f} set={set} today={today} errors={errors} />
        ) : (
          <div className="mt-4">
          <span className="hc-label">Visits</span>
          <div className="mb-4 grid max-w-[520px] grid-cols-2 gap-2">
            {(
              [
                [false, 'One visit', 'A single day and time', CalendarCheck],
                [true, 'Repeating', 'Every few hours, or on several days', Repeat2],
              ] as const
            ).map(([v, l, sub, Icon]) => (
              <button key={l} type="button" aria-pressed={f.repeating === v} onClick={() => setRepeating(v)} className={cx('flex min-h-[56px] items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2 text-left transition', f.repeating === v ? 'border-primary bg-primary-50' : 'border-slate-200 bg-white hover:border-slate-300')}>
                <Icon size={20} className={cx('flex-none', f.repeating === v ? 'text-primary' : 'text-slate-400')} />
                <span className="min-w-0">
                  <span className={cx('block text-sm font-bold', f.repeating === v ? 'text-primary-700' : 'text-slate-800')}>{l}</span>
                  <span className="block text-[12px] text-slate-500">{sub}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-semibold text-slate-700">{f.repeating ? 'Day of the first visit' : <>Day &amp; time</>}</span>
            {!f.repeating && (
            <div className="w-[220px]">
              <Segmented
                h={30}
                value={f.timeMode}
                onChange={(v) => set('timeMode', v)}
                items={[
                  { value: 'slot', label: 'Slot' },
                  { value: 'time', label: 'Exact time' },
                ]}
              />
            </div>
            )}
          </div>
          <SlotPicker
            booking={booking}
            legacySlots={slots}
            today={today}
            date={f.date}
            slot={f.slot}
            onDate={(d) => set('date', d)}
            onSlot={(v) => set('slot', v)}
            showSlots={!f.repeating && f.timeMode === 'slot'}
            error={errors.date}
          />
          {!f.repeating && f.timeMode === 'time' && (
            <Field label="Exact time" error={errors.time} className="mt-3 max-w-[200px]">
              <input type="time" className={cx('hc-input', errCls(errors.time))} value={f.time} onChange={(e) => set('time', e.target.value)} />
            </Field>
          )}
          {f.repeating ? (
            <div className="mt-5">
              <RepeatPicker value={f.repeat} onChange={(v) => set('repeat', v)} start={f.date} time={visitHm || undefined} onTime={setVisitTime} durationMin={f.duration ? Number(f.duration) : autoDuration} />
            </div>
          ) : (
            <div className="mt-1.5 text-[12px] text-slate-400">{f.priority !== 'ROUTINE' && !f.slot && !f.time ? 'Leave the time empty for ASAP.' : 'Optional — the coordinator confirms the final time.'}</div>
          )}
          </div>
        )}

        {past ? (
          <PastCar f={f} set={set} drivers={drivers} vehicles={vehicles} />
        ) : (
          <>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Expected duration (min)" hint={`Auto from services: ${autoDuration} min`}>
            <input className="hc-input" inputMode="numeric" value={f.duration} placeholder={String(autoDuration)} onChange={(e) => set('duration', e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </Field>
          <div>
            <span className="hc-label">Transport</span>
            <div className="flex h-10 items-center gap-3">
              <Toggle on={f.transport} onChange={(v) => set('transport', v)} label="Transport needed" />
              <span className="text-sm text-slate-700">{f.transport ? 'Unico car needed' : 'Staff travel on their own'}</span>
            </div>
          </div>
        </div>
        {f.transport && (
          <div className="mt-3 rounded-lg bg-[#FFFBEB] p-3 ring-1 ring-[#FDE68A]">
            <div className="mb-2 text-[13px] font-semibold text-[#92400E]">Unico car · pick-up time for the vehicle requisition</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="hc-label">Pick-up at hospital {errors.pickupTime ? <span className="text-[#DC2626]">· required for Save & assign</span> : <span className="font-normal text-slate-500">· needed for Save & assign</span>}</span>
                <input type="time" className={cx('hc-input bg-white', errors.pickupTime && 'border-[#DC2626]')} value={f.pickup ?? ''} onChange={(e) => set('pickup', e.target.value)} />
              </label>
              <label>
                <span className="hc-label">Back at hospital <span className="font-normal text-slate-500">· optional</span></span>
                <input type="time" className="hc-input bg-white" value={f.ret ?? ''} onChange={(e) => set('ret', e.target.value)} />
              </label>
            </div>
            <PickupQuickPicks visitTime={visitHm || undefined} value={f.pickup ?? ''} onChange={(v) => set('pickup', v)} />
            <div className="mt-1.5 text-[12px] text-[#92400E]/80">The requisition goes to the security supervisor when staff are assigned. With Save or Save & confirm you can set it later.</div>
          </div>
        )}
          </>
        )}
      </SectionCard>
    </>
  )
}

/** Past visit: the day (today or any earlier day) and when the team arrived and left. */
function PastWhen({ f, set, today, errors }: { f: F; set: SetF; today: string; errors: Record<string, string> }) {
  const mins = spanMin(f.arrived, f.left)
  const quick = [0, 1, 2, 3, 7].map((n) => new Date(new Date(`${today}T12:00:00+06:00`).getTime() - n * 86400_000).toISOString().slice(0, 10))
  return (
    <div className="mt-4">
      <span className="text-[12.5px] font-semibold text-slate-700">Day the visit was done</span>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {quick.map((d, i) => (
          <button key={d} type="button" onClick={() => set('date', d)} className={cx('h-10 rounded-lg border px-3 text-sm font-semibold', f.date === d ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}>
            {i === 0 ? 'Today' : i === 1 ? 'Yesterday' : dayNum(`${d}T12:00:00+06:00`)}
          </button>
        ))}
        <input type="date" max={today} className={cx('hc-input w-[170px]', errCls(errors.date))} value={f.date} onChange={(e) => e.target.value && e.target.value <= today && set('date', e.target.value)} aria-label="Visit date" />
      </div>
      {errors.date && <span className="mt-1 block text-[12px] font-semibold text-[#B91C1C]">{errors.date}</span>}
      <div className="mt-3 grid max-w-[560px] gap-3 sm:grid-cols-3">
        <Field label="Arrived at the patient *" error={errors.arrived}>
          <input type="time" className={cx('hc-input', errCls(errors.arrived))} value={f.arrived} onChange={(e) => set('arrived', e.target.value)} />
        </Field>
        <Field label="Left the patient *" error={errors.left}>
          <input type="time" className={cx('hc-input', errCls(errors.left))} value={f.left} onChange={(e) => set('left', e.target.value)} />
        </Field>
        <div>
          <span className="hc-label">Time with the patient</span>
          <div className="flex h-10 items-center text-sm font-semibold text-slate-700">{mins != null ? `${Math.floor(mins / 60) ? `${Math.floor(mins / 60)} h ` : ''}${mins % 60} min${mins > 600 ? ' · check the times' : ''}` : '—'}</div>
        </div>
      </div>
      {f.arrived && f.left && f.left < f.arrived && <div className="mt-1 text-[12px] text-[#B45309]">Left before arrived — counted as ending after midnight (next day).</div>}
    </div>
  )
}

/** Past visit: was the Unico car used — driver, vehicle and its times (no requisition is sent). */
function PastCar({ f, set, drivers, vehicles }: { f: F; set: SetF; drivers: PastPick[]; vehicles: PastPick[] }) {
  return (
    <div className="mt-4">
      <span className="hc-label">Transport</span>
      <div className="flex h-10 items-center gap-3">
        <Toggle on={f.carUsed} onChange={(v) => set('carUsed', v)} label="Unico car was used" />
        <span className="text-sm text-slate-700">{f.carUsed ? 'Unico car was used' : 'Staff went on their own'}</span>
      </div>
      {f.carUsed && (
        <div className="mt-2 grid gap-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Driver">
            <select className="hc-input bg-white" value={f.driverId} onChange={(e) => set('driverId', e.target.value)}>
              <option value="">Not recorded</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vehicle">
            <select className="hc-input bg-white" value={f.vehicleId} onChange={(e) => set('vehicleId', e.target.value)}>
              <option value="">Not recorded</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Left the hospital">
            <input type="time" className="hc-input bg-white" value={f.pickup} onChange={(e) => set('pickup', e.target.value)} />
          </Field>
          <Field label="Back at the hospital">
            <input type="time" className="hc-input bg-white" value={f.ret} onChange={(e) => set('ret', e.target.value)} />
          </Field>
        </div>
      )}
    </div>
  )
}

// ==================================================================== step 3
function StepClinical({ f, set, services, autoFee }: { f: F; set: SetF; services: Service[]; autoFee: number }) {
  const who = f.mode === 'existing' ? f.patient?.name : f.np.name
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <SectionCard title="Clinical">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Chief complaint" className="md:col-span-2">
              <AiTextarea aiPatientId={f.patient?._id} aiContext="complaint" className="hc-input" rows={2} value={f.complaint} onChange={(e) => set('complaint', e.target.value)} placeholder="Reason for the visit" />
            </Field>
            <Field label="Clinical notes" className="md:col-span-2">
              <AiTextarea aiPatientId={f.patient?._id} aiContext="notes" className="hc-input" rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="History, current medication, instructions for the team" />
            </Field>
            <Field label="Referring doctor">
              <DoctorPicker value={f.refDoctor} onChange={(v) => set('refDoctor', v)} />
            </Field>
            <Field label="Allergies" hint="Separate with commas">
              <input className="hc-input" value={f.allergies} onChange={(e) => set('allergies', e.target.value)} placeholder="e.g. Penicillin, Latex" />
            </Field>
          </div>
        </SectionCard>
        <SectionCard title="Source & remarks">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Source">
              <select className="hc-input" value={f.source} onChange={(e) => set('source', e.target.value as F['source'])}>
                {REQUEST_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABEL[s] ?? s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Remarks">
              <AiInput aiContext="remarks" aiPatientId={f.patient?._id} className="hc-input" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} placeholder="Anything the coordinator should know" />
            </Field>
          </div>
        </SectionCard>
      </div>

      <aside className="h-fit rounded-card bg-white p-5 shadow-card">
        <div className="text-base font-bold">Summary</div>
        <dl className="mt-3 flex flex-col gap-2.5 text-sm">
          <Row k="Patient" v={who || '—'} sub={f.mode === 'new' ? 'New patient' : f.patient ? fmtPhone(f.patient.phone) : undefined} />
          <Row k="Address" v={[f.addr.full, f.addr.area].filter(Boolean).join(', ') || '—'} />
          <Row k="Services" v={[...services.map((s) => s.name), f.otherService.trim()].filter(Boolean).join(', ') || '—'} sub={f.tests.length + f.testItems.length ? `${f.tests.length + f.testItems.length} test${f.tests.length + f.testItems.length === 1 ? '' : 's'} / procedures${f.testItems.length ? ` · ${taka(testsTotal(f.testItems))}` : ''}` : undefined} />
          <Row k="Priority" v={f.priority[0] + f.priority.slice(1).toLowerCase()} />
          {f.past ? (
            <>
              <Row k="Visit done" v={`${dayNum(`${f.date}T12:00:00+06:00`)} · ${f.arrived ? ampm(f.arrived) : '?'} – ${f.left ? ampm(f.left) : '?'}`} sub="Already happened · saved Completed" />
              <Row k="Transport" v={f.carUsed ? 'Unico car' : 'Own'} />
            </>
          ) : (
            <>
              <Row k="When" v={f.date ? `${dayNum(`${f.date}T12:00:00+06:00`)} · ${f.timeMode === 'slot' ? (f.slot ? slotLabel(f.slot) : 'any slot') : f.time || 'any time'}` : 'ASAP'} />
              <Row k="Transport" v={f.transport ? `Unico car${f.pickup ? ` · pick-up ${ampm(f.pickup)}` : ''}` : 'Own'} />
            </>
          )}
          <Row k="Estimated fee" v={taka(autoFee)} sub="Auto (services + tests) · fee and payment are set when confirming" />
        </dl>
      </aside>
    </div>
  )
}

/** Step 4 (optional): the care team, picked before the request exists — candidates ranked for the chosen services,
 *  day and area. Save & assign confirms the visit with this fee and assigns the team in one call. */
function StepAssign({
  f,
  set,
  team,
  setTeam,
  teamSize,
  setTeamSize,
  instructions,
  setInstructions,
  autoFee,
  duration,
  onOutside,
  past = false,
  errors = {},
}: {
  f: F
  set: SetF
  team: string[]
  setTeam: (t: string[] | ((cur: string[]) => string[])) => void
  teamSize: number
  setTeamSize: (n: number | ((cur: number) => number)) => void
  instructions: string
  setInstructions: (v: string) => void
  autoFee: number
  duration: number
  onOutside: (ids: string[]) => void
  /** a visit that already happened: who did it (required), the bill and why it is entered late */
  past?: boolean
  errors?: Record<string, string>
}) {
  const ask = {
    serviceCodes: f.serviceCodes,
    date: f.date || undefined,
    time: past ? f.arrived || undefined : f.timeMode === 'time' && f.time ? f.time : undefined,
    slot: !past && f.timeMode === 'slot' && f.slot ? f.slot : undefined,
    durationMin: (past ? spanMin(f.arrived, f.left) : null) ?? (duration || undefined),
    area: f.addr.area || undefined,
  }
  const key = JSON.stringify(ask)
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <SectionCard title={past ? 'Who did the visit' : 'Care team'} right={<span className="text-[12px] text-slate-500">{past ? 'Required · the first one is the lead' : 'Optional · or use Save & confirm and assign later'}</span>}>
        <div className="mt-3 flex flex-col gap-3.5">
          <TeamPicker team={team} setTeam={setTeam} teamSize={teamSize} setTeamSize={setTeamSize} load={() => api<{ items: Candidate[] }>('/requests/candidates', { body: JSON.parse(key) })} loadKey={key} area={f.addr.area} autoPick={false} onLoaded={(items) => onOutside(items.filter((c) => c.external).map((c) => c.id))} />
          {!past && (
            <Field label="Instructions to staff">
              <input className="hc-input" value={instructions} placeholder="e.g. Bring resistance bands. Family requests female staff." onChange={(e) => setInstructions(e.target.value)} />
            </Field>
          )}
        </div>
      </SectionCard>
      {past ? (
        <SectionCard title="Bill & reason">
          <div className="mt-3 flex flex-col gap-3">
            <Field label="Bill amount (৳)" hint={`Optional · services + tests come to ${taka(autoFee)} · or fill the bill on the request page`}>
              <input type="number" min={0} className="hc-input" value={f.bill} placeholder={String(autoFee)} onChange={(e) => set('bill', e.target.value)} />
            </Field>
            <div>
              <span className="hc-label">
                Paid by <span className="font-normal text-slate-500">· optional</span>
              </span>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((m) => (
                  <button key={m} type="button" onClick={() => set('payment', f.payment === m ? '' : m)} className={cx('h-10 rounded-lg border text-sm font-semibold', f.payment === m ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}>
                    {PAYMENT_METHOD_LABEL[m]}
                  </button>
                ))}
              </div>
            </div>
            <Field label="Why is it entered late? *" error={errors.reason}>
              <input className={cx('hc-input', errCls(errors.reason))} value={f.reason} maxLength={200} placeholder="e.g. Phone booking, not entered at the time" onChange={(e) => set('reason', e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {PAST_REASONS.map((r) => (
                <button key={r} type="button" onClick={() => set('reason', r)} className={cx('rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1', f.reason === r ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50')}>
                  {r}
                </button>
              ))}
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[12.5px] text-slate-600">Saved as Completed. Nothing is sent to the patient, the team, the driver or the security supervisor.</div>
          </div>
        </SectionCard>
      ) : (
      <SectionCard title="Fee & payment">
        <div className="mt-3 flex flex-col gap-3">
          <Field label="Estimated fee (৳)" hint={`Auto ${taka(autoFee)} (services + tests) if left empty`}>
            <input type="number" min={0} className="hc-input" value={f.fee} placeholder={String(autoFee)} onChange={(e) => set('fee', e.target.value)} />
          </Field>
          <div>
            <span className="hc-label">
              Payment method <span className="font-normal text-slate-500">· optional</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button key={m} type="button" onClick={() => set('payment', f.payment === m ? '' : m)} className={cx('h-10 rounded-lg border text-sm font-semibold', f.payment === m ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}>
                  {PAYMENT_METHOD_LABEL[m]}
                </button>
              ))}
            </div>
          </div>
          {f.transport && (
            <div className={cx('rounded-lg px-3 py-2.5 text-[12.5px]', f.pickup ? 'bg-slate-50 text-slate-600' : 'bg-[#FFFBEB] text-[#92400E] ring-1 ring-[#FDE68A]')}>
              {f.pickup ? `Unico car: pick-up ${ampm(f.pickup)}${f.ret ? ` · back ${ampm(f.ret)}` : ''}. The vehicle requisition goes to the security supervisor with this assignment, naming the team.` : 'Unico car: set the pick-up time in step 2 (Service & schedule, under Transport) before Save & assign.'}
            </div>
          )}
        </div>
      </SectionCard>
      )}
    </div>
  )
}

function Row({ k, v, sub }: { k: string; v: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-2.5 last:border-b-0 last:pb-0">
      <dt className="flex-none text-slate-500">{k}</dt>
      <dd className="min-w-0 text-right font-semibold">
        {v}
        {sub && <div className="text-[12px] font-normal text-slate-500">{sub}</div>}
      </dd>
    </div>
  )
}
