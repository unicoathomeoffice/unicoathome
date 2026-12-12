// Home care visit checklist for one visit — A4 printable page (outside the admin shell). The header is filled from the
// visit (patient, address, time, team); answers filled on screen print ticked / written, the rest stay blank to fill by pen, so the team can work
// offline. Anyone who can view the request (web users, the care team) can open it.
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { HomecareRequest, isOid, Patient, ServiceType } from '@/lib/models'
import { loadRequest, withPeople } from '@/lib/services/requests'
import { tubesForRequest } from '@/lib/services/tubes'
import { getSettings } from '@/lib/settings'
import { COMMON_ID, formsFor, mergeForms } from '@/lib/checklist-forms'
import { ChecklistSheet, CHECKLIST_PRINT_CSS, RxSheet, type SheetVisit } from '@/components/checklist/ChecklistSheet'
import { ExportImageButton, PrintPdfButton } from '@/components/report/ReportActions'
import { btnClass } from '@/components/ui'
import { addressLine, ageGender, clock, date, phone, time } from '@/lib/format'
import { TRANSPORT_MODE_LABEL } from '@/lib/constants'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isOid(id)) return { title: 'Visit checklist' }
  await db()
  const r = await HomecareRequest.findById(id).select('requestNo').lean<any>()
  return { title: { absolute: r ? `Visit_checklist_${r.requestNo}` : 'Visit checklist' } }
}

export default async function VisitChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/print/checklist/${id}`)}`)
  await db()
  if (!isOid(id)) notFound()
  const doc = await loadRequest(id, user).catch(() => notFound())
  const r: any = doc.toObject()
  await withPeople([r])

  const codes = (r.services ?? []).map((s: any) => s.code).filter(Boolean)
  const [settings, types, patient] = await Promise.all([
    getSettings(),
    ServiceType.find({ code: { $in: codes } }).select('code category').lean<any[]>(),
    r.patientId ? Patient.findById(r.patientId).select('uhid address').lean<any>() : null,
  ])
  const all = mergeForms(settings.checklistForms)
  const forms = formsFor(
    all,
    (r.services ?? []).map((s: any) => ({ code: s.code, category: types.find((t) => t.code === s.code)?.category ?? (s.code === 'OTHER' ? 'Other' : null) })),
  )
  const common = all.find((f) => f.id === COMMON_ID) ?? null

  const ps = r.patientSnapshot ?? {}
  const a = patient?.address ?? {}
  const address = [addressLine(a.full ? '' : ps.address, a), a.landmark ? `near ${a.landmark}` : ''].filter(Boolean).join(', ')
  const start = r.scheduledAt ? new Date(r.scheduledAt) : null
  const raw = String(r.slot ?? r.preferred?.slot ?? '')
  const slot = /\d\s*[–-]\s*\d/.test(raw) ? clock(raw) : start ? `${time(start)} – ${time(new Date(start.getTime() + (Number(r.expectedDurationMin) || 45) * 60_000))}` : clock(raw)
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])]
    .filter(Boolean)
    .map((p: any) => `${p.name}${p.designation ? ` (${p.designation})` : ''}`)
    .join(', ')
  const visit: SheetVisit = {
    requestNo: r.requestNo,
    patient: ps.name ?? '',
    ageSex: ageGender(ps.ageYears, ps.gender) || '',
    uhid: patient?.uhid || ps.uhid || '',
    phone: ps.phone ? phone(ps.phone) : '',
    address,
    when: [start ? date(start) : r.preferred?.date ?? '', slot].filter(Boolean).join(' · '),
    services: (r.services ?? []).map((s: any) => s.name).join(', '),
    team,
    transport: r.transport?.mode ? [TRANSPORT_MODE_LABEL[r.transport.mode as 'UNICO_CAR'], r.vehicle?.name, r.driver?.name].filter(Boolean).join(' · ') : r.transport?.needed ? 'Unico car requested' : 'Own',
  }
  // blank prescription page (forms with rx on): the team's doctor on the letterhead
  const rx = forms.some((f) => f.rx)
  // the sample form's "Tubes / containers" table, filled from the visit's tests (lib/tubes.ts)
  const tubeInfo = forms.some((f) => f.sections.some((s) => s.items.some((i) => i.id === 'tubes_containers'))) ? await tubesForRequest(r) : null
  const tubeRows = (tubeInfo?.needs ?? []).map((n) => [n.tube.name, n.tests.join(', '), String(n.count), ''])
  const doc_ = [r.primaryStaff, ...(r.secondaryStaff ?? [])].find((p: any) => p && (p.role === 'DOCTOR' || /^dr\b|doctor|consultant|medical officer|physician|\bmo\b/i.test(`${p.name} ${p.designation ?? ''}`)))
  const doctor = doc_ ? { name: /^dr\b/i.test(doc_.name) ? doc_.name : `Dr. ${doc_.name}`, designation: doc_.designation } : null
  const org = `${settings.general.department.replace(' · Home Care', '')} Department · ${settings.general.hospitalName}`
  const web = user.platformAccess.includes('web') && user.client === 'web'

  return (
    <div className="min-h-dvh bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{CHECKLIST_PRINT_CSS}</style>
      <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center gap-2 px-2">
        <Link href={web ? `/requests/${id}` : `/m/visits/${id}`} className={btnClass('o')}>
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="flex-1 text-[13px] text-slate-500">
          {r.requestNo} · {forms.map((f) => f.name).join(', ')} · print or save as PDF to use offline
        </div>
        <ExportImageButton fileName={`Visit_checklist_${r.requestNo}`} />
        <PrintPdfButton />
      </div>
      <div className="flex flex-col gap-6 print:gap-0">
        <ChecklistSheet forms={forms} common={common} visit={visit} org={org} fills={tubeRows.length ? { tubes_containers: tubeRows } : undefined} answers={r.checklistAnswers?.answers ?? undefined} />
        {rx && <RxSheet visit={visit} doctor={doctor} org={org} contact={settings.general.hospitalPhone} />}
      </div>
    </div>
  )
}
