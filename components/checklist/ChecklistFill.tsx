'use client'
// The visit checklist filled on screen — the same forms as the printed checklist, answered by the team in the phone
// app (saved as they go; kept on the phone without signal) or by a coordinator on the web. Ticks stamp who and when;
// Yes / No / N.A., choices, answer lines and tables save after a short pause. Read-only when the visit is closed
// (admins can still correct it — every change is audited).
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowDownToLine, Check, ChevronDown, CloudOff, Loader2, Lock, Plus, Printer } from 'lucide-react'
import { api, stamp, useToast } from '@/components/client'
import { sendOrQueue } from '@/components/field/live'
import { answerKey, checklistEntries, checklistProgress, isAnswered, isHidden, type CkAnswers, type CkForm, type CkItem, type CkSection, type CkTick, type CkValue } from '@/lib/checklist-forms'
import { cx, time } from '@/lib/format'

export type ChecklistData = {
  forms: CkForm[]
  common: CkForm | null
  answers: CkAnswers
  removed: { key: string; label: string; kind: string; value: unknown }[]
  savedAt: string | null
  savedBy: string | null
  filledBy: { name: string; at: string }[]
  access: { ok: boolean; admin: boolean; reason?: string }
}

const AFTER = new Set(['before_leaving_the_home', 'handover_at_the_hospital'])

export function ChecklistFill({ requestId, data, mobile = false, closed = false }: { requestId: string; data: ChecklistData; mobile?: boolean; closed?: boolean }) {
  const toast = useToast()
  const [answers, setAnswers] = useState<CkAnswers>(data.answers)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'queued' | 'error'>('idle')
  const [savedAt, setSavedAt] = useState<string | null>(data.savedAt)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const pending = useRef<CkAnswers>({})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const entries = useMemo(() => checklistEntries(data.forms, data.common), [data.forms, data.common])
  const progress = useMemo(() => checklistProgress(entries, answers), [entries, answers])
  const canEdit = data.access.ok

  async function flush() {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const patch = pending.current
    if (!Object.keys(patch).length) return
    pending.current = {}
    setState('saving')
    try {
      if (mobile) {
        const { queued } = await sendOrQueue(`/requests/${requestId}/checklist-form`, { answers: patch, ...stamp() }, { method: 'PATCH', label: 'Checklist answers' })
        setState(queued ? 'queued' : 'saved')
      } else {
        await api(`/requests/${requestId}/checklist-form`, { method: 'PATCH', body: { answers: patch, ...stamp() } })
        setState('saved')
      }
      setSavedAt(new Date().toISOString())
    } catch (e: any) {
      setState('error')
      toast(e.message, 'err')
    }
  }
  // save what is still waiting when the page closes
  useEffect(() => {
    const onHide = () => void flush()
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      void flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function set(key: string, v: CkValue, now = false) {
    if (!canEdit) return
    setAnswers((a) => ({ ...a, [key]: v }))
    pending.current[key] = v
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(flush, now ? 50 : 800)
  }

  const nextUnanswered = () => {
    const e = entries.find((x) => x.item.kind !== 'info' && !isHidden(x, answers) && !isAnswered(x.item.kind, answers[x.key]))
    if (!e) return toast('Everything is answered', 'ok')
    setOpen((o) => ({ ...o, [`${e.form.id}.${e.section.id}`]: true }))
    setTimeout(() => document.getElementById(`ck-${e.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60)
  }

  const common = data.common
  const before = common ? common.sections.filter((s) => !AFTER.has(s.id)) : []
  const after = common ? common.sections.filter((s) => AFTER.has(s.id)) : []
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  const section = (f: CkForm, s: CkSection) => {
    const sk = `${f.id}.${s.id}`
    const items = s.items.filter((i) => !isHidden({ key: answerKey(f.id, s.id, i.id), form: f, section: s, item: i }, answers))
    const counted = items.filter((i) => i.kind !== 'info')
    const done = counted.filter((i) => isAnswered(i.kind, answers[answerKey(f.id, s.id, i.id)])).length
    const isOpen = open[sk] ?? done < counted.length
    const locked = !canEdit || (s.who === 'admin' && !data.access.admin)
    return (
      <section key={sk} className="overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-200/70">
        <button type="button" onClick={() => setOpen((o) => ({ ...o, [sk]: !isOpen }))} className="flex w-full items-center gap-3 px-4 py-3 text-left">
          <span className={cx('flex size-7 flex-none items-center justify-center rounded-full text-[12px] font-bold', done === counted.length && counted.length ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-slate-100 text-slate-500')}>
            {done === counted.length && counted.length ? <Check size={15} /> : `${done}`}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold">{s.title}</span>
            <span className="block text-[12px] text-slate-500">
              {done} / {counted.length} answered{s.who === 'admin' ? ' · filled by an admin' : s.who === 'staff' ? ' · filled by the care team' : ''}
            </span>
          </span>
          <ChevronDown size={18} className={cx('flex-none text-slate-400 transition', isOpen && 'rotate-180')} />
        </button>
        {isOpen && (
          <div className={cx('grid gap-x-5 gap-y-3 border-t border-slate-100 px-4 py-3', mobile ? 'grid-cols-1' : 'md:grid-cols-2')}>
            {items.map((i) => (
              <Field key={i.id} k={answerKey(f.id, s.id, i.id)} item={i} value={answers[answerKey(f.id, s.id, i.id)]} set={set} locked={locked} mobile={mobile} />
            ))}
          </div>
        )}
      </section>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {/* progress + save state, sticky */}
      <div className={cx('sticky z-10 rounded-xl bg-white/95 px-4 py-3 shadow-card ring-1 ring-slate-200/70 backdrop-blur', mobile ? 'top-[60px]' : 'top-0')}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-[160px] flex-1">
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-bold">
                {progress.done} / {progress.total}
              </span>
              <span className="text-[12.5px] text-slate-500">answered</span>
              {progress.critical.total > 0 && (
                <span className={cx('text-[12.5px] font-semibold', progress.critical.done < progress.critical.total ? 'text-[#B91C1C]' : 'text-[#15803D]')}>
                  ★ {progress.critical.done}/{progress.critical.total} must-do
                </span>
              )}
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-[#16A34A] transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <span className={cx('inline-flex items-center gap-1.5 text-[12px] font-semibold', state === 'error' ? 'text-[#B91C1C]' : state === 'queued' ? 'text-[#B45309]' : 'text-slate-500')}>
            {state === 'saving' ? <Loader2 size={13} className="animate-spin" /> : state === 'queued' ? <CloudOff size={13} /> : state === 'error' ? <AlertTriangle size={13} /> : <Check size={13} />}
            {state === 'saving' ? 'Saving…' : state === 'queued' ? 'Saved on the phone — sends with signal' : state === 'error' ? 'Not saved' : savedAt ? `Saved ${time(savedAt)}` : 'Not started'}
          </span>
          <button type="button" onClick={nextUnanswered} className={cx('inline-flex items-center gap-1.5 rounded-lg font-semibold text-primary-700 ring-1 ring-slate-200 hover:bg-primary-50', mobile ? 'h-11 px-3 text-sm' : 'h-9 px-3 text-[13px]')}>
            <ArrowDownToLine size={15} /> Next unanswered
          </button>
          <Link href={`/print/checklist/${requestId}`} className={cx('inline-flex items-center gap-1.5 rounded-lg font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50', mobile ? 'h-11 px-3 text-sm' : 'h-9 px-3 text-[13px]')}>
            <Printer size={15} /> Print
          </Link>
        </div>
        {progress.requiredMissing.length > 0 && <div className="mt-2 text-[12px] font-semibold text-[#B91C1C]">Needed before check-out: {progress.requiredMissing.slice(0, 4).join(', ')}{progress.requiredMissing.length > 4 ? ` +${progress.requiredMissing.length - 4} more` : ''}</div>}
      </div>

      {!canEdit && (
        <div className="flex items-start gap-2 rounded-lg bg-slate-100 px-3 py-2.5 text-[13px] text-slate-600">
          <Lock size={15} className="mt-0.5 flex-none" /> {data.access.reason ?? 'Read only'}
        </div>
      )}
      {canEdit && closed && data.access.admin && <div className="rounded-lg bg-[#FEF3C7] px-3 py-2.5 text-[13px] text-[#92400E]">The visit is closed — you can still correct the checklist as an admin. Every change is audited.</div>}

      {before.map((s) => section(common!, s))}
      {data.forms.map((f) => (
        <div key={f.id} className="flex flex-col gap-3">
          <div className="rounded-lg bg-navy px-4 py-2 text-[13px] font-bold uppercase tracking-wide text-white">{f.name}</div>
          {f.sections.map((s) => section(f, s))}
        </div>
      ))}
      {after.map((s) => section(common!, s))}

      {data.removed.length > 0 && (
        <section className="rounded-xl bg-white p-4 shadow-card ring-1 ring-slate-200/70">
          <div className="text-[14px] font-bold">Removed items</div>
          <div className="text-[12px] text-slate-500">Answered earlier; an admin has since removed them from the form.</div>
          <div className="mt-2 flex flex-col gap-1 text-[13px]">
            {data.removed.map((x) => (
              <div key={x.key} className="flex gap-2">
                <span className="min-w-0 flex-1">{x.label}</span>
                <span className="font-semibold text-slate-600">{typeof x.value === 'string' ? x.value : Array.isArray(x.value) ? `${x.value.length} rows` : (x.value as any)?.done ? 'Ticked' : '—'}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {data.filledBy.length > 0 && <div className="px-1 text-[12px] text-slate-500">Filled by {data.filledBy.map((f) => f.name).join(', ')}</div>}
    </div>
  )
}

function Field({ k, item, value, set, locked, mobile }: { k: string; item: CkItem; value: CkValue | undefined; set: (k: string, v: CkValue, now?: boolean) => void; locked: boolean; mobile: boolean }) {
  const label = (
    <span className={cx('text-[13.5px] leading-snug', item.critical && 'font-bold')}>
      {item.critical && <span className="mr-0.5 text-[#B91C1C]">★</span>}
      {item.label}
      {item.required && <span className="ml-1 text-[11px] font-bold text-[#B91C1C]">required</span>}
      {item.hint && <span className="font-normal text-slate-500"> ({item.hint})</span>}
    </span>
  )
  const btn = cx('rounded-lg font-semibold ring-1 transition disabled:opacity-60', mobile ? 'h-11 px-3.5 text-[14px]' : 'h-9 px-3 text-[13px]')
  if (item.kind === 'info')
    return <div className={cx('rounded-lg px-3 py-2 text-[12.5px] leading-[18px] md:col-span-2', item.critical ? 'bg-[#FEF2F2] font-semibold text-[#991B1B] ring-1 ring-[#FCA5A5]' : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200')}>{item.label}</div>
  if (item.kind === 'tick') {
    const t = value as CkTick | undefined
    const on = !!t?.done
    return (
      <button id={`ck-${k}`} type="button" disabled={locked} onClick={() => set(k, on ? { done: false } : { done: true, at: new Date().toISOString(), by: 'You' }, true)} className={cx('flex items-start gap-3 rounded-lg px-2 py-1.5 text-left', !locked && 'active:bg-slate-50')}>
        <span className={cx('mt-0.5 flex flex-none items-center justify-center rounded-md border-2', mobile ? 'size-7' : 'size-6', on ? 'border-[#16A34A] bg-[#16A34A] text-white' : 'border-slate-300 bg-white')}>{on && <Check size={mobile ? 17 : 15} strokeWidth={3} />}</span>
        <span className="min-w-0 flex-1">
          {label}
          {on && t?.at && <span className="block text-[11.5px] text-slate-500">✓ {time(t.at)}{t.by ? ` · ${t.by}` : ''}</span>}
        </span>
      </button>
    )
  }
  if (item.kind === 'yesno') {
    const v = value as string | undefined
    return (
      <div id={`ck-${k}`} className="flex flex-col gap-1.5">
        {label}
        <div className="flex gap-1.5">
          {(
            [
              ['yes', 'Yes'],
              ['no', 'No'],
              ['na', 'N.A.'],
            ] as const
          ).map(([o, l]) => (
            <button key={o} type="button" disabled={locked} onClick={() => set(k, v === o ? null : o, true)} className={cx(btn, 'flex-1', v === o ? (o === 'yes' && item.critical ? 'bg-[#B91C1C] text-white ring-[#B91C1C]' : 'bg-navy text-white ring-navy') : 'bg-white text-slate-600 ring-slate-200')}>
              {l}
            </button>
          ))}
        </div>
      </div>
    )
  }
  if (item.kind === 'choice') {
    const v = value as string | undefined
    return (
      <div id={`ck-${k}`} className="flex flex-col gap-1.5 md:col-span-2">
        {label}
        <div className="flex flex-wrap gap-1.5">
          {(item.options ?? []).map((o) => (
            <button key={o} type="button" disabled={locked} onClick={() => set(k, v === o ? null : o, true)} className={cx(btn, v === o ? 'bg-primary text-white ring-primary' : 'bg-white text-slate-600 ring-slate-200')}>
              {o}
            </button>
          ))}
        </div>
      </div>
    )
  }
  if (item.kind === 'table') {
    const cols = item.cols?.length ? item.cols : ['', '']
    const rows = (Array.isArray(value) ? (value as string[][]) : []).map((r) => cols.map((_, c) => r[c] ?? ''))
    const shown = rows.length ? rows : [cols.map(() => '')]
    const put = (r: number, c: number, s: string) => {
      const next = shown.map((row) => [...row])
      next[r][c] = s
      set(k, next)
    }
    return (
      <div id={`ck-${k}`} className="flex flex-col gap-1.5 md:col-span-2">
        {label}
        <div className="overflow-x-auto rounded-lg ring-1 ring-slate-200">
          <table className="w-full min-w-[480px] border-collapse text-[13px]">
            <thead>
              <tr className="bg-slate-50">
                {cols.map((c, i) => (
                  <th key={i} className="border-b border-slate-200 px-2 py-1.5 text-left text-[11.5px] font-semibold text-slate-600">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, r) => (
                <tr key={r} className="border-b border-slate-100 last:border-0">
                  {row.map((cell, c) => (
                    <td key={c} className="p-1">
                      <input disabled={locked} className={cx('hc-input h-9 text-[13px]', mobile && 'h-11')} value={cell} onChange={(e) => put(r, c, e.target.value)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!locked && (
          <button type="button" onClick={() => set(k, [...shown, cols.map(() => '')])} className="inline-flex items-center gap-1 self-start text-[12.5px] font-semibold text-primary-700">
            <Plus size={14} /> Add row
          </button>
        )}
      </div>
    )
  }
  // text: an answer line (with the unit)
  return (
    <label id={`ck-${k}`} className="flex flex-col gap-1.5">
      {label}
      <span className="flex items-center gap-2">
        <input disabled={locked} className={cx('hc-input', mobile && 'hc-input-lg')} value={(value as string) ?? ''} onChange={(e) => set(k, e.target.value)} />
        {item.unit && <span className="flex-none text-[12.5px] text-slate-500">{item.unit}</span>}
      </span>
    </label>
  )
}
