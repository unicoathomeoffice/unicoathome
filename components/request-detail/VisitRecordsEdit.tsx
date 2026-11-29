'use client'
// Request page → Visit data: an admin fills the checklist and the clinical notes for the staff (e.g. a nurse who
// forgot or had no data). Every tick / note is saved as entered by the admin "for <staff>" and audited on behalf.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Pencil, Plus } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

export type CheckRow = { key: string; label: string; mandatory?: boolean; adHoc?: boolean; done?: boolean; doneAt?: string | null; note?: string | null; untickReason?: string | null; by?: string }

const hm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-US', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' }) : '')

export function ChecklistEditor({ requestId, items, staffName }: { requestId: string; items: CheckRow[]; staffName?: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [untick, setUntick] = useState<{ key: string; reason: string } | null>(null)
  const [adding, setAdding] = useState<string | null>(null)

  async function tick(c: CheckRow, done: boolean, reason?: string) {
    setBusy(c.key)
    try {
      await api(`/requests/${requestId}/checklist/${encodeURIComponent(c.key)}`, { method: 'PATCH', body: { done, reason } })
      setUntick(null)
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(null)
    }
  }
  async function add() {
    const label = (adding ?? '').trim()
    if (label.length < 2) return toast('Type the step', 'err')
    setBusy('add')
    try {
      await api(`/requests/${requestId}/checklist-add`, { body: { label } })
      setAdding(null)
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col">
      <div className="mb-2 rounded-lg bg-[#EFF6FF] px-3 py-2 text-[12px] text-[#1E40AF]">Filling in for {staffName ?? 'the team'} — each tick is recorded as entered by you.</div>
      {items.map((c) => (
        <div key={c.key} className="border-t border-slate-100 py-1.5 first:border-t-0">
          <div className="flex items-start gap-3 text-[13px]">
            <button
              type="button"
              disabled={!!busy}
              onClick={() => (c.done ? setUntick({ key: c.key, reason: '' }) : tick(c, true))}
              aria-label={c.done ? `Untick ${c.label}` : `Tick ${c.label}`}
              className={cx('mt-px flex size-6 flex-none items-center justify-center rounded-md transition', c.done ? 'bg-[#16A34A] text-white hover:bg-[#15803D]' : 'border-2 border-slate-300 bg-white hover:border-primary')}
            >
              {busy === c.key ? <Loader2 size={13} className="animate-spin" /> : c.done ? <Check size={14} strokeWidth={3} /> : null}
            </button>
            <div className="min-w-0 flex-1">
              <div className={cx('font-semibold', !c.done && 'text-slate-600')}>
                {c.label}
                {c.mandatory && <span className="text-[#DC2626]"> *</span>}
                {c.adHoc && <span className="ml-1.5 rounded bg-slate-100 px-1 text-[10.5px] font-bold text-slate-500">AD-HOC</span>}
              </div>
              {c.note && <div className="text-slate-500">{c.note}</div>}
              {c.untickReason && !c.done && <div className="text-[#B45309]">Unticked: {c.untickReason}</div>}
            </div>
            <div className="whitespace-nowrap text-right text-slate-500">{c.done ? `${hm(c.doneAt)}${c.by ? ` · ${c.by}` : ''}` : '—'}</div>
          </div>
          {untick?.key === c.key && (
            <div className="ml-9 mt-1.5 flex gap-2">
              <input autoFocus className="hc-input h-9 min-w-0 flex-1" placeholder="Reason to untick" value={untick.reason} onChange={(e) => setUntick({ key: c.key, reason: e.target.value })} />
              <button type="button" className={btnClass('o', 'sm')} onClick={() => setUntick(null)}>
                Cancel
              </button>
              <button type="button" className={btnClass('r', 'sm')} disabled={!untick.reason.trim() || !!busy} onClick={() => tick(c, false, untick.reason.trim())}>
                Untick
              </button>
            </div>
          )}
        </div>
      ))}
      {adding == null ? (
        <button type="button" onClick={() => setAdding('')} className="mt-2 inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-primary-700 hover:underline">
          <Plus size={14} /> Add item
        </button>
      ) : (
        <div className="mt-2 flex gap-2">
          <input autoFocus className="hc-input h-9 min-w-0 flex-1" placeholder="e.g. Dressing changed" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button type="button" className={btnClass('o', 'sm')} onClick={() => setAdding(null)}>
            Cancel
          </button>
          <button type="button" className={btnClass('p', 'sm')} disabled={busy === 'add'} onClick={add}>
            {busy === 'add' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add
          </button>
        </div>
      )}
    </div>
  )
}

export function NotesEditButton({ requestId, clinical, nursing, remarks, staffName }: { requestId: string; clinical?: string; nursing?: string; remarks?: string; staffName?: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [v, setV] = useState({ clinical: clinical ?? '', nursing: nursing ?? '', remarks: remarks ?? '' })
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      await api(`/requests/${requestId}/notes`, { body: { clinical: v.clinical, nursing: v.nursing, remarks: v.remarks } })
      toast('Notes saved', 'ok')
      setOpen(false)
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary-700 hover:underline">
        <Pencil size={13} /> Edit notes
      </button>
      {open && (
        <Drawer
          open
          onClose={() => setOpen(false)}
          title="Visit notes"
          sub={`Filling in for ${staffName ?? 'the team'} — saved as entered by you`}
          width={520}
          footer={
            <div className="flex w-full justify-end gap-2.5">
              <button type="button" className={btnClass('o')} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className={btnClass('p')} disabled={busy} onClick={save}>
                {busy && <Loader2 size={16} className="animate-spin" />} Save notes
              </button>
            </div>
          }
        >
          <div className="flex flex-col gap-3.5">
            <label>
              <span className="hc-label">Clinical notes</span>
              <textarea className="hc-input" rows={5} value={v.clinical} onChange={(e) => setV({ ...v, clinical: e.target.value })} placeholder="Findings, what was done, advice" />
            </label>
            <label>
              <span className="hc-label">Nursing notes</span>
              <textarea className="hc-input" rows={3} value={v.nursing} onChange={(e) => setV({ ...v, nursing: e.target.value })} />
            </label>
            <label>
              <span className="hc-label">Remarks</span>
              <textarea className="hc-input" rows={2} value={v.remarks} onChange={(e) => setV({ ...v, remarks: e.target.value })} />
            </label>
          </div>
        </Drawer>
      )}
    </>
  )
}
