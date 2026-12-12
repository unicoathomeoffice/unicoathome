'use client'
// Request page → Visit data: an admin fills the checklist and the clinical notes for the staff (e.g. a nurse who
// forgot or had no data). Every tick / note is saved as entered by the admin "for <staff>" and audited on behalf.
import { AiTextarea } from '@/components/client/AiAssist'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Activity, Check, Clock3, Loader2, Pencil, Pill, Plus } from 'lucide-react'
import { VITALS } from '@/lib/constants'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

export type CheckRow = { key: string; label: string; mandatory?: boolean; adHoc?: boolean; done?: boolean; doneAt?: string | null; note?: string | null; untickReason?: string | null; by?: string }

/** "HH:mm" now in Dhaka, and an ISO time for HH:mm on the visit day (Dhaka, +06:00). */
const nowHm = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
const isoAt = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+06:00`).toISOString()
const hm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-US', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' }) : '')

export function ChecklistEditor({ requestId, items, staffName, visitDay }: { requestId: string; items: CheckRow[]; staffName?: string | null; /** YYYY-MM-DD (Dhaka) — the times entered are on this day */ visitDay: string }) {
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [untick, setUntick] = useState<{ key: string; reason: string } | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  // ticking for the staff: when it was done (default now) and an optional note
  const [ticking, setTicking] = useState<{ key: string; at: string; note: string } | null>(null)

  async function tick(c: CheckRow, done: boolean, reason?: string) {
    setBusy(c.key)
    try {
      const extra = done && ticking?.key === c.key ? { deviceAt: isoAt(visitDay, ticking.at), note: ticking.note.trim() || undefined } : {}
      await api(`/requests/${requestId}/checklist/${encodeURIComponent(c.key)}`, { method: 'PATCH', body: { done, reason, ...extra } })
      setUntick(null)
      setTicking(null)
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
              onClick={() => (c.done ? setUntick({ key: c.key, reason: '' }) : setTicking({ key: c.key, at: nowHm(), note: '' }))}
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
          {ticking?.key === c.key && (
            <div className="ml-9 mt-1.5 flex flex-wrap items-center gap-2 rounded-lg bg-[#F0FDF4] p-2 ring-1 ring-[#BBF7D0]">
              <Clock3 size={14} className="text-[#15803D]" />
              <input type="time" className="hc-input h-9 w-[120px]" value={ticking.at} onChange={(e) => setTicking({ ...ticking, at: e.target.value })} aria-label="Done at" />
              <input className="hc-input h-9 min-w-0 flex-1" placeholder="Note (optional)" value={ticking.note} onChange={(e) => setTicking({ ...ticking, note: e.target.value })} />
              <button type="button" className={btnClass('o', 'sm')} onClick={() => setTicking(null)}>
                Cancel
              </button>
              <button type="button" className={btnClass('g', 'sm')} disabled={!ticking.at || !!busy} onClick={() => tick(c, true)}>
                {busy === c.key ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Done
              </button>
            </div>
          )}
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
              <AiTextarea aiRequestId={requestId} aiContext="notes" className="hc-input" rows={5} value={v.clinical} onChange={(e) => setV({ ...v, clinical: e.target.value })} placeholder="Findings, what was done, advice" />
            </label>
            <label>
              <span className="hc-label">Nursing notes</span>
              <AiTextarea aiRequestId={requestId} aiContext="notes" className="hc-input" rows={3} value={v.nursing} onChange={(e) => setV({ ...v, nursing: e.target.value })} />
            </label>
            <label>
              <span className="hc-label">Remarks</span>
              <AiTextarea aiRequestId={requestId} aiContext="remarks" className="hc-input" rows={2} value={v.remarks} onChange={(e) => setV({ ...v, remarks: e.target.value })} />
            </label>
          </div>
        </Drawer>
      )}
    </>
  )
}


/** Vitals entered by an admin for the staff, with the time they were taken (out-of-range values show at once). */
export function VitalsEntryButton({ requestId, visitDay, current, staffName }: { requestId: string; visitDay: string; current?: Record<string, number | null> | null; staffName?: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(VITALS.map((d) => [d.key, current?.[d.key] != null ? String(current[d.key]) : ''])))
  const [at, setAt] = useState(nowHm())
  const [busy, setBusy] = useState(false)
  const out = (k: string) => {
    const d = VITALS.find((x) => x.key === k)!
    const n = Number(v[k])
    return v[k] !== '' && !isNaN(n) && k !== 'weightKg' && (n < d.min || n > d.max)
  }
  async function save() {
    const body: Record<string, any> = { recordedAt: isoAt(visitDay, at) }
    for (const d of VITALS) if (v[d.key] !== '') body[d.key] = Number(v[d.key])
    if (Object.keys(body).length === 1) return toast('Enter at least one value', 'err')
    setBusy(true)
    try {
      const r = await api<{ abnormal: string[] }>(`/requests/${requestId}/vitals`, { body })
      toast(r.abnormal?.length ? `Vitals saved · ${r.abnormal.length} outside the normal range (doctor told)` : 'Vitals saved', r.abnormal?.length ? 'info' : 'ok')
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
        <Activity size={13} /> {current ? 'Update vitals' : 'Enter vitals'}
      </button>
      {open && (
        <Drawer
          open
          onClose={() => setOpen(false)}
          title="Vitals"
          sub={`Entering for ${staffName ?? 'the team'} — saved as entered by you`}
          width={480}
          footer={
            <div className="flex w-full justify-end gap-2.5">
              <button type="button" className={btnClass('o')} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className={btnClass('p')} disabled={busy} onClick={save}>
                {busy && <Loader2 size={16} className="animate-spin" />} Save vitals
              </button>
            </div>
          }
        >
          <div className="flex flex-col gap-3.5">
            <label className="w-[160px]">
              <span className="hc-label">Taken at</span>
              <input type="time" className="hc-input" value={at} onChange={(e) => setAt(e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              {VITALS.map((d) => (
                <label key={d.key}>
                  <span className="hc-label">
                    {d.label} <span className="font-normal text-slate-400">{d.unit}</span>
                  </span>
                  <input inputMode="decimal" className={cx('hc-input', out(d.key) && 'border-[#F59E0B] bg-[#FFFBEB] text-[#B45309]')} value={v[d.key]} onChange={(e) => setV({ ...v, [d.key]: e.target.value.replace(/[^\d.]/g, '') })} placeholder={d.key === 'weightKg' ? '' : `${d.min}–${d.max}`} />
                  {out(d.key) && <span className="mt-0.5 block text-[11.5px] font-semibold text-[#B45309]">Outside {d.min}–{d.max}</span>}
                </label>
              ))}
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">Values outside the normal range alert the coordinator and the on-call doctor, as when staff enter them.</div>
          </div>
        </Drawer>
      )}
    </>
  )
}

/** A medicine given at the visit, added by an admin for the staff. */
export function MedicationAddButton({ requestId, staffName }: { requestId: string; staffName?: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [m, setM] = useState({ drug: '', dose: '', route: '', time: '' })
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!m.drug.trim()) return toast('Enter the drug', 'err')
    setBusy(true)
    try {
      const t = m.time ? new Date(`2000-01-01T${m.time}:00`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : undefined
      await api(`/requests/${requestId}/medication`, { body: { drug: m.drug.trim(), dose: m.dose.trim() || undefined, route: m.route.trim() || undefined, time: t } })
      toast('Medication added', 'ok')
      setOpen(false)
      setM({ drug: '', dose: '', route: '', time: '' })
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" onClick={() => { setM((x) => ({ ...x, time: x.time || nowHm() })); setOpen(true) }} className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary-700 hover:underline">
        <Pill size={13} /> Add medication
      </button>
      {open && (
        <Drawer
          open
          onClose={() => setOpen(false)}
          title="Medication given"
          sub={`Entering for ${staffName ?? 'the team'} — saved as entered by you`}
          width={440}
          footer={
            <div className="flex w-full justify-end gap-2.5">
              <button type="button" className={btnClass('o')} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className={btnClass('p')} disabled={busy} onClick={save}>
                {busy && <Loader2 size={16} className="animate-spin" />} Add
              </button>
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            <label>
              <span className="hc-label">Drug *</span>
              <input autoFocus className="hc-input" value={m.drug} onChange={(e) => setM({ ...m, drug: e.target.value })} placeholder="e.g. Inj. Ceftriaxone" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="hc-label">Dose</span>
                <input className="hc-input" value={m.dose} onChange={(e) => setM({ ...m, dose: e.target.value })} placeholder="1 g" />
              </label>
              <label>
                <span className="hc-label">Route</span>
                <select className="hc-input" value={m.route} onChange={(e) => setM({ ...m, route: e.target.value })}>
                  <option value="">—</option>
                  {['Oral', 'IV', 'IM', 'SC', 'Topical', 'Inhaled', 'Nebulised', 'PR', 'Other'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="w-[160px]">
              <span className="hc-label">Given at</span>
              <input type="time" className="hc-input" value={m.time} onChange={(e) => setM({ ...m, time: e.target.value })} />
            </label>
          </div>
        </Drawer>
      )}
    </>
  )
}
