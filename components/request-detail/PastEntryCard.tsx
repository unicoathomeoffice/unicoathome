import Link from 'next/link'
import { Check, ChevronRight, History } from 'lucide-react'
import { cx, date as fmtDate, dateTime } from '@/lib/format'

/** A visit entered after it happened (lib/services/past-visit.ts): who entered it and why, and what is still to
 *  fill in so nothing is missed — vitals, notes, checklist, the checklist forms, report and bill — then close. */
export function PastEntryCard({ r, base, focus = false }: { r: any; base: string; focus?: boolean }) {
  const e = r.entry ?? {}
  const v = r.visit ?? {}
  const must = (v.checklist ?? []).filter((c: any) => c.mandatory)
  const ticked = must.filter((c: any) => c.done).length
  const forms = Object.keys(r.checklistAnswers?.answers ?? {}).length
  const billed = (r.billing?.invoices ?? []).length > 0 || r.billing?.billAmount != null
  const afterReq = (v.afterChecklist ?? []).filter((c: any) => c.mandatory)
  const afterDone = afterReq.filter((c: any) => c.done).length
  const items: { label: string; done: boolean; note: string; href: string }[] = [
    { label: 'Vitals', done: !!v.vitals?.recordedAt, note: v.vitals?.recordedAt ? 'Recorded' : 'Not recorded', href: `${base}?tab=visit` },
    { label: 'Notes', done: !!(v.notes?.clinical || v.notes?.nursing || v.remarks), note: v.notes?.clinical || v.notes?.nursing || v.remarks ? 'Written' : 'Clinical / nursing notes', href: `${base}?tab=visit` },
    ...(must.length ? [{ label: 'Visit checklist', done: ticked === must.length, note: `${ticked} of ${must.length} must-do ticked`, href: `${base}?tab=visit` }] : []),
    { label: 'Checklist forms', done: forms > 0, note: forms ? `${forms} answered` : 'The printed forms, filled on screen', href: `${base}?tab=checklist` },
    { label: 'Visit report', done: r.report?.status === 'FINAL' || !!r.report?.savedAt, note: r.report?.status === 'FINAL' ? 'Final' : r.report?.savedAt ? 'Draft saved' : 'Not written', href: `/requests/${String(r._id ?? r.id)}/report` },
    { label: 'Bill / payment', done: billed, note: billed ? 'Entered' : 'From H360 or typed in', href: `${base}?tab=invoice` },
    // required before closing (e.g. samples handed to the lab) — in Visit wrap-up, and in the Close visit dialog
    ...(afterReq.length ? [{ label: 'After return to hospital', done: afterDone === afterReq.length, note: afterReq.map((c: any) => c.label).join(', '), href: base }] : []),
  ]
  const left = items.filter((i) => !i.done).length
  return (
    <section className={cx('rounded-card bg-white p-4 shadow-card ring-1', focus ? 'ring-2 ring-[#F59E0B]' : 'ring-[#FDE68A]')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-2.5 py-1 text-[12px] font-bold text-[#B45309]">
          <History size={14} /> Past entry
        </span>
        <span className="text-[13px] text-slate-600">
          Visit on <b>{fmtDate(r.scheduledAt)}</b>, entered {e.at ? dateTime(e.at) : ''} by {e.byName ?? 'an admin'}
          {e.reason ? ` · ${e.reason}` : ''}
        </span>
        <span className={cx('ml-auto text-[12.5px] font-semibold', left ? 'text-[#B45309]' : 'text-[#15803D]')}>{left ? `${left} still to fill` : 'All filled · close the visit'}</span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((i) => (
          <Link key={i.label} href={i.href} className={cx('flex items-center gap-2.5 rounded-lg px-3 py-2.5 ring-1 transition', i.done ? 'bg-[#F0FDF4] ring-[#BBF7D0]' : 'bg-white ring-slate-200 hover:ring-[#F59E0B]')}>
            <span className={cx('flex size-6 flex-none items-center justify-center rounded-full', i.done ? 'bg-[#16A34A] text-white' : 'border-2 border-slate-300')}>{i.done && <Check size={14} strokeWidth={3} />}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-slate-800">{i.label}</span>
              <span className="block truncate text-[12px] text-slate-500">{i.note}</span>
            </span>
            <ChevronRight size={15} className="flex-none text-slate-400" />
          </Link>
        ))}
      </div>
      <div className="mt-2.5 text-[12px] text-slate-500">Nothing was sent to the patient or the team. Times you enter here use the visit day. When everything is in, close the visit as usual.</div>
    </section>
  )
}
