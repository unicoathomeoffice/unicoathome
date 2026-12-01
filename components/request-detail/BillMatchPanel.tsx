'use client'
// Invoice tab: does the visit list what the hospital bill lists? The bill is the truth — a bill added to the visit
// replaces the visit's tests by itself; this panel shows that (with Undo), or what still differs and one button to fix it.
// The comparison comes from the server with the page (no extra call).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Loader2, Undo2, Wand2 } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx, taka } from '@/lib/format'

export type BillMatchResult = { lines: number; billedOnly: { name: string; rate?: number; invoiceNo?: string }[]; requestedOnly: string[]; typedOnly: string[]; ok: boolean }
export type BillMatchSync = { at: string; auto: boolean; invoiceNos: string[] } | null

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })

export function BillMatchPanel({ requestId, canEdit, match: m, sync, off, invoiceNos }: { requestId: string; canEdit: boolean; match: BillMatchResult; sync: BillMatchSync; /** Undo was pressed: no automatic match on this visit */ off: boolean; invoiceNos: string[] }) {
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<'replace' | 'undo' | 'lines' | null>(null)
  const [pick, setPick] = useState(false)
  const [add, setAdd] = useState<string[]>(() => m.billedOnly.map((l) => l.name))
  const [remove, setRemove] = useState<string[]>([])
  if (!m.lines) return null
  const nos = (sync?.invoiceNos?.length ? sync.invoiceNos : invoiceNos).join(', ')
  const toggle = (list: string[], set: (v: string[]) => void, n: string) => set(list.includes(n) ? list.filter((x) => x !== n) : [...list, n])

  async function run(kind: 'replace' | 'undo' | 'lines') {
    if (kind === 'undo' && !window.confirm('Go back to the list from before the bill?\n\nThe visit will show the earlier tests and typed service again, and this visit will no longer follow the bill by itself.')) return
    setBusy(kind)
    try {
      const r = await api<{ added: string[]; removed: string[]; refreshed: number }>(`/requests/${requestId}/bills/match`, { body: kind === 'lines' ? { add, remove } : { mode: kind } })
      const parts = [r.added.length ? `added ${r.added.length}` : '', r.removed.length ? `took off ${r.removed.length}` : '', r.refreshed ? `${r.refreshed} waiting WhatsApp message${r.refreshed === 1 ? '' : 's'} updated` : ''].filter(Boolean)
      toast(kind === 'undo' ? 'Back to the earlier list' : parts.length ? `Visit updated from the bill · ${parts.join(' · ')}` : 'Nothing to change', 'ok')
      setPick(false)
      router.refresh()
    } catch (e: any) {
      toast(e?.message ?? 'Could not update the visit', 'err')
    } finally {
      setBusy(null)
    }
  }

  if (m.ok)
    return (
      <section className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-card border border-[#BBF7D0] bg-[#F0FDF4] px-5 py-3 text-[13.5px] text-[#166534]">
        <CheckCircle2 size={18} className="flex-none" />
        <span className="min-w-0 flex-1">
          <b>The visit matches bill {nos}.</b>{' '}
          {sync ? `Tests ${sync.auto ? 'updated automatically' : 'updated'} from the bill · ${when(sync.at)}` : 'Every billed test is on the visit.'}
        </span>
        {sync && canEdit && (
          <button type="button" disabled={!!busy} onClick={() => run('undo')} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#86EFAC] bg-white px-3 text-[12.5px] font-semibold text-[#166534] hover:bg-[#F0FDF4] disabled:opacity-60">
            {busy === 'undo' ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />} Undo
          </button>
        )}
      </section>
    )

  const gone = [...m.requestedOnly, ...m.typedOnly]
  return (
    <section className="rounded-card border border-[#FCD34D] bg-[#FFFBEB] p-5 shadow-card">
      <div className="flex flex-wrap items-start gap-3">
        <AlertTriangle size={20} className="mt-0.5 flex-none text-[#B45309]" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-[#92400E]">The visit does not match bill {nos}</h2>
          <p className="mt-0.5 text-[12.5px] text-[#B45309]">
            The bill is what the patient pays for. One click makes the visit list the same tests — Overview, the live bill, the group message and the WhatsApp messages still waiting all follow.
            {off && ' Automatic matching is off for this visit (Undo was pressed).'}
          </p>
        </div>
        {canEdit && (
          <button type="button" disabled={!!busy} onClick={() => run('replace')} className={btnClass('p')}>
            {busy === 'replace' ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />} Make the visit match the bill
          </button>
        )}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {m.billedOnly.length > 0 && (
          <div className="rounded-lg bg-white/70 p-3 ring-1 ring-[#FDE68A]">
            <div className="text-[11.5px] font-bold uppercase tracking-[.06em] text-[#15803D]">On the bill · will be added</div>
            <ul className="mt-1.5 space-y-1 text-[13.5px]">
              {m.billedOnly.map((l) => (
                <li key={l.name} className="flex gap-2">
                  <span className="min-w-0 flex-1">{l.name}</span>
                  {l.rate != null && <span className="text-slate-500">{taka(l.rate)}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {gone.length > 0 && (
          <div className="rounded-lg bg-white/70 p-3 ring-1 ring-[#FDE68A]">
            <div className="text-[11.5px] font-bold uppercase tracking-[.06em] text-[#B91C1C]">Not on the bill · will be taken off</div>
            <ul className="mt-1.5 space-y-1 text-[13.5px]">
              {m.requestedOnly.map((t) => (
                <li key={`t-${t}`}>{t}</li>
              ))}
              {m.typedOnly.map((t) => (
                <li key={`s-${t}`}>
                  {t} <span className="text-[12px] text-slate-500">· typed service</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {canEdit && (m.billedOnly.length > 0 || m.requestedOnly.length > 0) && (
        <div className="mt-3">
          <button type="button" onClick={() => setPick((x) => !x)} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#92400E] hover:underline" aria-expanded={pick}>
            Choose line by line <ChevronDown size={14} className={cx('transition-transform', pick && 'rotate-180')} />
          </button>
          {pick && (
            <div className="mt-2 rounded-lg bg-white/70 p-3 ring-1 ring-[#FDE68A]">
              {m.billedOnly.map((l) => (
                <label key={l.name} className="flex cursor-pointer items-center gap-2.5 py-1 text-[14px]">
                  <input type="checkbox" checked={add.includes(l.name)} onChange={() => toggle(add, setAdd, l.name)} />
                  <span className="flex-1">Add {l.name}</span>
                  {l.invoiceNo && <span className="text-[12px] text-slate-400">#{l.invoiceNo}</span>}
                </label>
              ))}
              {m.requestedOnly.map((t) => (
                <label key={t} className="flex cursor-pointer items-center gap-2.5 py-1 text-[14px]">
                  <input type="checkbox" checked={remove.includes(t)} onChange={() => toggle(remove, setRemove, t)} />
                  <span className="flex-1">Take off {t}</span>
                </label>
              ))}
              <button type="button" disabled={!!busy || (!add.length && !remove.length)} onClick={() => run('lines')} className={cx(btnClass('o', 'sm'), 'mt-2')}>
                {busy === 'lines' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Apply the ticked lines
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
