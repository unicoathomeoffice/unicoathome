// Tube slip for a sample collection visit — A4 printable page (outside the admin shell): the tubes the tests need in the
// order of draw (coloured graphics), the patient strip, and one cut-out label per tube (name, age/sex, UHID, tube,
// tests, date, a line for the time collected). Anyone who can view the request (web users, the care team) can open it.
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { HomecareRequest, isOid, Patient } from '@/lib/models'
import { loadRequest, withPeople } from '@/lib/services/requests'
import { tubesForRequest } from '@/lib/services/tubes'
import { getSettings } from '@/lib/settings'
import { TubeIcon, TubeRack } from '@/components/tubes/TubeRack'
import { CHECKLIST_PRINT_CSS } from '@/components/checklist/ChecklistSheet'
import { ExportImageButton, PrintPdfButton } from '@/components/report/ReportActions'
import { btnClass } from '@/components/ui'
import { ageGender, date, phone } from '@/lib/format'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isOid(id)) return { title: 'Tube slip' }
  await db()
  const r = await HomecareRequest.findById(id).select('requestNo').lean<any>()
  return { title: { absolute: r ? `Tube_slip_${r.requestNo}` : 'Tube slip' } }
}

export default async function TubeSlipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/print/tubes/${id}`)}`)
  await db()
  if (!isOid(id)) notFound()
  const doc = await loadRequest(id, user).catch(() => notFound())
  const r: any = doc.toObject()
  await withPeople([r])
  const [settings, patient, tubes] = await Promise.all([getSettings(), r.patientId ? Patient.findById(r.patientId).select('uhid').lean<any>() : null, tubesForRequest(r)])
  const ps = r.patientSnapshot ?? {}
  const uhid = patient?.uhid || ps.uhid || ''
  const day = r.scheduledAt ? date(r.scheduledAt) : r.preferred?.date ?? ''
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => p.name).join(', ')
  const web = user.platformAccess.includes('web') && user.client === 'web'
  // one label per tube (two gel tubes = two labels)
  const labels = tubes.needs.flatMap((n) => Array.from({ length: n.count }, (_, k) => ({ n, k })))

  return (
    <div className="min-h-dvh bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{CHECKLIST_PRINT_CSS + '@media print{.cut{border-style:dashed!important}}'}</style>
      <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center gap-2 px-2">
        <Link href={web ? `/requests/${id}` : `/m/visits/${id}`} className={btnClass('o')}>
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="flex-1 text-[13px] text-slate-500">
          {r.requestNo} · {tubes.needs.reduce((a, n) => a + n.count, 0)} tubes / containers · print, or save as PDF before leaving
        </div>
        <ExportImageButton fileName={`Tube_slip_${r.requestNo}`} />
        <PrintPdfButton />
      </div>
      <div className="sheet mx-auto flex min-h-[297mm] w-[210mm] max-w-full flex-col bg-white px-[12mm] py-[11mm] text-[12px] text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,.08),0_0_0_1px_rgba(0,0,0,.06)]">
        <div className="flex items-start justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Unico Hospitals" className="h-9" />
          <div className="text-right">
            <div className="text-[17px] font-bold text-navy">Sample Tubes &amp; Labels</div>
            <div className="text-[11.5px] text-slate-500">{settings.general.department.replace(' · Home Care', '')} Department · {settings.general.hospitalName}</div>
            <div className="text-[11.5px] text-slate-500">Request {r.requestNo}</div>
          </div>
        </div>
        <div className="mb-3 mt-3 h-[3px]" style={{ background: 'linear-gradient(90deg,#0090CA 0 60%,#3AB5A7 60%)' }} />
        <div className="grid grid-cols-4 gap-x-4 gap-y-1.5 rounded-md border border-slate-300 px-3 py-2">
          {[
            ['Patient', ps.name ?? ''],
            ['Age / sex', ageGender(ps.ageYears, ps.gender) || ''],
            ['UHID', uhid],
            ['Phone', ps.phone ? phone(ps.phone) : ''],
            ['Date', day],
            ['Collector', team],
          ].map(([k, v]) => (
            <div key={k} className={k === 'Collector' ? 'col-span-3' : ''}>
              <div className="text-[10px] font-semibold uppercase text-slate-500">{k}</div>
              <div className="font-semibold">{v || ' '}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 text-[11.5px] font-bold uppercase tracking-wide text-slate-700">Tubes to collect · order of draw</div>
        <div className="mt-2">
          <TubeRack needs={tubes.needs} unknown={tubes.unknown} size="print" />
        </div>

        {labels.length > 0 && (
          <>
            <div className="mt-5 text-[11.5px] font-bold uppercase tracking-wide text-slate-700">Labels · cut along the dashes, stick one on each tube at the bedside</div>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {labels.map(({ n, k }) => (
                <div key={`${n.tube.key}-${k}`} className="cut ck-keep flex gap-2.5 rounded-md border-2 border-dashed border-slate-400 p-2">
                  <div className="flex w-[30px] flex-none items-center justify-center">
                    <TubeIcon tube={n.tube} h={58} />
                  </div>
                  <div className="min-w-0 flex-1 leading-[15px]">
                    <div className="truncate text-[12.5px] font-bold">{ps.name}</div>
                    <div className="text-[10.5px]">
                      {[ageGender(ps.ageYears, ps.gender), uhid && `UHID ${uhid}`].filter(Boolean).join(' · ')}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[10.5px] font-bold">
                      <span className="size-2 rounded-full ring-1 ring-black/10" style={{ background: n.tube.cap }} />
                      {n.tube.name}
                      {n.count > 1 ? ` (${k + 1}/${n.count})` : ''}
                    </div>
                    <div className="line-clamp-2 text-[10px] text-slate-600">{n.tests.join(', ')}</div>
                    <div className="mt-1 flex items-end gap-1 text-[10px] text-slate-500">
                      {day} · Time
                      <span className="w-[22mm] border-b border-dotted border-slate-500">&nbsp;</span>
                      Sign
                      <span className="flex-1 border-b border-dotted border-slate-500">&nbsp;</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="mt-auto pt-4 text-[10px] text-slate-400">Check the patient&rsquo;s name and age / UHID before labelling · Invert additive tubes gently, never shake · Keep samples upright; cool box 2–8 °C where marked · Hand over to the lab with the time.</div>
      </div>
    </div>
  )
}
