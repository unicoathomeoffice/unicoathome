// Printable home care visit checklist (A4): the shared sections around each service's form, filled by pen.
// Server-safe — used by /print/checklist/:id (filled header), /print/checklist/blank (empty header) and the
// Settings → Visit checklists preview.
import type { ReactNode } from 'react'
import { cx } from '@/lib/format'
import type { CkForm, CkItem, CkSection } from '@/lib/checklist-forms'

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
export type BagRow = { name: string; unit?: string; recommendedQty?: number; minQty?: number }

export function ChecklistSheet({ forms, common, visit, bag, org }: { forms: CkForm[]; common: CkForm | null; visit?: SheetVisit | null; bag?: BagRow[]; org: string }) {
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
          <Section key={`c-${s.id}`} s={s} extra={s.id === 'before_leaving_the_hospital' && bag?.length ? <Bag rows={bag} /> : null} />
        ))}
        {forms.map((f) => (
          <div key={f.id} className="flex flex-col gap-2.5">
            <div className="ck-keep mt-1 rounded-md bg-navy px-3 py-1.5 text-[13px] font-bold uppercase tracking-wide text-white print:bg-navy">{f.name}</div>
            {f.sections.map((s) => (
              <Section key={`${f.id}-${s.id}`} s={s} />
            ))}
          </div>
        ))}
        {after.map((s) => (
          <Section key={`c-${s.id}`} s={s} />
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

function Section({ s, extra }: { s: CkSection; extra?: ReactNode }) {
  if (!s.items.length && !extra) return null
  return (
    <div className="ck-keep rounded-md border border-slate-300">
      <div className="border-b border-slate-300 bg-slate-100 px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-wide text-slate-700 print:bg-slate-100">{s.title}</div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 px-2.5 py-1.5">
        {s.items.map((i) => (
          <Item key={i.id} i={i} />
        ))}
      </div>
      {extra}
    </div>
  )
}

const Box = () => <span className="mt-[1px] inline-block size-[12px] flex-none rounded-[2px] border-[1.5px] border-slate-700" />

function Item({ i }: { i: CkItem }) {
  const label = (
    <span className={cx(i.critical && 'font-bold')}>
      {i.critical && <span className="mr-0.5 text-[#B91C1C]">★</span>}
      {i.label}
      {i.hint && <span className="font-normal text-slate-500"> ({i.hint})</span>}
    </span>
  )
  if (i.kind === 'yesno')
    return (
      <div className="col-span-2 flex items-start gap-2">
        <span className="min-w-0 flex-1">{label}</span>
        {['Yes', 'No', 'N.A.'].map((o) => (
          <span key={o} className="flex flex-none items-center gap-1 text-[11px]">
            <Box /> {o}
          </span>
        ))}
      </div>
    )
  if (i.kind === 'text')
    return (
      <div className="flex items-end gap-1.5">
        <span className="flex-none">{label}:</span>
        <span className="min-w-[30px] flex-1 border-b border-dotted border-slate-500">&nbsp;</span>
        {i.unit && <span className="flex-none text-[11px] text-slate-600">{i.unit}</span>}
      </div>
    )
  return (
    <div className="flex items-start gap-1.5">
      <Box />
      {label}
    </div>
  )
}

function Bag({ rows }: { rows: BagRow[] }) {
  return (
    <div className="border-t border-slate-300 px-2.5 py-1.5">
      <div className="mb-1 text-[10.5px] font-semibold uppercase text-slate-500">Bag list for this visit</div>
      <table className="w-full text-[11px]">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="py-0.5 font-semibold">Item</th>
            <th className="w-[70px] font-semibold">Take</th>
            <th className="w-[70px] font-semibold">Must take</th>
            <th className="w-[60px] font-semibold">Packed</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b, k) => (
            <tr key={k} className="border-t border-slate-100">
              <td className="py-0.5">{b.name}</td>
              <td>
                {b.recommendedQty ?? 1} {b.unit ?? ''}
              </td>
              <td>{b.minQty ? `${b.minQty} ${b.unit ?? ''}` : '—'}</td>
              <td>
                <Box />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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

/** Print rules for the checklist pages (A4, no shadow, sections kept whole, colours kept). */
export const CHECKLIST_PRINT_CSS = `@page { size: A4; margin: 8mm 0 } @media print { html, body { background: #fff } .sheet { box-shadow: none !important; margin: 0 !important; min-height: 0 !important; padding-top: 0 !important } .ck-keep { break-inside: avoid } .sheet + .sheet { break-before: page } * { -webkit-print-color-adjust: exact; print-color-adjust: exact } }`
