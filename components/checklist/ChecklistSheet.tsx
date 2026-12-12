// Printable home care visit checklist (A4): the shared sections around each service's form, filled by pen.
// Server-safe — used by /print/checklist/:id (filled header), /print/checklist/blank (empty header) and the
// Settings → Visit checklists preview.
import type { ReactNode } from 'react'
import { cx, time } from '@/lib/format'
import { answerKey, COMMON_ID, type CkAnswers, type CkForm, type CkItem, type CkSection, type CkTick, type CkValue } from '@/lib/checklist-forms'

/** shared sections printed after the service forms (the rest come before them) */
const AFTER = new Set(['before_leaving_the_home', 'handover_at_the_hospital'])

export type SheetVisit = {
  requestNo: string
  patient: string
  ageSex: string
  uhid: string
  phone: string
  address: string
  when: string
  services: string
  team: string
  transport: string
}
/**
 * `fills`: table rows filled in before printing, by item id (the sample form's tubes from the visit's tests).
 * `answers`: the checklist filled on screen ("form.section.item" → value) — printed ticked / written; blank ones stay
 * blank to finish by pen.
 */
export function ChecklistSheet({ forms, common, visit, org, fills, answers }: { forms: CkForm[]; common: CkForm | null; visit?: SheetVisit | null; org: string; fills?: Record<string, string[][]>; answers?: CkAnswers }) {
  const shared = common?.active !== false && forms.some((f) => f.common) ? (common?.sections ?? []) : []
  const before = shared.filter((s) => !AFTER.has(s.id))
  const after = shared.filter((s) => AFTER.has(s.id))
  return (
    <div className="sheet mx-auto flex min-h-[297mm] w-[210mm] max-w-full flex-col bg-white px-[12mm] py-[11mm] text-[12px] leading-[1.35] text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,.08),0_0_0_1px_rgba(0,0,0,.06)]">
      <div className="flex items-start justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Unico Hospitals" className="h-9" />
        <div className="text-right">
          <div className="text-[17px] font-bold text-navy">Home Care Visit Checklist</div>
          <div className="text-[11.5px] text-slate-500">{org}</div>
          <div className="text-[11.5px] text-slate-500">{visit ? `Request ${visit.requestNo}` : 'Request no. ____________'}</div>
        </div>
      </div>
      <div className="mb-3 mt-3 h-[3px]" style={{ background: 'linear-gradient(90deg,#0090CA 0 60%,#3AB5A7 60%)' }} />

      <VisitBox visit={visit} forms={forms} />

      <div className="mt-3 flex flex-col gap-2.5">
        {before.map((s) => (
          <Section key={`c-${s.id}`} s={s} fills={fills} answers={answers} formId={COMMON_ID} />
        ))}
        {forms.map((f) => (
          <div key={f.id} className="flex flex-col gap-2.5">
            <div className="ck-keep mt-1 rounded-md bg-navy px-3 py-1.5 text-[13px] font-bold uppercase tracking-wide text-white print:bg-navy">{f.name}</div>
            {f.sections.map((s) => (
              <Section key={`${f.id}-${s.id}`} s={s} fills={fills} answers={answers} formId={f.id} />
            ))}
          </div>
        ))}
        {after.map((s) => (
          <Section key={`c-${s.id}`} s={s} fills={fills} answers={answers} formId={COMMON_ID} />
        ))}
        <div className="ck-keep rounded-md border border-slate-300 p-2.5">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">Remarks</div>
          <Lines n={3} />
        </div>
        <Signatures />
      </div>
      <div className="mt-auto pt-3 text-[10px] text-slate-400">★ = must be done · Tick ☐ when done · Write N.A. where an item does not apply · Enter the same on the app when back online.</div>
    </div>
  )
}

function VisitBox({ visit, forms }: { visit?: SheetVisit | null; forms: CkForm[] }) {
  const rows: [string, string][] = visit
    ? [
        ['Patient', visit.patient],
        ['Age / sex', visit.ageSex],
        ['UHID', visit.uhid],
        ['Phone', visit.phone],
        ['Date & time', visit.when],
        ['Service', visit.services],
        ['Team', visit.team],
        ['Transport', visit.transport],
      ]
    : [
        ['Patient', ''],
        ['Age / sex', ''],
        ['UHID', ''],
        ['Phone', ''],
        ['Date & time', ''],
        ['Service', forms.map((f) => f.name).join(', ')],
        ['Team', ''],
        ['Transport', ''],
      ]
  return (
    <div className="ck-keep rounded-md border border-slate-300">
      <div className="grid grid-cols-2">
        {rows.map(([k, v], i) => (
          <div key={k} className={cx('flex min-h-[26px] items-end gap-2 border-slate-200 px-2.5 py-1', i % 2 === 0 && 'border-r', i < rows.length - 2 && 'border-b')}>
            <span className="w-[74px] flex-none text-[10.5px] font-semibold uppercase text-slate-500">{k}</span>
            <span className={cx('min-w-0 flex-1 font-medium', !v && 'border-b border-dotted border-slate-400')}>{v || ' '}</span>
          </div>
        ))}
      </div>
      <div className="flex min-h-[26px] items-end gap-2 border-t border-slate-200 px-2.5 py-1">
        <span className="w-[74px] flex-none text-[10.5px] font-semibold uppercase text-slate-500">Address</span>
        <span className={cx('min-w-0 flex-1 font-medium', !visit?.address && 'border-b border-dotted border-slate-400')}>{visit?.address || ' '}</span>
      </div>
    </div>
  )
}

function Section({ s, extra, fills, answers, formId }: { s: CkSection; extra?: ReactNode; fills?: Record<string, string[][]>; answers?: CkAnswers; formId?: string }) {
  if (!s.items.length && !extra) return null
  // a long section may break across pages (between items); short ones stay whole
  const long = s.items.some((i) => i.kind === 'table') && s.items.length > 4
  return (
    <div className={cx(!long && 'ck-keep', 'rounded-md border border-slate-300')}>
      <div className="border-b border-slate-300 bg-slate-100 px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-wide text-slate-700 print:bg-slate-100">{s.title}</div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 px-2.5 py-1.5">
        {s.items.map((i) => (
          <Item key={i.id} i={i} fill={tableOf(answers?.[answerKey(formId ?? '', s.id, i.id)]) ?? fills?.[i.id]} v={answers?.[answerKey(formId ?? '', s.id, i.id)]} />
        ))}
      </div>
      {extra}
    </div>
  )
}

const Box = ({ on = false }: { on?: boolean }) => (
  <span className="relative mt-[1px] inline-flex size-[12px] flex-none items-center justify-center rounded-[2px] border-[1.5px] border-slate-700 text-[11px] font-black leading-none text-[#15803D]">{on ? '✓' : ''}</span>
)
const tableOf = (v: CkValue | undefined) => (Array.isArray(v) && v.some((row) => row.some((c) => String(c ?? '').trim())) ? (v as string[][]) : undefined)
const initials = (n?: string) => (n ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

function Item({ i, fill, v }: { i: CkItem; fill?: string[][]; v?: CkValue }) {
  const label = (
    <span className={cx(i.critical && 'font-bold')}>
      {i.critical && <span className="mr-0.5 text-[#B91C1C]">★</span>}
      {i.label}
      {i.hint && <span className="font-normal text-slate-500"> ({i.hint})</span>}
    </span>
  )
  if (i.kind === 'info')
    return (
      <div className={cx('col-span-2 rounded-md px-2.5 py-1.5 text-[11px] leading-[15px]', i.critical ? 'bg-[#FEF2F2] font-semibold text-[#991B1B] ring-1 ring-[#FCA5A5]' : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200')}>
        {i.critical && <span className="mr-1">⚠</span>}
        {i.label}
      </div>
    )
  if (i.kind === 'table') {
    const cols = i.cols?.length ? i.cols : ['', '']
    return (
      <div className="col-span-2">
        <table className="w-full table-fixed border-collapse text-[10.5px]">
          <thead>
            <tr>
              {cols.map((c, k) => (
                <th key={k} className="border border-slate-400 bg-slate-50 px-1 py-0.5 text-left font-semibold text-slate-600 print:bg-slate-50">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(i.rows ?? 3, (fill?.length ?? 0) + 1) }, (_, r) => (
              <tr key={r}>
                {cols.map((_, k) => (
                  <td key={k} className="h-[22px] border border-slate-400 px-1 text-[10.5px] font-medium">
                    {fill?.[r]?.[k] ?? ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (i.kind === 'choice') {
    const opts = i.options ?? []
    const wide = i.label.length + opts.join('').length + opts.length * 4 > 46
    return (
      <div className={cx('flex flex-wrap items-start gap-x-2.5 gap-y-0.5', wide && 'col-span-2')}>
        <span className="flex-none">{label}:</span>
        {opts.map((o) => (
          <span key={o} className={cx('flex flex-none items-center gap-1 text-[11.5px]', v === o && 'font-bold')}>
            <Box on={v === o} /> {o}
          </span>
        ))}
      </div>
    )
  }
  if (i.kind === 'yesno')
    return (
      <div className={cx('flex items-start gap-2', i.label.length > 34 && 'col-span-2')}>
        <span className="min-w-0 flex-1">{label}</span>
        {(
          [
            ['yes', 'Yes'],
            ['no', 'No'],
            ['na', 'N.A.'],
          ] as const
        ).map(([k, o]) => (
          <span key={o} className={cx('flex flex-none items-center gap-1 text-[11px]', v === k && 'font-bold')}>
            <Box on={v === k} /> {o}
          </span>
        ))}
      </div>
    )
  if (i.kind === 'text')
    return (
      <div className="flex items-end gap-1.5">
        <span className="flex-none">{label}:</span>
        <span className="min-w-[30px] flex-1 border-b border-dotted border-slate-500 font-semibold text-[#0B3B6F]">{typeof v === 'string' && v.trim() ? v : ' '}</span>
        {i.unit && <span className="flex-none text-[11px] text-slate-600">{i.unit}</span>}
      </div>
    )
  return (
    <div className="flex items-start gap-1.5">
      <Box on={!!(v as CkTick | undefined)?.done} />
      <span>
        {label}
        {(v as CkTick | undefined)?.done && (v as CkTick).at && (
          <span className="ml-1 text-[9.5px] font-semibold text-[#15803D]">
            {time((v as CkTick).at!)}
            {(v as CkTick).by ? ` ${initials((v as CkTick).by)}` : ''}
          </span>
        )}
      </span>
    </div>
  )
}

function Lines({ n }: { n: number }) {
  return (
    <div className="flex flex-col gap-[14px] pt-2">
      {Array.from({ length: n }, (_, k) => (
        <div key={k} className="border-b border-dotted border-slate-400" />
      ))}
    </div>
  )
}

function Signatures() {
  const Sig = ({ title, rows }: { title: string; rows: string[] }) => (
    <div className="flex-1 rounded-md border border-slate-300 p-2.5">
      <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">{title}</div>
      {rows.map((r) => (
        <div key={r} className="flex items-end gap-2 pt-3">
          <span className="w-[78px] flex-none text-[11px] text-slate-500">{r}</span>
          <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
        </div>
      ))}
    </div>
  )
  return (
    <div className="ck-keep flex gap-3">
      <Sig title="Staff" rows={['Name', 'Signature', 'Time in / out']} />
      <Sig title="Patient / guardian" rows={['Name', 'Relation', 'Signature']} />
    </div>
  )
}

/**
 * Blank prescription page (A4) for a doctor's home visit: letterhead, the patient's details (filled when printed from a
 * visit), a narrow column for complaints / examination / diagnosis / tests, and a large ℞ area to write by pen.
 */
export function RxSheet({ visit, doctor, org, contact }: { visit?: SheetVisit | null; doctor?: { name: string; designation?: string } | null; org: string; contact?: string }) {
  const Fill = ({ k, v, className }: { k: string; v?: string; className?: string }) => (
    <div className={cx('flex min-w-0 items-end gap-1.5', className)}>
      <span className="flex-none text-[10.5px] font-semibold uppercase text-slate-500">{k}</span>
      <span className={cx('min-w-0 flex-1 truncate font-medium', !v && 'border-b border-dotted border-slate-400')}>{v || ' '}</span>
    </div>
  )
  const Head = ({ children }: { children: ReactNode }) => <div className="text-[11px] font-bold uppercase tracking-wide text-navy">{children}</div>
  return (
    <div className="sheet rx-sheet mx-auto flex h-[297mm] w-[210mm] max-w-full flex-col bg-white px-[12mm] py-[11mm] text-[12px] leading-[1.35] text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,.08),0_0_0_1px_rgba(0,0,0,.06)]">
      <div className="flex items-start justify-between gap-6">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Unico Hospitals" className="h-10" />
          <div className="mt-1 text-[11px] text-slate-500">{org}</div>
          <div className="text-[11px] font-semibold text-teal">Unico @ Home · Home Care</div>
        </div>
        <div className="w-[78mm] text-right">
          {doctor?.name ? (
            <>
              <div className="text-[15px] font-bold text-navy">{doctor.name}</div>
              {doctor.designation && <div className="text-[11.5px] text-slate-600">{doctor.designation}</div>}
            </>
          ) : (
            <div className="flex items-end gap-1.5">
              <span className="text-[13px] font-bold text-navy">Dr.</span>
              <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
            </div>
          )}
          <div className="mt-1.5 flex items-end gap-1.5 text-[11px] text-slate-500">
            <span>Qualification</span>
            <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
          </div>
          <div className="mt-1.5 flex items-end gap-1.5 text-[11px] text-slate-500">
            <span>BMDC Reg. No.</span>
            <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
          </div>
        </div>
      </div>
      <div className="mb-2.5 mt-3 h-[3px]" style={{ background: 'linear-gradient(90deg,#0090CA 0 60%,#3AB5A7 60%)' }} />

      <div className="grid grid-cols-[1.6fr_1fr_1fr] gap-x-4 gap-y-2 rounded-md border border-slate-300 px-2.5 py-2">
        <Fill k="Name" v={visit?.patient} />
        <Fill k="Age / sex" v={visit?.ageSex} />
        <Fill k="Date" v={visit?.when.split(' · ')[0]} />
        <Fill k="UHID" v={visit?.uhid} />
        <Fill k="Phone" v={visit?.phone} />
        <Fill k="Weight" v="" />
        <Fill k="Address" v={visit?.address} className="col-span-3" />
      </div>

      <div className="mt-3 flex min-h-0 flex-1">
        <div className="flex w-[34%] flex-none flex-col gap-2 border-r-2 border-slate-300 pr-3">
          <div className="flex-[1.2]">
            <Head>Chief complaints</Head>
          </div>
          <div className="flex-none">
            <Head>On examination</Head>
            <div className="mt-1 flex flex-col gap-2.5 text-[11px] text-slate-600">
              {[
                ['BP', 'mmHg'],
                ['Pulse', '/min'],
                ['Temp', '°F'],
                ['SpO₂', '%'],
                ['RBS', 'mmol/L'],
                ['Resp. rate', '/min'],
              ].map(([k, u]) => (
                <div key={k} className="flex items-end gap-1.5">
                  <span className="w-[58px] flex-none">{k}</span>
                  <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
                  <span className="flex-none text-[10px]">{u}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 text-[11px] text-slate-600">Other findings</div>
          </div>
          <div className="flex-1" />
          <div className="flex-1">
            <Head>Diagnosis</Head>
          </div>
          <div className="flex-1">
            <Head>Investigations</Head>
          </div>
          <div className="flex-[0.8]">
            <Head>Allergies</Head>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col pl-4">
          <div className="font-serif text-[34px] font-bold leading-none text-navy">℞</div>
          <div className="flex-1" />
          <div className="border-t border-slate-200 pt-2">
            <Head>Advice</Head>
            <Lines n={3} />
          </div>
          <div className="mt-3 flex items-end gap-1.5 text-[11.5px]">
            <span className="font-bold uppercase tracking-wide text-navy">Follow-up</span>
            <span className="text-slate-600">after</span>
            <span className="w-[40px] border-b border-dotted border-slate-400">&nbsp;</span>
            <span className="text-slate-600">days · on</span>
            <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
          </div>
          <div className="mt-8 flex justify-end">
            <div className="w-[62mm] border-t border-slate-500 pt-1 text-center text-[11px] text-slate-600">Doctor&rsquo;s signature &amp; seal</div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t-2 border-primary pt-1.5 text-[10.5px] text-slate-500">
        <span>{visit ? `Home visit · Request ${visit.requestNo}` : 'Home visit · Request no. ________'}</span>
        <span>{contact ? `Home care hotline ${contact}` : ''}</span>
      </div>
    </div>
  )
}

/** Print rules for the checklist pages (A4, no shadow, sections kept whole, colours kept). */
export const CHECKLIST_PRINT_CSS = `@page { size: A4; margin: 8mm 0 } @media print { html, body { background: #fff } .sheet { box-shadow: none !important; margin: 0 !important; min-height: 0 !important; padding-top: 0 !important } .rx-sheet { height: 279mm !important; padding-bottom: 0 !important; overflow: hidden } .ck-keep { break-inside: avoid } .sheet + .sheet { break-before: page } * { -webkit-print-color-adjust: exact; print-color-adjust: exact } }`
