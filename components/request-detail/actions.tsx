'use client'
// W04 header action bar + lifecycle dialogs (confirm, reschedule, cancel, close / invoice, email, WhatsApp, edit).
import { AiTextarea } from '@/components/client/AiAssist'
import { useEffect, useState, type ReactNode } from 'react'
import { H360TestPicker } from '@/components/client/H360TestPicker'
import { type TestItem } from '@/lib/schemas'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { CalendarClock, CheckCircle2, ClipboardCheck, FileText, Loader2, Mail, MessageCircle, Pencil, PencilLine, RefreshCw, ShieldCheck, Trash2, UserPlus, Users, Home, AlertTriangle, Check, Search, Undo2 } from 'lucide-react'
import { api, useAction, ActionButton, Drawer, Segmented, Toggle, ChipPicker, WhatsAppButton } from '@/components/client'
import { btnClass, Avatar } from '@/components/ui'
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL, type Status } from '@/lib/constants'
import { cx, taka, clock } from '@/lib/format'
import { availableActions, type Perms } from './lib'
import { AssignDrawer, type AssignProps } from '@/components/assign/AssignDrawer'
import { openConfirmLink, reserveTab, type WaInfo } from './PatientWhatsApp'
import { NotifyPicker } from '@/components/client/NotifyPicker'
import { RepeatPicker, REPEAT_DEFAULT, repeatToInput, type Repeat } from '@/components/schedule/RepeatPicker'
import { useConfirmSend } from '@/components/client/ConfirmSend'
import { DeleteRequestsDialog } from '@/components/board/DeleteRequests'
import { HouseholdDialog, type HouseholdMember } from './Household'
import { AfterReturnCard, type AfterRow } from './AfterReturnCard'

export type ReqLite = {
  id: string
  requestNo: string
  status: Status
  version: number
  priority: string
  tests: string[]
  testItems?: TestItem[]
  /** the request's services (codes of the catalog ones) + any "other" service by name; options = the active catalog */
  serviceCodes: string[]
  otherService: string
  serviceOptions: { code: string; name: string; fee: number | null }[]
  /** part of a repeating schedule (link + "Mon · Wed · Fri · ongoing") */
  schedule: { id: string; rule: string } | null
  /** household visit: every patient at this address on the same trip (null = only this patient) */
  household: HouseholdMember[] | null
  patientId: string
  patientPhone: string
  /** "Undo last step": what the last step was and where Undo goes (null = nothing to undo) */
  revert: { step: string; toWord: string } | null
  patientCategory?: string
  date: string // YYYY-MM-DD (scheduled or preferred)
  time: string // HH:mm
  slot: string
  expectedDurationMin: number
  estimatedFee: number | null
  paymentMethod: string | null
  transportNeeded: boolean
  uhid: string
  patientName: string
  patientEmail: string | null
  /** patient's WhatsApp number, opt-out and whether the hospital number is paired (auto-send) */
  wa: WaInfo
  /** still due on the hospital bills (Invoice tab) and how many bill PDFs are uploaded — "Bill details" message */
  billDue?: number
  billFiles?: number
  primaryStaffId: string | null
  primaryStaffName: string | null
  complaint: string
  instructions: string
  remarks: string
  rescheduled: boolean
  billing: { billAmount: number | null; status: string | null; method: string | null; invoiceNo: string; invoiceAmount: number | null; invoicePrinted: boolean | null }
  pettyCash: { id: string; amount: number; purpose: string; by: string; byInitials: string; at: string | null; status: string }[]
  summary: { team: string; time: string; tests: string; transport: string; report: string }
}

// ---------------------------------------------------------------- tiny form helpers
function F({ label, req, children, className }: { label: string; req?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="hc-label">
        {label}
        {req && <span className="text-[#DC2626]"> *</span>}
      </span>
      {children}
    </label>
  )
}

function SlotSelect({ value, onChange, slots }: { value: string; onChange: (v: string) => void; slots: string[] }) {
  return (
    <select className="hc-input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">No slot</option>
      {slots.map((s) => (
        <option key={s} value={s}>
          {clock(s)}
        </option>
      ))}
    </select>
  )
}

function Foot({ onClose, children, note }: { onClose: () => void; children: ReactNode; note?: ReactNode }) {
  return (
    <>
      {note && <span className="mr-auto text-[12px] text-slate-500">{note}</span>}
      <button type="button" className={btnClass('o', 'md', note ? '' : 'ml-auto')} onClick={onClose}>
        Cancel
      </button>
      {children}
    </>
  )
}

const iconBtn = (kind: 'o' | 'p' | 'g' | 'r' = 'o') => btnClass(kind, 'md', 'h-9')

// ---------------------------------------------------------------- action bar
export function ActionBar({
  r,
  perms,
  slots,
  assign,
  assignOpen,
  reportHref,
  layout = 'row',
}: {
  r: ReqLite
  perms: Perms
  slots: string[]
  assign: Omit<AssignProps, 'open' | 'onClose'> | null
  assignOpen: boolean
  reportHref: string | null
  /** 'panel': the request page sidebar — main step full width on top, the rest in a tidy 2-column grid */
  layout?: 'row' | 'panel'
}) {
  const panel = layout === 'panel'
  // in the sidebar: the main step spans both columns; long labels too; Delete is a quiet link at the bottom
  const wide = panel ? 'col-span-2 !justify-center h-11 text-[14px]' : ''
  const span2 = panel ? 'col-span-2' : ''
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [dlg, setDlg] = useState<null | 'confirm' | 'reschedule' | 'cancel' | 'close' | 'email' | 'whatsapp' | 'delete' | 'undo' | 'repeat' | 'household'>(null)
  const [assigning, setAssigning] = useState(assignOpen)
  useEffect(() => setAssigning(assignOpen), [assignOpen])
  const a = availableActions(r.status)
  const close = () => setDlg(null)
  const closeAssign = () => {
    setAssigning(false)
    if (sp.get('assign')) {
      const q = new URLSearchParams(sp.toString())
      q.delete('assign')
      router.replace(`${pathname}${q.size ? `?${q}` : ''}`, { scroll: false })
    }
  }
  return (
    <>
      <div className={panel ? 'hc-actions grid grid-cols-2 gap-1.5 [&>*]:h-10 [&>*]:w-full [&>*]:min-w-0 [&>*]:justify-start [&>*]:overflow-hidden [&>*]:px-3 [&>*]:text-[13px]' : 'flex flex-wrap justify-end gap-2'}>
        {perms.manage && a.verify && (
          <ActionButton path={`/requests/${r.id}/verify`} kind="o" className={cx('h-9', wide)} success="Request verified">
            <ShieldCheck size={16} /> Verify
          </ActionButton>
        )}
        {perms.manage && a.confirm && (
          <button className={cx(iconBtn('p'), wide)} onClick={() => setDlg('confirm')}>
            <CheckCircle2 size={16} /> Confirm
          </button>
        )}
        {perms.assign && a.assign && assign && (
          <button className={cx(iconBtn('p'), wide)} onClick={() => setAssigning(true)}>
            <UserPlus size={16} /> Assign
          </button>
        )}
        {(perms.manage || perms.invoice) && a.close && (
          <button className={cx(iconBtn(perms.manage ? 'g' : 'o'), wide)} onClick={() => setDlg('close')}>
            <CheckCircle2 size={16} /> {perms.manage ? 'Close visit' : 'Invoice'}
          </button>
        )}
        {perms.send && (
          <button className={iconBtn()} onClick={() => setDlg('email')}>
            <Mail size={16} /> {panel ? 'Email' : 'Send email'}
          </button>
        )}
        {perms.send && (
          <button className={iconBtn()} onClick={() => setDlg('whatsapp')}>
            <MessageCircle size={16} /> {panel ? 'WhatsApp' : 'Send WhatsApp'}
          </button>
        )}
        {reportHref && (
          <a href={reportHref} target="_blank" rel="noreferrer" className={iconBtn()}>
            <FileText size={16} /> {panel ? 'Report' : 'Visit report'}
          </a>
        )}
        {r.status !== 'CANCELLED' && (
          <a href={`/requests/${r.id}?tab=checklist`} className={iconBtn()} title="Fill or correct the visit checklist on screen — print it from there too">
            <ClipboardCheck size={16} /> Checklist
          </a>
        )}
        {reportHref && perms.manage && (
          <a href={`/requests/${r.id}/report`} className={iconBtn()} title="Write and arrange the visit report (blocks, templates, PDF, image)">
            <PencilLine size={16} /> Edit report
          </a>
        )}
        {perms.manage && a.reschedule && (
          <button className={iconBtn()} onClick={() => setDlg('reschedule')}>
            <CalendarClock size={16} /> Reschedule
          </button>
        )}
        {perms.assign && a.reassign && assign && (
          <button className={iconBtn()} onClick={() => setAssigning(true)}>
            <Users size={16} /> Reassign
          </button>
        )}
        {perms.manage && a.cancel && (
          <button className={iconBtn('r')} onClick={() => setDlg('cancel')}>
            Cancel
          </button>
        )}
        {perms.manage && r.revert && (
          <button className={cx(iconBtn(), 'text-[#B45309] hover:bg-[#FFFBEB]')} onClick={() => setDlg('undo')} title={`Clicked "${r.revert.step}" by mistake? Undo it — the request goes back to ${r.revert.toWord}`}>
            <Undo2 size={16} className="flex-none" /> <span className="truncate">Undo “{r.revert.step}”</span>
          </button>
        )}
        {r.schedule ? (
          <a href={`/schedules/${r.schedule.id}`} className={cx(iconBtn(), 'border-[#BAE6FD] bg-[#F0F9FF] text-[#0369A1]', span2)} title="This visit is part of a repeating schedule">
            <CalendarClock size={16} className="flex-none" /> <span className="truncate">Schedule · {r.schedule.rule}</span>
          </a>
        ) : (
          perms.manage &&
          !['CANCELLED'].includes(r.status) && (
            <button className={cx(iconBtn(), span2)} onClick={() => setDlg('repeat')} title="Make this the first visit of a repeating schedule">
              <CalendarClock size={16} /> Repeat on a schedule
            </button>
          )
        )}
        {r.household ? (
          <button className={cx(iconBtn(), 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]')} onClick={() => setDlg('household')} title="Other patients at this address on the same trip">
            <Home size={16} /> Household · {r.household.length}
          </button>
        ) : (
          perms.create &&
          !['EN_ROUTE', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'CANCELLED'].includes(r.status) && (
            <button className={iconBtn()} onClick={() => setDlg('household')} title="Another patient at the same address — one trip, same team and car">
              <Home size={16} /> Add patient here
            </button>
          )
        )}
        {perms.create && (
          <a href={`/requests/new?from=${r.id}`} className={iconBtn(['COMPLETED', 'CLOSED', 'CANCELLED'].includes(r.status) ? 'p' : 'o')} title="A new request with the same patient, services and tests — pick the new date">
            <RefreshCw size={16} /> Book again
          </a>
        )}
        {perms.delete && !['EN_ROUTE', 'IN_PROGRESS'].includes(r.status) && (
          <button className={cx(iconBtn(), 'text-[#DC2626] hover:bg-[#FEF2F2]', panel && 'col-span-2 !h-8 !justify-center border-transparent bg-transparent text-[12.5px]')} onClick={() => setDlg('delete')} title="Delete this request">
            <Trash2 size={16} /> Delete
          </button>
        )}
      </div>
      {dlg === 'confirm' && <ConfirmDialog r={r} slots={slots} onClose={close} />}
      {dlg === 'reschedule' && <RescheduleDialog r={r} slots={slots} onClose={close} />}
      {dlg === 'cancel' && <CancelDialog r={r} onClose={close} />}
      {dlg === 'undo' && r.revert && <UndoDialog r={r} onClose={close} />}
      {dlg === 'repeat' && <RepeatDialog r={r} onClose={close} />}
      {dlg === 'household' && <HouseholdDialog r={r} onClose={close} />}
      {dlg === 'close' && <CloseDialog r={r} perms={perms} onClose={close} />}
      {dlg === 'email' && <EmailDialog r={r} onClose={close} />}
      {dlg === 'whatsapp' && <WhatsAppDialog r={r} onClose={close} />}
      {dlg === 'delete' && <DeleteRequestsDialog items={[{ id: r.id, requestNo: r.requestNo, patient: r.patientName, status: r.status }]} onClose={close} redirect="/requests" />}
      {assign && <AssignDrawer {...assign} open={assigning} onClose={closeAssign} />}
    </>
  )
}

// ---------------------------------------------------------------- confirm
function ConfirmDialog({ r, slots, onClose }: { r: ReqLite; slots: string[]; onClose: () => void }) {
  const { run, busy } = useAction()
  const [f, setF] = useState({
    date: r.date,
    time: r.time,
    slot: r.slot,
    uhid: r.uhid,
    tests: plainTests(r),
    testItems: r.testItems ?? [],
    estimatedFee: '',
    paymentMethod: r.paymentMethod ?? '',
    priority: r.priority,
    transportNeeded: r.transportNeeded,
    expectedDurationMin: String(r.expectedDurationMin || 45),
  })
  const [notify, setNotify] = useState<string[] | null>(null)
  const sendWa = !!notify?.includes('patient')
  const [lookup, setLookup] = useState<null | { busy?: boolean; text: string; tone: 'ok' | 'warn' }>(null)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  async function findUhid() {
    if (!f.uhid.trim()) return
    setLookup({ busy: true, text: 'Looking up…', tone: 'ok' })
    try {
      const res = await api<{ items: any[] }>(`/patients?q=${encodeURIComponent(f.uhid.trim())}&limit=5`)
      const hit = res.items.find((p) => (p.uhid ?? '').toLowerCase() === f.uhid.trim().toLowerCase())
      if (!hit) setLookup({ text: 'No patient has this UHID yet — it will be saved to this patient.', tone: 'ok' })
      else if (hit.name === r.patientName) setLookup({ text: `Matches ${hit.name} · ${hit.phone}`, tone: 'ok' })
      else setLookup({ text: `UHID already belongs to ${hit.name} · ${hit.phone}. Check before confirming.`, tone: 'warn' })
    } catch (e: any) {
      setLookup({ text: e.message, tone: 'warn' })
    }
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title="Confirm request"
      sub={`${r.requestNo} · ${r.patientName} · slot and fee agreed with the patient`}
      footer={
        <Foot onClose={onClose} note={sendWa ? 'Patient gets WhatsApp + email (if they have an address)' : 'Patient gets no WhatsApp'}>
          <button
            className={btnClass('p')}
            disabled={busy || !f.date}
            onClick={async () => {
              const tab = reserveTab(r.wa, sendWa)
              const ok = await run(
                () =>
                  api(`/requests/${r.id}/confirm`, {
                    body: {
                      date: f.date,
                      time: f.time || undefined,
                      slot: f.slot || undefined,
                      uhid: f.uhid.trim() || undefined,
                      tests: f.tests,
                      testItems: f.testItems,
                      estimatedFee: f.estimatedFee === '' ? undefined : Number(f.estimatedFee),
                      paymentMethod: f.paymentMethod || undefined,
                      priority: f.priority,
                      transportNeeded: f.transportNeeded,
                      expectedDurationMin: Number(f.expectedDurationMin) || undefined,
                      notify: notify ?? undefined,
                    },
                  }),
                sendWa && r.wa.paired ? 'Request confirmed · WhatsApp sent to the patient' : 'Request confirmed',
              )
              if (ok) {
                await openConfirmLink(tab, r.id)
                onClose()
              } else tab?.close()
            }}
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Confirm
          </button>
        </Foot>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2.5">
          <F label="Date of service" req>
            <input type="date" className="hc-input" value={f.date} onChange={(e) => set('date', e.target.value)} />
          </F>
          <F label="Time">
            <input type="time" className="hc-input" value={f.time} onChange={(e) => set('time', e.target.value)} />
          </F>
          <F label="Slot">
            <SlotSelect value={f.slot} onChange={(v) => set('slot', v)} slots={slots} />
          </F>
        </div>
        <F label="UHID / MRN">
          <div className="flex gap-2">
            <input className="hc-input" value={f.uhid} placeholder="e.g. 104582" onChange={(e) => (set('uhid', e.target.value), setLookup(null))} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), findUhid())} />
            <button type="button" className={btnClass('o', 'md', 'h-10')} onClick={findUhid}>
              {lookup?.busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} Look up
            </button>
          </div>
          {lookup && !lookup.busy && <div className={cx('mt-1.5 text-[12px] font-semibold', lookup.tone === 'ok' ? 'text-[#15803D]' : 'text-[#B45309]')}>{lookup.text}</div>}
        </F>
        <div>
          <span className="hc-label">Priority</span>
          <Segmented
            items={[
              { value: 'ROUTINE', label: 'Routine' },
              { value: 'URGENT', label: 'Urgent' },
              { value: 'EMERGENCY', label: 'Emergency' },
            ]}
            value={f.priority}
            onChange={(v) => set('priority', v)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <F label="Expected duration (min)">
            <input type="number" min={5} step={5} className="hc-input" value={f.expectedDurationMin} onChange={(e) => set('expectedDurationMin', e.target.value)} />
          </F>
        </div>
        <div>
          <span className="hc-label">
            Payment method <span className="font-normal text-slate-500">· optional, can change later</span>
          </span>
          <div className="grid grid-cols-4 gap-2">
            {PAYMENT_METHODS.map((m) => (
              <button key={m} type="button" onClick={() => set('paymentMethod', f.paymentMethod === m ? '' : m)} className={cx('h-10 rounded-lg border text-sm font-semibold', f.paymentMethod === m ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}>
                {PAYMENT_METHOD_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="hc-label">Tests / procedures {f.tests.length + f.testItems.length > 0 && <span className="text-slate-500">· {f.tests.length + f.testItems.length} selected</span>}</span>
          <H360TestPicker compact value={f.testItems} onChange={(v) => setF((s) => ({ ...s, testItems: v }))} plain={f.tests} onPlainChange={(v) => set('tests', v)} patientType={r.patientCategory} corporate={/corporate/i.test(r.patientCategory ?? '')} uhid={r.uhid} />
        </div>
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5">
          <div className="text-[13px]">
            <b>Transport needed</b> <span className="text-slate-500">· Unico @ Home car · the requisition goes to the security supervisor once staff are assigned</span>
          </div>
          <Toggle on={f.transportNeeded} onChange={(v) => set('transportNeeded', v)} label="Transport needed" />
        </div>
        <NotifyPicker params={{ events: ['CONFIRMED'], requestId: r.id }} value={notify} onChange={setNotify} preview={{ templateKey: 'patient_confirmed', date: f.date, slot: f.slot }} />
      </div>
    </Drawer>
  )
}

// ---------------------------------------------------------------- reschedule
function RescheduleDialog({ r, slots, onClose }: { r: ReqLite; slots: string[]; onClose: () => void }) {
  const { run, busy } = useAction()
  const [f, setF] = useState({ date: r.date, time: '', slot: r.slot, reason: '' })
  const [notify, setNotify] = useState<string[] | null>(null)
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  return (
    <Drawer
      open
      onClose={onClose}
      title="Reschedule visit"
      sub={`${r.requestNo} · ${r.patientName}`}
      footer={
        <Foot onClose={onClose} note={r.primaryStaffName ? 'The team is released and must be re-assigned' : undefined}>
          <button
            className={btnClass('p')}
            disabled={busy || !f.date || f.reason.trim().length < 2}
            onClick={async () => {
              const ok = await run(() => api(`/requests/${r.id}/reschedule`, { body: { date: f.date, time: f.time || undefined, slot: f.slot || undefined, reason: f.reason.trim(), notify: notify ?? undefined } }), 'Visit rescheduled')
              if (ok) onClose()
            }}
          >
            {busy && <Loader2 size={16} className="animate-spin" />} Reschedule
          </button>
        </Foot>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2.5">
          <F label="New date" req>
            <input type="date" className="hc-input" value={f.date} onChange={(e) => set('date', e.target.value)} />
          </F>
          <F label="Slot">
            <SlotSelect value={f.slot} onChange={(v) => set('slot', v)} slots={slots} />
          </F>
          <F label="Exact time">
            <input type="time" className="hc-input" value={f.time} onChange={(e) => set('time', e.target.value)} />
          </F>
        </div>
        <F label="Reason" req>
          <AiTextarea aiRequestId={r.id} aiContext="reason" className="hc-input" rows={3} value={f.reason} placeholder="e.g. Patient asked for the evening slot" onChange={(e) => set('reason', e.target.value)} />
        </F>
        {r.primaryStaffName && (
          <div className="flex gap-2 rounded-lg bg-[#FFF7ED] px-3 py-2.5 text-[13px] text-[#9A3412]">
            <AlertTriangle size={16} className="mt-0.5 flex-none" /> {r.primaryStaffName} will be notified and the visit goes back to Confirmed for re-assignment.
          </div>
        )}
        <NotifyPicker params={{ events: ['RESCHEDULED'], requestId: r.id }} value={notify} onChange={setNotify} />
      </div>
    </Drawer>
  )
}

// ---------------------------------------------------------------- cancel
const CANCEL_REASONS = ['Patient cancelled', 'Patient unreachable', 'Admitted to hospital', 'Duplicate request', 'No staff available', 'Other']
// ---------------------------------------------------------------- repeat on a schedule
function RepeatDialog({ r, onClose }: { r: ReqLite; onClose: () => void }) {
  const router = useRouter()
  const { run, busy } = useAction()
  const [rep, setRep] = useState<Repeat>(REPEAT_DEFAULT)
  const [t, setT] = useState(r.time || '') // asked only when the visit has no time yet
  const ready = repeatToInput(rep, { start: r.date, time: t || undefined })
  return (
    <Drawer
      open
      onClose={onClose}
      width={600}
      title="Repeat on a schedule"
      sub={`${r.requestNo} · ${r.patientName} becomes visit #1`}
      footer={
        <Foot onClose={onClose}>
          <button
            className={btnClass('p')}
            disabled={busy || typeof ready === 'string'}
            onClick={async () => {
              if (typeof ready === 'string') return
              const res = await run(() => api<{ id: string; made: number }>('/schedules', { body: { fromRequestId: r.id, ...ready, time: t || undefined } }), 'Schedule made')
              if (res) {
                onClose()
                router.push(`/schedules/${(res as any).id}`)
              }
            }}
          >
            {busy && <Loader2 size={16} className="animate-spin" />} <CalendarClock size={16} /> Make schedule
          </button>
        </Foot>
      }
    >
      <div className="flex flex-col gap-4">
        <RepeatPicker value={rep} onChange={setRep} start={r.date} time={t || undefined} onTime={r.time ? undefined : setT} />
        <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[12.5px] text-slate-600">
          Each new visit copies this one: services, tests, car, duration and notes. {r.primaryStaffName ? `They are assigned to ${r.primaryStaffName}'s team.` : 'Assign a team on any visit, for that visit or for the whole schedule.'}
        </div>
      </div>
    </Drawer>
  )
}

// ---------------------------------------------------------------- undo a step clicked by mistake
const UNDO_REASONS = ['Clicked by mistake', 'Wrong request', 'Wrong time / date', 'Staff did not go yet', 'Patient not ready']
function UndoDialog({ r, onClose }: { r: ReqLite; onClose: () => void }) {
  const { run, busy } = useAction()
  const [reason, setReason] = useState('Clicked by mistake')
  const [note, setNote] = useState('')
  const text = [reason, note.trim()].filter(Boolean).join(' · ')
  const rv = r.revert!
  return (
    <Drawer
      open
      onClose={onClose}
      title={`Undo “${rv.step}”`}
      sub={`${r.requestNo} · ${r.patientName}`}
      footer={
        <Foot onClose={onClose}>
          <button
            className={btnClass('p')}
            disabled={busy || text.length < 3}
            onClick={async () => {
              const ok = await run(() => api(`/requests/${r.id}/revert`, { body: { reason: text } }), `Undone — back to ${rv.toWord}`)
              if (ok) onClose()
            }}
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Undo2 size={16} />} Undo
          </button>
        </Foot>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-xl bg-[#FFFBEB] p-3.5 ring-1 ring-[#FDE68A]">
          <span className="flex size-10 flex-none items-center justify-center rounded-full bg-[#F59E0B] text-white">
            <Undo2 size={19} />
          </span>
          <div className="text-[13.5px] leading-[19px] text-[#78350F]">
            The request goes back to <b>{rv.toWord}</b>, as if “{rv.step}” never happened.
            {rv.step === 'Assigned' && ' The care team comes off this visit (they get a notice).'}
          </div>
        </div>
        <div>
          <span className="hc-label">
            Why <span className="text-[#DC2626]">*</span>
          </span>
          <ChipPicker options={UNDO_REASONS} value={reason ? [reason] : []} onChange={(v) => setReason(v[0] ?? '')} max={1} />
        </div>
        <F label="Note">
          <AiTextarea aiRequestId={r.id} aiContext="notes" className="hc-input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional details for the record" />
        </F>
        <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-slate-500">
          <li>WhatsApp this step left waiting for approval is discarded, so it never goes out.</li>
          <li>Messages already sent are not taken back — send a correction if needed.</li>
          <li>Recorded in the Audit tab with your reason.</li>
        </ul>
      </div>
    </Drawer>
  )
}

function CancelDialog({ r, onClose }: { r: ReqLite; onClose: () => void }) {
  const { run, busy } = useAction()
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState<string[] | null>(null)
  const text = [reason, note.trim()].filter(Boolean).join(' · ')
  return (
    <Drawer
      open
      onClose={onClose}
      title="Cancel request"
      sub={`${r.requestNo} · ${r.patientName}`}
      footer={
        <Foot onClose={onClose}>
          <button
            className={btnClass('rf')}
            disabled={busy || text.length < 2 || (reason === 'Other' && !note.trim())}
            onClick={async () => {
              const ok = await run(() => api(`/requests/${r.id}/cancel`, { body: { reason: text, notify: notify ?? undefined } }), 'Request cancelled')
              if (ok) onClose()
            }}
          >
            {busy && <Loader2 size={16} className="animate-spin" />} Cancel request
          </button>
        </Foot>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <span className="hc-label">
            Reason <span className="text-[#DC2626]">*</span>
          </span>
          <ChipPicker options={CANCEL_REASONS} value={reason ? [reason] : []} onChange={(v) => setReason(v[0] ?? '')} max={1} />
        </div>
        <F label="Note">
          <AiTextarea aiRequestId={r.id} aiContext="notes" className="hc-input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Details for the record" />
        </F>
        <div className="text-[12.5px] text-slate-500">The care team and driver get an in-app notice. This cannot be undone.</div>
        <NotifyPicker params={{ events: ['CANCELLED'], requestId: r.id }} value={notify} onChange={setNotify} />
      </div>
    </Drawer>
  )
}

// ---------------------------------------------------------------- close visit / invoice (mirrors S7)
function CloseDialog({ r, perms, onClose }: { r: ReqLite; perms: Perms; onClose: () => void }) {
  const { run, busy } = useAction()
  const b = r.billing
  const [f, setF] = useState({ invoiceNo: b.invoiceNo ?? '', invoiceAmount: b.invoiceAmount?.toString() ?? b.billAmount?.toString() ?? '', printed: b.invoicePrinted ?? true })
  const pending = r.pettyCash.filter((p) => p.status === 'PENDING')
  const amt = f.invoiceAmount === '' ? null : Number(f.invoiceAmount)
  const match = b.billAmount == null || amt == null ? null : Math.round(b.billAmount) === Math.round(amt)
  const valid = f.invoiceNo.trim() && amt != null && !isNaN(amt)
  const payload = { invoiceNo: f.invoiceNo.trim(), invoiceAmount: amt, invoicePrinted: f.printed }
  // "After return to hospital" items (e.g. samples handed to the lab): required ones block closing, so they are
  // shown and ticked right here instead of failing on Close
  const [after, setAfter] = useState<AfterRow[] | null>(null)
  const loadAfter = () =>
    api<{ after?: AfterRow[] }>(`/requests/${r.id}/extras?parts=after`)
      .then((x) => setAfter(x.after ?? []))
      .catch(() => setAfter([]))
  useEffect(() => {
    if (perms.manage) loadAfter()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const afterOpen = (after ?? []).filter((i) => i.mandatory && !i.done).length
  return (
    <Drawer
      open
      onClose={onClose}
      title={perms.manage ? 'Close visit' : 'Invoice'}
      sub={`${r.requestNo} · ${r.patientName}`}
      footer={
        <>
          {pending.length > 0 && perms.manage && <span className="mr-auto text-[12px] font-semibold text-[#B45309]">Decide petty cash first</span>}
          {!pending.length && afterOpen > 0 && perms.manage && <span className="mr-auto text-[12px] font-semibold text-[#B45309]">Tick the after-return item{afterOpen === 1 ? '' : 's'} first</span>}
          {perms.invoice && (
            <button
              className={btnClass('o', 'md', pending.length && perms.manage ? '' : 'ml-auto')}
              disabled={busy || !valid}
              onClick={async () => {
                const ok = await run(() => api(`/requests/${r.id}/invoice`, { body: payload }), 'Invoice saved')
                if (ok && !perms.manage) onClose()
              }}
            >
              Save invoice only
            </button>
          )}
          {perms.manage && (
            <button
              className={btnClass('g')}
              disabled={busy || !valid || pending.length > 0 || afterOpen > 0}
              onClick={async () => {
                const ok = await run(() => api(`/requests/${r.id}/close`, { body: payload }), 'Visit closed')
                if (ok) onClose()
              }}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Verify report & close
            </button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {perms.manage && !!after?.length && (
          <div className={cx('rounded-card p-4 ring-1', afterOpen ? 'bg-[#FFFBEB] ring-[#FDE68A]' : 'border border-slate-200 ring-transparent')}>
            <div className="mb-1 text-[12px] font-semibold uppercase tracking-[.06em] text-slate-500">After return to hospital</div>
            <AfterReturnCard
              bare
              requestId={r.id}
              items={after}
              canTick
              canReopen
              onChange={loadAfter}
              hint={afterOpen ? 'Required before closing — tick when done (e.g. the samples were handed to the lab).' : undefined}
            />
          </div>
        )}
        <div className="rounded-card border border-slate-200 p-4">
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-[.06em] text-slate-500">Visit summary</div>
          {(
            [
              ['Team', r.summary.team],
              ['Time', r.summary.time],
              ['Tests', r.summary.tests],
              ['Transport', r.summary.transport],
              ['Report', r.summary.report],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex gap-3 py-1 text-[13px]">
              <div className="w-[84px] flex-none text-slate-500">{k}</div>
              <div className="flex-1">{v || '—'}</div>
            </div>
          ))}
        </div>
        <div className="text-[12px] font-semibold uppercase tracking-[.06em] text-slate-500">Billing reconciliation</div>
        <div className="-mt-2 flex flex-col gap-3.5 rounded-card border border-slate-200 p-4">
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-slate-500">Bill collected by staff</span>
            <b>{b.billAmount != null ? [taka(b.billAmount), b.status === 'PAID' ? 'Paid' : b.status === 'DUE' ? 'Due' : b.status, b.method ? PAYMENT_METHOD_LABEL[b.method as 'CASH'] : null].filter(Boolean).join(' · ') : 'Not recorded'}</b>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <F label="Invoice number" req>
              <input className="hc-input" value={f.invoiceNo} placeholder="INV-…" onChange={(e) => setF((x) => ({ ...x, invoiceNo: e.target.value }))} />
            </F>
            <F label="Invoice total (৳)" req>
              <input type="number" min={0} className="hc-input" value={f.invoiceAmount} onChange={(e) => setF((x) => ({ ...x, invoiceAmount: e.target.value }))} />
            </F>
          </div>
          <div>
            <span className="hc-label">
              Invoice paper print status <span className="text-[#DC2626]">*</span>
            </span>
            <Segmented
              items={[
                { value: 'y', label: 'Printed' },
                { value: 'n', label: 'Not printed' },
              ]}
              value={f.printed ? 'y' : 'n'}
              onChange={(v) => setF((x) => ({ ...x, printed: v === 'y' }))}
              h={40}
            />
          </div>
          {match === true && (
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#15803D]">
              <Check size={14} /> Bill and invoice match
            </div>
          )}
          {match === false && (
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#B45309]">
              <AlertTriangle size={14} /> Bill {taka(b.billAmount)} vs invoice {taka(amt)} · differs by {taka(Math.abs((b.billAmount ?? 0) - (amt ?? 0)))}
            </div>
          )}
          {match === null && <div className="text-[12.5px] text-slate-500">No bill amount was recorded at check-out.</div>}
        </div>
        {r.pettyCash.length > 0 && (
          <>
            <div className="text-[12px] font-semibold uppercase tracking-[.06em] text-slate-500">Petty cash</div>
            <div className="-mt-2 flex flex-col gap-2">
              {r.pettyCash.map((p) => (
                <div key={p.id} className="flex items-center gap-3 rounded-card border border-slate-200 p-3">
                  <Avatar initials={p.byInitials} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold">
                      {taka(p.amount)} · {p.purpose}
                    </div>
                    <div className="text-[12px] text-slate-500">
                      {p.by}
                      {p.at ? ` · ${p.at}` : ''}
                    </div>
                  </div>
                  {p.status === 'PENDING' && perms.decide ? (
                    <>
                      <ActionButton path={`/requests/${r.id}/petty-cash-decide`} body={{ pettyCashId: p.id, approve: false }} kind="o" size="sm" success="Petty cash rejected">
                        Reject
                      </ActionButton>
                      <ActionButton path={`/requests/${r.id}/petty-cash-decide`} body={{ pettyCashId: p.id, approve: true }} kind="p" size="sm" success="Petty cash approved">
                        Approve
                      </ActionButton>
                    </>
                  ) : (
                    <PettyTag status={p.status} />
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Drawer>
  )
}

export function PettyTag({ status }: { status: string }) {
  const tone = status === 'APPROVED' ? 'bg-[#DCFCE7] text-[#15803D]' : status === 'REJECTED' ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#FEF3C7] text-[#B45309]'
  return <span className={cx('inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-bold', tone)}>{status}</span>
}

// ---------------------------------------------------------------- email
const PATIENT_TEMPLATES = [
  { key: 'patient_confirmed', label: 'Visit confirmed' },
  { key: 'patient_assigned', label: 'Care team assigned' },
  { key: 'patient_rescheduled', label: 'Visit rescheduled' },
  { key: 'patient_cancelled', label: 'Visit cancelled' },
  { key: 'patient_completed', label: 'Visit completed · thank you' },
  { key: 'patient_feedback_thanks', label: 'Thanks for your feedback' },
  { key: 'patient_bill_details', label: 'Bill details · amount & due' },
]

function defaultTemplate(r: ReqLite) {
  if (r.status === 'CANCELLED') return 'patient_cancelled'
  // the visit is done and the bill still has something due: the bill is what the patient needs next
  if ((r.status === 'COMPLETED' || r.status === 'CLOSED') && (r.billDue ?? 0) > 0) return 'patient_bill_details'
  if (r.status === 'COMPLETED' || r.status === 'CLOSED') return 'patient_completed'
  if (['ASSIGNED', 'ACCEPTED', 'EN_ROUTE', 'IN_PROGRESS'].includes(r.status)) return 'patient_assigned'
  if (r.rescheduled) return 'patient_rescheduled'
  return 'patient_confirmed'
}

function EmailDialog({ r, onClose }: { r: ReqLite; onClose: () => void }) {
  const { run, busy } = useAction()
  const [templateKey, setT] = useState(defaultTemplate(r))
  const [to, setTo] = useState(r.patientEmail ?? '')
  const [bkash, setBkash] = useState(false)
  return (
    <Drawer
      open
      onClose={onClose}
      title="Send email"
      sub={`${r.requestNo} · ${r.patientName}`}
      footer={
        <Foot onClose={onClose} note="Logged in Messages">
          <button
            className={btnClass('p')}
            disabled={busy || !to.includes('@')}
            onClick={async () => {
              const ok = await run(
                () => api<{ configured: boolean }>('/messages/email', { body: { requestId: r.id, templateKey, to: to.trim() || undefined, ...(templateKey === 'patient_bill_details' ? { bkash } : {}) } }),
                (x) => (x.configured ? 'Email queued' : 'Email logged (SMTP not configured)'),
              )
              if (ok) onClose()
            }}
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />} Send
          </button>
        </Foot>
      }
    >
      <div className="flex flex-col gap-4">
        <F label="Template" req>
          <select className="hc-input" value={templateKey} onChange={(e) => setT(e.target.value)}>
            {PATIENT_TEMPLATES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label} · {t.key}
              </option>
            ))}
          </select>
        </F>
        {templateKey === 'patient_bill_details' && (
          <label className="flex cursor-pointer items-center gap-3">
            <Toggle on={bkash} onChange={setBkash} label="Add bKash payment option" />
            <span className="text-[14px] font-semibold">Add bKash payment option</span>
            <span className="text-[12px] text-slate-500">{bkash ? '' : 'Off: staff collect cash at the visit'}</span>
          </label>
        )}
        <F label="To" req>
          <input type="email" className="hc-input" value={to} onChange={(e) => setTo(e.target.value)} placeholder="patient@example.com" />
        </F>
        {!r.patientEmail && <div className="text-[12.5px] text-[#B45309]">This patient has no email on file. Enter one to send anyway.</div>}
        <div className="text-[12.5px] text-slate-500">The message is rendered from the template with this request&apos;s details. Clinical notes are never included.</div>
      </div>
    </Drawer>
  )
}

// ---------------------------------------------------------------- WhatsApp with template picker
function WhatsAppDialog({ r, onClose }: { r: ReqLite; onClose: () => void }) {
  const [key, setKey] = useState(defaultTemplate(r))
  const [bkash, setBkash] = useState(false)
  const { confirmSend, confirmDialog } = useConfirmSend()
  const { run, busy } = useAction()
  const opts = [...PATIENT_TEMPLATES.map((t) => ({ ...t, to: 'patient' as const })), ...(r.primaryStaffId ? [{ key: 'staff_assigned', label: `Staff · ${r.primaryStaffName}`, to: 'staff' as const }] : [])]
  const sel = opts.find((o) => o.key === key) ?? opts[0]
  return (
    <Drawer open onClose={onClose} title="Send WhatsApp" sub={`${r.requestNo} · opens WhatsApp with the message filled in`} width={480}>
      <div className="flex flex-col gap-2">
        <span className="hc-label">Template</span>
        {opts.map((o) => (
          <button
            key={o.key}
            type="button"
            onClick={() => setKey(o.key)}
            className={cx('flex items-center gap-3 rounded-card border-[1.5px] px-3.5 py-3 text-left', o.key === sel.key ? 'border-primary bg-[#F8FCFE]' : 'border-slate-200 hover:bg-slate-50')}
          >
            <div className={cx('size-4 flex-none rounded-full border-2', o.key === sel.key ? 'border-[5px] border-primary' : 'border-slate-300')} />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-semibold">{o.label}</div>
              <div className="text-[12px] text-slate-500">
                {o.key} · to {o.to === 'staff' ? 'staff' : r.patientName}
                {o.key === 'patient_bill_details' && ((r.billDue ?? 0) > 0 ? ` · due ৳ ${Math.round(r.billDue!).toLocaleString('en-IN')}` : '')}
                {o.key === 'patient_bill_details' && (r.billFiles ?? 0) > 0 && ` · bill PDF${r.billFiles! > 1 ? 's' : ''} attached`}
              </div>
            </div>
          </button>
        ))}
        {sel.key === 'patient_bill_details' && (
          <label className="mt-1 flex cursor-pointer items-center gap-3 rounded-card border border-slate-200 px-3.5 py-3">
            <Toggle on={bkash} onChange={setBkash} label="Add bKash payment option" />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-semibold">Add bKash payment option</div>
              <div className="text-[12px] text-slate-500">{bkash ? 'The message gives the bKash merchant number and the bill no as reference.' : 'Off: the message says our staff will collect the bill in cash at the visit.'}</div>
            </div>
          </label>
        )}
        {r.wa.paired && (
          <button
            type="button"
            disabled={busy}
            className={btnClass('g', 'lg', 'mt-3 w-full')}
            onClick={async () => {
              const body = { requestId: r.id, templateKey: sel.key, to: sel.to, staffId: sel.to === 'staff' ? r.primaryStaffId ?? undefined : undefined, ...(sel.key === 'patient_bill_details' ? { bkash } : {}) }
              const ok = await confirmSend({
                title: `Send “${sel.label}” on WhatsApp?`,
                to: [sel.to === 'staff' ? { name: r.primaryStaffName ?? 'Staff' } : { name: r.patientName, phone: r.wa.phone }],
                message: () => api<{ text: string }>('/messages/whatsapp', { body: { ...body, preview: true } }).then((x) => x.text),
                linked: r.wa.paired,
                note: sel.key === 'patient_bill_details' && (r.billFiles ?? 0) > 0 ? `Sent from the hospital WhatsApp number. The bill PDF${r.billFiles! > 1 ? 's go' : ' goes'} with it.` : 'Sent from the hospital WhatsApp number.',
              })
              if (!ok) return
              const res = await run(() => api('/messages/whatsapp', { body: { ...body, mode: 'auto' } }), 'Sent from the hospital WhatsApp number')
              if (res !== undefined) onClose()
            }}
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} />} Send now
          </button>
        )}
        {confirmDialog}
        <WhatsAppButton requestId={r.id} templateKey={sel.key} to={sel.to} extra={sel.key === 'patient_bill_details' ? { bkash } : undefined} staffId={sel.to === 'staff' ? r.primaryStaffId ?? undefined : undefined} kind={r.wa.paired ? 'o' : 'g'} size="lg" className={cx('w-full', !r.wa.paired && 'mt-3')}>
          Open WhatsApp
        </WhatsAppButton>
        <div className="mt-1 text-center text-[12px] text-slate-500">
          {r.wa.paired ? 'Send now goes straight from the hospital number. ' : ''}After sending in WhatsApp, confirm so it is logged on the record.
          {sel.key === 'patient_bill_details' && (r.billFiles ?? 0) > 0 && ' Open WhatsApp carries the text only — the bill PDF goes with Send now.'}
        </div>
      </div>
    </Drawer>
  )
}

// ---------------------------------------------------------------- edit request fields (optimistic concurrency)
export function EditRequestButton({ r }: { r: ReqLite }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary-700 hover:underline">
        <Pencil size={13} /> Edit
      </button>
      {open && <EditDialog r={r} onClose={() => setOpen(false)} />}
    </>
  )
}

function EditDialog({ r, onClose }: { r: ReqLite; onClose: () => void }) {
  const router = useRouter()
  const { toast } = useAction()
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [f, setF] = useState({
    priority: r.priority,
    expectedDurationMin: String(r.expectedDurationMin || 45),
    estimatedFee: '',
    paymentMethod: r.paymentMethod ?? '',
    transportNeeded: r.transportNeeded,
    complaint: r.complaint,
    instructions: r.instructions,
    remarks: r.remarks,
    tests: plainTests(r),
    testItems: r.testItems ?? [],
    serviceCodes: r.serviceCodes,
    otherService: r.otherService,
  })
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  const servicesLocked = ['COMPLETED', 'CLOSED', 'CANCELLED'].includes(r.status)
  const bagFixed = !['NEW', 'VERIFIED', 'CONFIRMED', 'RESCHEDULED', 'ASSIGNED', 'ACCEPTED'].includes(r.status)
  const servicesChanged = f.serviceCodes.join() !== r.serviceCodes.join() || f.otherService.trim() !== r.otherService
  const toggleService = (code: string) => set('serviceCodes', f.serviceCodes.includes(code) ? f.serviceCodes.filter((c) => c !== code) : [...f.serviceCodes, code])
  async function save() {
    if (servicesChanged && !f.serviceCodes.length && !f.otherService.trim()) return toast('Pick at least one service', 'err')
    setBusy(true)
    try {
      await api(`/requests/${r.id}`, {
        method: 'PATCH',
        body: {
          version: r.version,
          ...(servicesChanged ? { serviceCodes: f.serviceCodes, otherService: f.otherService.trim() || undefined } : {}),
          priority: f.priority,
          expectedDurationMin: Number(f.expectedDurationMin) || undefined,
          estimatedFee: f.estimatedFee === '' ? undefined : Number(f.estimatedFee),
          paymentMethod: f.paymentMethod || undefined,
          transportNeeded: f.transportNeeded,
          complaint: f.complaint,
          instructions: f.instructions,
          remarks: f.remarks,
          tests: f.tests,
          testItems: f.testItems,
        },
      })
      toast('Request updated', 'ok')
      router.refresh()
      onClose()
    } catch (e: any) {
      if (e?.code === 'VERSION_CONFLICT') setConflict(true)
      else toast(e?.message ?? 'Could not save', 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title="Edit request"
      sub={`${r.requestNo} · version ${r.version}`}
      footer={
        <Foot onClose={onClose}>
          <button className={btnClass('p')} disabled={busy || conflict} onClick={save}>
            {busy && <Loader2 size={16} className="animate-spin" />} Save changes
          </button>
        </Foot>
      }
    >
      <div className="flex flex-col gap-4">
        {conflict && (
          <div className="rounded-card border border-[#FCD34D] bg-[#FFFBEB] p-3.5">
            <div className="flex items-center gap-2 text-[14px] font-bold text-[#92400E]">
              <AlertTriangle size={16} /> Someone else changed this request
            </div>
            <div className="mt-1 text-[13px] text-[#92400E]">Your edits were not saved. Reload to see the latest version, then make your change again.</div>
            <button
              className={btnClass('k', 'sm', 'mt-2.5')}
              onClick={() => {
                router.refresh()
                onClose()
              }}
            >
              <RefreshCw size={14} /> Reload latest
            </button>
          </div>
        )}
        {!servicesLocked && (
          <div>
            <span className="hc-label">
              Services <span className="font-normal text-slate-500">· add or remove — {f.serviceCodes.length + (f.otherService.trim() ? 1 : 0)} selected</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {r.serviceOptions.map((o) => {
                const on = f.serviceCodes.includes(o.code)
                return (
                  <button
                    key={o.code}
                    type="button"
                    onClick={() => toggleService(o.code)}
                    className={cx('flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition', on ? 'border-primary bg-primary-50 text-primary-700' : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400')}
                  >
                    {on && <Check size={14} />} {o.name}
                    {o.fee ? <span className={cx('text-[11.5px] font-medium', on ? 'text-primary-700/80' : 'text-slate-400')}>{taka(o.fee)}</span> : null}
                  </button>
                )
              })}
            </div>
            <input className="hc-input mt-2" placeholder="Other service (not in the list) — e.g. Catheter change" value={f.otherService} onChange={(e) => set('otherService', e.target.value)} maxLength={80} />
            {servicesChanged && (
              <div className="mt-1.5 rounded-lg bg-[#EFF6FF] px-3 py-2 text-[12px] leading-[17px] text-[#1E40AF]">
                The checklist gets the new services&apos; steps (ticked steps stay).{' '}
                {bagFixed ? 'The team has left — the bag stays as packed.' : 'The bag is updated to match (packed items stay).'}
              </div>
            )}
          </div>
        )}
        <div>
          <span className="hc-label">Priority</span>
          <Segmented
            items={[
              { value: 'ROUTINE', label: 'Routine' },
              { value: 'URGENT', label: 'Urgent' },
              { value: 'EMERGENCY', label: 'Emergency' },
            ]}
            value={f.priority}
            onChange={(v) => set('priority', v)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <F label="Duration (min)">
            <input type="number" min={5} step={5} className="hc-input" value={f.expectedDurationMin} onChange={(e) => set('expectedDurationMin', e.target.value)} />
          </F>
          <F label="Payment method">
            <select className="hc-input" value={f.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value)}>
              <option value="">—</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </select>
          </F>
        </div>
        <F label="Chief complaint">
          <AiTextarea aiRequestId={r.id} aiContext="complaint" className="hc-input" rows={2} value={f.complaint} onChange={(e) => set('complaint', e.target.value)} />
        </F>
        <F label="Instructions to staff">
          <AiTextarea aiRequestId={r.id} aiContext="instructions" className="hc-input" rows={2} value={f.instructions} onChange={(e) => set('instructions', e.target.value)} />
        </F>
        <F label="Internal remarks">
          <AiTextarea aiRequestId={r.id} aiContext="remarks" className="hc-input" rows={2} value={f.remarks} onChange={(e) => set('remarks', e.target.value)} />
        </F>
        <div>
          <span className="hc-label">Tests / procedures</span>
          <H360TestPicker compact value={f.testItems} onChange={(v) => setF((s) => ({ ...s, testItems: v }))} plain={f.tests} onPlainChange={(v) => set('tests', v)} patientType={r.patientCategory} corporate={/corporate/i.test(r.patientCategory ?? '')} uhid={r.uhid} />
        </div>
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5">
          <div className="text-[13px] font-semibold">Transport needed</div>
          <Toggle on={f.transportNeeded} onChange={(v) => set('transportNeeded', v)} label="Transport needed" />
        </div>
      </div>
    </Drawer>
  )
}

/** names in `tests` that aren't H360 picks (the quick-list ones) */
function plainTests(r: { tests: string[]; testItems?: TestItem[] }) {
  const h = new Set((r.testItems ?? []).map((t) => t.name))
  return r.tests.filter((t) => !h.has(t))
}

