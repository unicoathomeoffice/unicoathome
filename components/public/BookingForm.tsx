'use client'
// Public "book a home visit" form — phone first: one column, 48px+ targets, 16px inputs (no iOS zoom), sticky send bar.
// English / বাংলা via useLang(); slots come live from Settings → Online booking and grey out as visits are confirmed.
// `wizard` (phones / tablets): one step at a time, right on the page — the progress strip and the Back / Next bar are
// drawn into the two host elements the page gives (top and bottom of the booking card); every section stays mounted,
// so answers are kept.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, ChevronRight, FileText, ImagePlus, Loader2, PenLine, Phone, Send, UserRound, X } from 'lucide-react'
import { api } from '@/components/client/api'
import { compressImage } from '@/components/client'
import { AddressBlock, type AddressMeta, type AddressValue } from '@/components/client/AddressBlock'
import { btnClass, telUrl } from '@/components/ui'
import { cx } from '@/lib/format'
import { useLang, type Lang } from './i18n'
import { serviceMeta } from './services-meta'

type Service = { code: string; name: string; category: string; requiresPrescription?: boolean }
type Errors = Record<string, string>
type SlotState = 'open' | 'full' | 'past' | 'blocked' | 'closed'
export type BookingDay = { date: string; weekday: number; closed: boolean; slots: { start: string; end: string; label: string; booked: number; capacity: number; state: SlotState }[] }
type Doc = { uid: number; name: string; kind: 'image' | 'pdf'; preview?: string; busy: boolean; id?: string; token?: string; err?: string; original?: File }
let docSeq = 1

/** Step-by-step mode: where the progress strip and the Back / Next bar are drawn; the card to bring back into view
 *  when the step changes (phones: the page scrolls) and the box the fields scroll in (desktop: the card is one screen
 *  tall). All null until mounted. */
export type BookingWizard = { progress: HTMLElement | null; bar: HTMLElement | null; anchor: HTMLElement | null; scroller?: HTMLElement | null }
/** which step each field belongs to (1 patient · 2 address · 3 service · 4 day & time · 5 documents & notes) */
const STEP_OF: Record<string, number> = { name: 1, phone: 1, ageYears: 1, gender: 1, email: 1, road: 2, house: 2, flat: 2, area: 2, landmark: 2, lat: 2, lng: 2, serviceCodes: 3, date: 4, slot: 4, attachments: 5, notes: 5 }
const LAST_STEP = 5

const dhakaDay = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(Date.now() + offset * 86400_000))
const loc = (lang: Lang) => (lang === 'bn' ? 'bn-BD' : 'en-GB')
const noon = (iso: string) => new Date(`${iso}T12:00:00+06:00`)
const fmtDay = (iso: string, lang: Lang, o: Intl.DateTimeFormatOptions) => noon(iso).toLocaleDateString(loc(lang), { timeZone: 'Asia/Dhaka', ...o })
const fmtTime = (hm: string, lang: Lang) => new Date(`2000-01-01T${hm}:00+06:00`).toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-US', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' })
/** "09–11" style legacy slots (booking switched off) → readable */
const legacySlot = (s: string, lang: Lang) => {
  const [a, b] = s.split(/[–-]/).map((h) => h.trim())
  const hm = (x: string) => (x.includes(':') ? x : `${x.padStart(2, '0')}:00`)
  return a && b ? `${fmtTime(hm(a), lang)} – ${fmtTime(hm(b), lang)}` : s
}

const input = 'hc-input hc-input-lg !text-[16px]'
export type BookingPrefill = Partial<Pick<typeof blank, 'name' | 'phone' | 'ageYears' | 'gender' | 'email' | 'house' | 'flat' | 'road' | 'area' | 'landmark' | 'lat' | 'lng'>>
const blank = { name: '', phone: '', ageYears: '', gender: '' as '' | 'M' | 'F' | 'O', email: '', house: '', flat: '', road: '', area: '', landmark: '', lat: null as number | null, lng: null as number | null, serviceCodes: [] as string[], date: '', slot: '', notes: '', website: '' }

export function BookingForm({
  services,
  zones,
  booking,
  legacySlots,
  hotline,
  hours,
  prefill,
  signedIn,
  wizard = null,
  preselect = null,
}: {
  services: Service[]
  zones: string[]
  booking: { enabled: boolean; days: BookingDay[] }
  legacySlots: string[]
  hotline: string
  hours: string
  prefill?: BookingPrefill
  signedIn?: boolean
  /** phones / tablets: one step per screen */
  wizard?: BookingWizard | null
  /** a service picked on the landing page: tick it (`n` changes on every tap) */
  preselect?: { code: string; n: number } | null
}) {
  const { t, lang } = useLang()
  const [step, setStep] = useState(1)
  const [days, setDays] = useState<BookingDay[]>(booking.days)
  const firstOpen = (list: BookingDay[]) => list.find((d) => d.slots.some((s) => s.state === 'open'))?.date ?? list[0]?.date ?? dhakaDay(0)
  const [f, setF] = useState(() => ({ ...blank, ...prefill, date: booking.enabled ? firstOpen(booking.days) : dhakaDay(0) }))
  const [errors, setErrors] = useState<Errors>({})
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ requestNo: string; callWithinMin: number } | null>(null)
  const [docs, setDocs] = useState<Doc[]>([])
  const [addrMeta, setAddrMeta] = useState<AddressMeta>({ source: 'typed', autoFields: [] })
  const [locHost, setLocHost] = useState<HTMLElement | null>(null)
  const dateInput = useRef<HTMLInputElement>(null) // the calendar button opens the native date picker // the Address header slot that holds "Use my current location"
  const rxNeeded = services.filter((s) => s.requiresPrescription && f.serviceCodes.includes(s.code))
  const plainDays = useMemo(() => Array.from({ length: 14 }, (_, i) => dhakaDay(i)), [])
  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => {
    setF((x) => ({ ...x, [k]: v }))
    if (errors[k]) setErrors(({ [k]: _, ...rest }) => rest)
  }
  const setAddr = (patch: Partial<AddressValue>) => {
    setF((x) => ({ ...x, ...patch }))
    setErrors((e) => {
      const n = { ...e }
      for (const k of Object.keys(patch)) delete n[k]
      return n
    })
  }

  // ---- live availability: refresh every 2 min and when the tab comes back into view
  const refresh = useCallback(async () => {
    if (!booking.enabled) return
    try {
      const r = await api<{ days: BookingDay[] }>('/public/availability')
      setDays(r.days)
      setF((x) => {
        const day = r.days.find((d) => d.date === x.date)
        const stillOpen = day?.slots.some((s) => s.label === x.slot && s.state === 'open')
        return { ...x, date: day ? x.date : firstOpen(r.days), slot: stillOpen ? x.slot : '' }
      })
    } catch {}
  }, [booking.enabled])
  // A signed-in patient's details arrive after first paint (the page is cached): fill only fields still empty
  useEffect(() => {
    if (!prefill) return
    setF((x) => {
      const n: any = { ...x }
      for (const [k, v] of Object.entries(prefill)) if (v != null && v !== '' && (n[k] === '' || n[k] == null)) n[k] = v
      return n
    })
  }, [prefill])

  useEffect(() => {
    if (!booking.enabled) return
    refresh() // the cached page's grid can be up to 30 s old
    const id = setInterval(refresh, 120_000)
    const onVis = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVis)
    return () => (clearInterval(id), document.removeEventListener('visibilitychange', onVis))
  }, [booking.enabled, refresh])

  // a service tapped on the landing page arrives ticked
  useEffect(() => {
    if (!preselect) return
    setF((x) => (x.serviceCodes.includes(preselect.code) ? x : { ...x, serviceCodes: [...x.serviceCodes, preselect.code] }))
    setErrors(({ serviceCodes: _, ...rest }) => rest)
  }, [preselect])

  // a new step starts at the top of the card (not on first paint — the page must not jump); the map (hidden until
  // its step shows) needs a nudge to measure itself
  const stepped = useRef(false)
  /** back to the top of the step: the fields' own scroll box (desktop) and the card on the page (phones) */
  const toTop = () => {
    wizard?.scroller?.scrollTo({ top: 0 })
    wizard?.anchor?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  useEffect(() => {
    if (!wizard) return
    if (!stepped.current) {
      stepped.current = true
      return
    }
    toTop()
    const id = setTimeout(() => window.dispatchEvent(new Event('resize')), 60)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, !!wizard])

  async function addFiles(list: FileList | null) {
    if (!list) return
    const room = 3 - docs.length
    for (const file of Array.from(list).slice(0, Math.max(0, room))) {
      const isPdf = file.type === 'application/pdf'
      const uid = docSeq++
      if (!isPdf && !/^image\//.test(file.type)) {
        setDocs((d) => [...d, { uid, name: file.name, kind: 'image', busy: false, err: t.eFileType }])
        continue
      }
      if (file.size > 25 * 1024 * 1024) {
        setDocs((d) => [...d, { uid, name: file.name, kind: isPdf ? 'pdf' : 'image', busy: false, err: t.eFileBig }])
        continue
      }
      const preview = isPdf ? undefined : URL.createObjectURL(file)
      setDocs((d) => [...d, { uid, name: file.name, kind: isPdf ? 'pdf' : 'image', preview, busy: true }])
      try {
        // photos are scanned automatically: page found + flattened + cleaned (built-in detector, no big download)
        let up = file
        if (!isPdf) {
          const { autoScan } = await import('@/components/scanner/autoScan')
          up = (await autoScan(file)).file
          if (up !== file) setDocs((d) => d.map((x) => (x.uid === uid ? { ...x, preview: URL.createObjectURL(up) } : x)))
        }
        const form = new FormData()
        form.append('file', isPdf ? file : await compressImage(up, false))
        const r = await api<{ id: string; token: string }>('/public/uploads', { form })
        setDocs((d) => d.map((x) => (x.uid === uid ? { ...x, busy: false, id: r.id, token: r.token, original: up !== file ? file : undefined } : x)))
        setErrors(({ attachments: _, ...rest }) => rest)
      } catch (e: any) {
        setDocs((d) => d.map((x) => (x.uid === uid ? { ...x, busy: false, err: e.message } : x)))
      }
    }
  }

  /** Undo the automatic scan: upload the photo exactly as taken (the scanned copy is swept up as an unlinked upload). */
  async function keepOriginal(doc: Doc) {
    if (!doc.original) return
    const file = doc.original
    setDocs((d) => d.map((x) => (x.uid === doc.uid ? { ...x, busy: true, err: undefined } : x)))
    try {
      const form = new FormData()
      form.append('file', await compressImage(file, false))
      const r = await api<{ id: string; token: string }>('/public/uploads', { form })
      setDocs((d) => d.map((x) => (x.uid === doc.uid ? { ...x, busy: false, id: r.id, token: r.token, original: undefined, preview: URL.createObjectURL(file) } : x)))
    } catch (e: any) {
      setDocs((d) => d.map((x) => (x.uid === doc.uid ? { ...x, busy: false, err: e.message } : x)))
    }
  }

  /** every problem with what is filled in so far (nothing is shown yet) */
  function check() {
    const e: Errors = {}
    if (f.name.trim().length < 2) e.name = t.eName
    if (!/^(?:880|0)?1[3-9]\d{8}$/.test(f.phone.replace(/\D/g, ''))) e.phone = t.ePhone
    if (f.ageYears === '' || Number(f.ageYears) > 120) e.ageYears = t.eAge
    if (!f.gender) e.gender = t.eGender
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = t.eEmail
    if (!f.house.trim()) e.house = t.eRequired
    if (!f.flat.trim()) e.flat = t.eRequired
    if (f.road.trim().length < 3) e.road = t.eRoad
    if (!f.serviceCodes.length) e.serviceCodes = t.eService
    if (!f.slot) e.slot = t.eSlot
    if (rxNeeded.length && !docs.some((d) => d.id)) e.attachments = t.eDocs
    return e
  }

  /** bring a field into view — in step mode, on its own step */
  function reveal(field: string) {
    const to = STEP_OF[field] ?? 1
    if (wizard && to !== step) setStep(to)
    setTimeout(() => document.getElementById(`f-${field}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), wizard ? 120 : 0)
  }

  /** show the problems — of one step (Next) or of the whole form (Send) — and go to the first */
  function validate(only?: number) {
    const all = check()
    const e = only ? Object.fromEntries(Object.entries(all).filter(([k]) => (STEP_OF[k] ?? 1) === only)) : all
    setErrors(e)
    const first = Object.keys(e)[0]
    if (first) reveal(first)
    return !first
  }

  function next() {
    setFormErr('')
    if (validate(step)) setStep((x) => Math.min(LAST_STEP, x + 1))
  }

  async function send() {
    setFormErr('')
    if (!validate()) return
    setBusy(true)
    try {
      const r = await api<{ requestNo: string; callWithinMin: number }>('/public/requests', {
        body: {
          ...f,
          ageYears: Number(f.ageYears),
          lat: f.lat ?? undefined,
          lng: f.lng ?? undefined,
          area: f.area || undefined,
          landmark: f.landmark || undefined,
          notes: f.notes || undefined,
          intake: { locationSource: f.lat == null ? 'typed' : addrMeta.source, accuracyM: addrMeta.source === 'gps' ? addrMeta.accuracyM : undefined, autoFields: addrMeta.autoFields },
          attachments: docs.filter((d) => d.id && d.token).map((d) => ({ id: d.id, token: d.token })),
        },
      })
      setDone(r)
      setStep(1)
      if (wizard) toTop()
      else window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e: any) {
      if (e.code === 'PRESCRIPTION_REQUIRED') {
        setErrors({ attachments: t.eDocs })
        setFormErr(e.message)
        reveal('attachments')
      } else if (e.code === 'SLOT_TAKEN') {
        setErrors({ slot: t.eTaken })
        setFormErr(t.eTaken)
        await refresh()
        reveal('slot')
      } else {
        if (e.fields) {
          const fe = Object.fromEntries(Object.entries(e.fields as Errors).map(([k, v]) => [k.split('.')[0], v]))
          setErrors(fe)
          const first = Object.keys(fe)[0]
          if (first && wizard) reveal(first)
        }
        setFormErr(e.message)
      }
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <div className="rounded-2xl bg-white p-6 text-center shadow-card">
        <CheckCircle2 size={56} className="mx-auto text-[#16A34A]" />
        <h2 className="mt-3 text-[22px] font-bold">{t.sent}</h2>
        <div className="mt-1 text-[15px] text-slate-600">{t.yourNo}</div>
        <div className="mt-1 text-[26px] font-bold tracking-wide text-navy">{done.requestNo}</div>
        <p className="mx-auto mt-3 max-w-[420px] text-[15px] leading-[24px] text-slate-600">
          {t.willCall(f.phone, done.callWithinMin || 15, hours)}
          {f.email && ` ${t.emailed}`}
        </p>
        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          {signedIn ? (
            <Link href="/my" className={btnClass('o', 'xl', 'w-full')}>
              {t.ctaMy}
            </Link>
          ) : (
            <a href={telUrl(hotline)} className={btnClass('o', 'xl', 'w-full')}>
              <Phone size={18} /> {t.call} {hotline}
            </a>
          )}
          <button type="button" onClick={() => (setF({ ...blank, ...prefill, date: booking.enabled ? firstOpen(days) : dhakaDay(0) }), setDocs([]), setDone(null), refresh())} className={btnClass('p', 'xl', 'w-full')}>
            {t.another}
          </button>
        </div>
      </div>
    )

  // ---- day + slot data (live booking grid, or the legacy fixed slot list)
  const dayList = booking.enabled ? days.map((d) => ({ date: d.date, open: d.slots.some((s) => s.state === 'open'), closed: d.closed })) : plainDays.map((d) => ({ date: d, open: true, closed: false }))
  const today = dhakaDay(0)
  const tomorrow = dhakaDay(1)
  const selected = days.find((d) => d.date === f.date)
  const slotList = booking.enabled
    ? (selected?.slots ?? []).map((s) => ({ value: s.label, label: `${fmtTime(s.start, lang)} – ${fmtTime(s.end, lang)}`, state: s.state }))
    : legacySlots.map((s) => ({ value: s, label: legacySlot(s, lang), state: 'open' as SlotState }))
  const stateText: Record<SlotState, string> = { open: '', full: t.booked, past: t.unavailable, blocked: t.unavailable, closed: t.closed }

  // ---- ticks: a section turns green once what it needs is filled in correctly
  const live = check()
  const clean = (n: number) => !Object.keys(live).some((k) => (STEP_OF[k] ?? 1) === n)
  const sectionDone = [false, clean(1), clean(2), clean(3), clean(4), docs.some((d) => d.id), !!f.notes.trim()]
  const off = (n: number) => !!wizard && step !== n // step mode: only the current step shows
  const stepNames = [t.sPatient, t.sAddress, t.sService, t.sWhen, t.stDocs]

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault()
        if (wizard && step < LAST_STEP) next()
        else send()
      }}
      noValidate
      className="flex flex-col gap-3.5"
    >
      {wizard?.progress &&
        createPortal(
          <div className="px-4 pb-3.5 pt-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-[15px] font-bold text-navy">{stepNames[step - 1]}</span>
              <span className="flex-none text-[12.5px] font-semibold text-slate-500">{t.stepOf(step, LAST_STEP)}</span>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={LAST_STEP} aria-valuenow={step}>
              {stepNames.map((name, i) => (
                <button key={name} type="button" aria-label={name} disabled={i + 1 > step} onClick={() => setStep(i + 1)} className={cx('h-1.5 rounded-full transition-colors', i + 1 < step ? 'bg-primary' : i + 1 === step ? 'bg-gradient-to-r from-primary to-teal' : 'bg-slate-200')} />
              ))}
            </div>
          </div>,
          wizard.progress,
        )}
      {wizard?.bar &&
        createPortal(
          <div className="flex gap-2.5 p-3">
            {step > 1 && (
              <button type="button" onClick={() => (setFormErr(''), setStep((x) => Math.max(1, x - 1)))} className="flex h-[52px] flex-none items-center gap-1.5 rounded-2xl bg-white px-5 text-[15px] font-bold text-navy ring-1 ring-slate-200 active:bg-slate-50">
                <ArrowLeft size={18} /> {t.back}
              </button>
            )}
            {step < LAST_STEP ? (
              <button type="button" onClick={next} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(0,144,202,.35)] active:bg-primary-700">
                {t.next} <ArrowRight size={18} />
              </button>
            ) : (
              <button type="button" onClick={send} disabled={busy} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-[#12A5B8] text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(0,144,202,.35)] disabled:opacity-70">
                {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />} {busy ? t.sending : t.send}
              </button>
            )}
          </div>,
          wizard.bar,
        )}
      {/* honeypot: hidden from people, irresistible to bots */}
      <input type="text" name="website" value={f.website} onChange={(e) => set('website', e.target.value)} tabIndex={-1} autoComplete="off" className="absolute -left-[9999px] h-0 w-0 opacity-0" aria-hidden />

      <Section n={1} title={t.sPatient} icon={<UserRound size={15} />} done={sectionDone[1]} hidden={off(1)} bare={!!wizard}>
        <Field id="name" label={t.name} required error={errors.name}>
          <Iconed icon={<UserRound size={18} />}>
            <input id="f-name" className={cx(input, 'pl-11')} value={f.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" placeholder={t.namePh} />
          </Iconed>
        </Field>
        <Field id="phone" label={t.phone} required error={errors.phone}>
          <div className="flex gap-2">
            <span className="flex h-12 flex-none items-center gap-2 rounded-lg border-[1.5px] border-slate-300 bg-slate-50 px-3 text-[15px] font-semibold text-slate-700" aria-hidden>
              <Phone size={16} className="text-slate-400" />
              <svg viewBox="0 0 20 12" className="h-3 w-5 rounded-[2px]">
                <rect width="20" height="12" fill="#006A4E" />
                <circle cx="9" cy="6" r="4" fill="#F42A41" />
              </svg>
              +88
            </span>
            <input id="f-phone" className={input} value={f.phone} onChange={(e) => set('phone', e.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" />
          </div>
        </Field>
        <div className="grid grid-cols-[124px_1fr] gap-3">
          <Field id="ageYears" label={t.age} required error={errors.ageYears}>
            <Iconed icon={<CalendarDays size={17} />}>
              <input id="f-ageYears" className={cx(input, 'pl-10')} value={f.ageYears} onChange={(e) => set('ageYears', e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" placeholder={t.agePh} />
            </Iconed>
          </Field>
          <Field id="gender" label={t.gender} error={errors.gender}>
            <div id="f-gender" className="grid h-12 grid-cols-3 gap-2">
              {(
                [
                  ['M', t.male],
                  ['F', t.female],
                  ['O', t.other],
                ] as const
              ).map(([v, l]) => (
                <button key={v} type="button" onClick={() => set('gender', v)} aria-pressed={f.gender === v} className={cx('rounded-lg border-[1.5px] text-[14px] font-semibold transition', f.gender === v ? 'border-primary bg-primary text-white shadow-[0_6px_14px_rgba(0,144,202,.3)]' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100')}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
        </div>
        <Field id="email" label={t.email} hint={t.emailHint} error={errors.email}>
          <input id="f-email" className={input} value={f.email} onChange={(e) => set('email', e.target.value)} type="email" inputMode="email" autoComplete="email" placeholder="name@example.com" />
        </Field>
      </Section>

      <Section n={2} title={t.sAddress} right={<span ref={setLocHost} className="flex min-w-0 flex-none" />} done={sectionDone[2]} hidden={off(2)} bare={!!wizard}>
        <AddressBlock
          locateInto={locHost}
          required={{ road: true, house: true, flat: true }}
          value={{ road: f.road, house: f.house, flat: f.flat, area: f.area, landmark: f.landmark, lat: f.lat, lng: f.lng }}
          onChange={setAddr}
          onMeta={setAddrMeta}
          zones={zones}
          errors={errors}
          autoDetect
          labels={{
            useLocation: t.useLocation,
            locating: t.locating,
            improving: t.improving,
            stop: t.stop,
            located: t.located,
            autoTag: t.autoTag,
            road: t.road,
            roadHint: t.roadHint,
            roadPh: t.roadPh,
            house: t.house,
            housePh: t.housePh,
            flat: t.flat,
            flatPh: t.flatPh,
            area: t.area,
            areaPh: t.areaPh,
            landmark: t.landmark,
            landmarkPh: t.landmarkPh,
            onMap: t.onMap,
            mapHint: t.mapHint,
            pinTap: t.pinTap,
            pinNone: t.pinNone,
            pinSet: t.pinSet,
            myLocation: t.myLocation,
            clearPin: t.clearPin,
            accGood: t.accGood,
            accPoor: t.accPoor,
            accBad: t.accBad,
            reading: t.reading,
            eAddr: t.eAddr,
            findOnMap: t.findOnMap,
            notOnMap: t.notOnMap,
            eLocBlocked: t.eLocBlocked,
            eLocFail: t.eLocFail,
            eLocNone: t.eLocNone,
          }}
        />
      </Section>

      <Section n={3} title={t.sService} sub={t.sServiceSub} done={sectionDone[3]} hidden={off(3)} bare={!!wizard}>
        <div id="f-serviceCodes" className="grid gap-2.5 sm:grid-cols-2">
          {services.map((svc) => {
            const on = f.serviceCodes.includes(svc.code)
            const m = serviceMeta(svc, lang)
            return (
              <button
                key={svc.code}
                type="button"
                onClick={() => set('serviceCodes', on ? f.serviceCodes.filter((c) => c !== svc.code) : [...f.serviceCodes, svc.code])}
                aria-pressed={on}
                className={cx('flex min-h-[64px] items-center gap-3 rounded-xl border-[1.5px] px-3 py-2.5 text-left transition', on ? 'border-primary bg-primary-50/50 shadow-[0_0_0_3px_rgba(0,144,202,.12)]' : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-card')}
              >
                <span className={cx('flex size-11 flex-none items-center justify-center rounded-xl', m.tile)}>
                  <m.icon size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block text-[14px] font-bold leading-snug', on ? 'text-primary-700' : 'text-navy')}>{svc.name}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-slate-500">{m.sub}</span>
                </span>
                {on ? (
                  <span className="flex size-5 flex-none items-center justify-center rounded-full bg-primary text-white">
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : (
                  <ChevronRight size={18} className="flex-none text-slate-400" />
                )}
              </button>
            )
          })}
          {!services.length && <div className="text-[14px] text-slate-500">{t.callUs(hotline)}</div>}
        </div>
        {errors.serviceCodes && <Err>{errors.serviceCodes}</Err>}
      </Section>

      <Section n={4} title={t.sWhen} sub={t.sWhenSub} done={sectionDone[4]} hidden={off(4)} bare={!!wizard}>
        <div className="flex items-start gap-2">
        <div className="-mx-1 flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto px-1 pb-1 no-scrollbar" role="radiogroup" aria-label={t.sWhen}>
          {dayList.map((d) => {
            const on = f.date === d.date
            const top = d.date === today ? t.today : d.date === tomorrow ? t.tomorrow : fmtDay(d.date, lang, { weekday: 'short' })
            const off = !d.open
            return (
              <button
                key={d.date}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => (setF((x) => ({ ...x, date: d.date, slot: '' })), setErrors(({ slot: _, ...r }) => r))}
                className={cx('flex h-[58px] w-[74px] flex-none snap-start flex-col items-center justify-center rounded-xl border-[1.5px] text-[11.5px] leading-tight transition', on ? 'border-primary bg-primary text-white shadow-[0_6px_14px_rgba(0,144,202,.3)]' : off ? 'border-slate-200 bg-slate-50 text-slate-400' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300')}
              >
                <span className="font-semibold">{top}</span>
                <span className={cx('mt-0.5 text-[13px] font-bold', on ? 'text-white' : off ? 'text-slate-400' : 'text-navy')}>{fmtDay(d.date, lang, { day: 'numeric', month: 'short' })}</span>
                {off && <span className={cx('text-[10px] font-semibold', on ? 'text-white/80' : 'text-[#B45309]')}>{d.closed ? t.closed : t.full}</span>}
              </button>
            )
          })}
        </div>
        {/* calendar button: the native date picker, limited to the bookable days */}
        <button type="button" onClick={() => dateInput.current?.showPicker?.()} className="relative flex h-[58px] w-12 flex-none items-center justify-center rounded-xl border-[1.5px] border-slate-200 bg-white text-primary hover:border-slate-300" aria-label={t.pickDate}>
          <CalendarDays size={20} />
          <input
            ref={dateInput}
            type="date"
            tabIndex={-1}
            aria-hidden
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            min={dayList[0]?.date}
            max={dayList[dayList.length - 1]?.date}
            value={f.date}
            onChange={(e) => dayList.some((d) => d.date === e.target.value) && (setF((x) => ({ ...x, date: e.target.value, slot: '' })), setErrors(({ slot: _, ...r }) => r))}
          />
        </button>
        </div>
        <div id="f-slot" className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t.sWhen}>
          {slotList.map((s) => {
            const on = f.slot === s.value
            const open = s.state === 'open'
            return (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!open}
                onClick={() => set('slot', s.value)}
                className={cx('flex h-[56px] flex-col items-center justify-center rounded-xl border-[1.5px] text-[13.5px] font-semibold leading-tight transition', on ? 'border-primary bg-primary-50 text-primary-700 shadow-[0_0_0_3px_rgba(0,144,202,.12)]' : open ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-300' : 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400')}
              >
                <span className={cx(!open && 'line-through decoration-slate-300')}>{s.label}</span>
                <span className={cx('mt-0.5 text-[11px] font-semibold', open ? (on ? 'text-primary-700' : 'text-[#16A34A]') : 'text-slate-400')}>{open ? t.available : stateText[s.state]}</span>
              </button>
            )
          })}
        </div>
        {booking.enabled && selected && !selected.slots.some((s) => s.state === 'open') && <div className="rounded-lg bg-[#FEF3C7] px-3 py-2.5 text-[13.5px] text-[#92400E]">{t.noSlots}</div>}
        {errors.slot && <Err>{errors.slot}</Err>}
        <p className="text-[13px] text-slate-500">{t.confirmByPhone}</p>
      </Section>

      <Section n={5} title={t.sDocs} icon={wizard ? <FileText size={15} /> : undefined} done={sectionDone[5]} hidden={off(5)}>
        <div id="f-attachments" className={cx('rounded-xl border-[1.5px] border-dashed p-3', errors.attachments ? 'border-[#DC2626] bg-[#FEF2F2]' : rxNeeded.length ? 'border-[#F59E0B] bg-[#FFFBEB]' : 'border-slate-300 bg-slate-50')}>
          {rxNeeded.length > 0 && (
            <div className="mb-2 text-[13.5px] font-semibold text-[#B45309]">
              {t.docsRequired} {rxNeeded.map((s) => s.name).join(', ')}
            </div>
          )}
          <p className="text-[12.5px] text-slate-500">{t.docsHint}</p>
          {docs.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2">
              {docs.map((d) => (
                <li key={d.uid} className="flex items-center gap-3 rounded-lg bg-white p-2 ring-1 ring-slate-200">
                  {d.preview ? (
                    <img src={d.preview} alt="" className="size-12 flex-none rounded-md object-cover" />
                  ) : (
                    <span className="flex size-12 flex-none items-center justify-center rounded-md bg-slate-100 text-slate-500">
                      <FileText size={22} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold">{d.name}</span>
                    <span className={cx('block text-[12px]', d.err ? 'text-[#B91C1C]' : d.busy ? 'text-slate-500' : 'text-[#15803D]')}>
                      {d.err ? d.err : d.busy ? t.uploading : d.original ? (lang === 'bn' ? '✓ স্ক্যান করে পরিষ্কার করা হয়েছে' : '✓ Scanned & cleaned up') : '✓'}
                    </span>
                    {d.original && !d.busy && (
                      <button type="button" onClick={() => keepOriginal(d)} className="text-[12px] font-semibold text-primary-700 underline">
                        {lang === 'bn' ? 'আসল ছবি ব্যবহার করুন' : 'Use original photo'}
                      </button>
                    )}
                  </span>
                  {d.busy ? (
                    <Loader2 size={18} className="animate-spin text-slate-400" />
                  ) : (
                    <button type="button" onClick={() => setDocs((x) => x.filter((y) => y.uid !== d.uid))} className="flex size-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-[#B91C1C]" aria-label={t.remove}>
                      <X size={17} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {docs.length < 3 && (
            <label className="mt-3 flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border-[1.5px] border-slate-300 bg-white text-[14.5px] font-semibold text-primary-700 hover:bg-primary-50">
              <ImagePlus size={18} /> {t.addPhoto}
              <input type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
            </label>
          )}
        </div>
        {errors.attachments && <Err>{errors.attachments}</Err>}
      </Section>

      <Section n={6} title={t.sMore} icon={wizard ? <PenLine size={15} /> : undefined} done={sectionDone[6]} hidden={off(5)}>
        <textarea id="f-notes" className="hc-input !text-[16px]" rows={4} maxLength={1000} value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder={t.notesPh} />
      </Section>

      {formErr && (
        <div role="alert" className="flex items-start gap-2 rounded-lg bg-[#FEE2E2] px-3.5 py-3 text-[14px] text-[#B91C1C]">
          <AlertTriangle size={18} className="mt-px flex-none" /> {formErr}
        </div>
      )}
      <p className={cx('text-[12.5px] leading-[20px] text-slate-500', off(5) && 'hidden')}>
        {t.consent1}{' '}
        <Link href="/privacy" className="underline">
          {t.privacy}
        </Link>
        . {t.consent2}
      </p>

      {/* step mode has its own Send in the bottom bar; a hidden submit keeps the keyboard's "Go" working */}
      <button type="submit" disabled={busy} className={wizard ? 'sr-only' : cx(btnClass('p', 'xl', 'w-full !rounded-2xl !text-[16px]'), 'shadow-[0_10px_24px_rgba(0,144,202,.35)]')} tabIndex={wizard ? -1 : undefined} aria-hidden={wizard ? true : undefined}>
        {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />} {busy ? t.sending : t.send}
      </button>
    </form>
  )
}

/** `done`: its number becomes a green tick · `hidden`: another step is showing (stays mounted) · `bare`: step mode —
 *  the step's name is in the progress strip, so the heading only keeps what sits beside it (e.g. "Use my location"). */
function Section({ n, title, sub, icon, right, done, hidden, bare, children }: { n: number; title: string; sub?: string; icon?: ReactNode; right?: ReactNode; done?: boolean; hidden?: boolean; bare?: boolean; children: ReactNode }) {
  return (
    <section className={cx('rounded-2xl bg-white p-4 shadow-[0_6px_24px_rgba(31,56,100,0.07)] ring-1 ring-slate-100 sm:p-5', hidden && 'hidden')}>
      <div className={cx('mb-3.5 flex items-center justify-between gap-3', bare && !right && !sub && 'hidden')}>
        {bare ? (
          <p className="min-w-0 text-[13.5px] text-slate-500">{sub}</p>
        ) : (
          <h2 className="flex min-w-0 items-center gap-3 text-[16px] font-bold text-slate-900">
            <span className={cx('flex flex-none items-center justify-center rounded-full font-bold transition-colors', done ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-primary-50 text-primary-700', sub ? 'size-10 text-[15px]' : 'size-8 text-[13.5px]')}>{done ? <Check size={sub ? 19 : 16} strokeWidth={3} /> : (icon ?? n)}</span>
            <span className="min-w-0">
              <span className="block truncate">{title}</span>
              {sub && <span className="block truncate text-[12.5px] font-normal text-slate-500">{sub}</span>}
            </span>
          </h2>
        )}
        {right}
      </div>
      <div className="flex flex-col gap-3.5">{children}</div>
    </section>
  )
}

function Field({ id, label, hint, error, required, children }: { id: string; label: string; hint?: string; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className={cx(error && '[&_.hc-input]:border-[#DC2626]')}>
      <label htmlFor={`f-${id}`} className="hc-label !text-[13.5px]">
        {label}
        {required && <span className="ml-0.5 text-[#DC2626]">*</span>}
      </label>
      {children}
      {error ? <Err>{error}</Err> : hint && <div className="mt-1 text-[12.5px] text-slate-500">{hint}</div>}
    </div>
  )
}

const Err = ({ children }: { children: ReactNode }) => <div className="mt-1 text-[13px] font-medium text-[#B91C1C]">{children}</div>

/** an input with a grey icon inside its left edge */
const Iconed = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <div className="relative">
    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">{icon}</span>
    {children}
  </div>
)
