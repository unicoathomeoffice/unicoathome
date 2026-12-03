'use client'
// Request page: the Unico car paperwork — Vehicle Requisition Form and gate pass — view, and resend to the
// on-call security supervisor.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Car, Eye, Loader2, Send, UserPen } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { useConfirmSend } from '@/components/client/ConfirmSend'

const AS_KEY = 'hc-requisition-as'

export function TransportDocsBox({ requestId, requestNo, requisitionId, gatePassId, sentAt, sent, canSend, to = [], linked = true, assigned = true, timesSet = true, me, requestedAs, gatePass = false, bare = false }: { requestId: string; requestNo?: string; requisitionId: string | null; gatePassId: string | null; sentAt: string | null; sent: { to: string; status: string; at: string; templateKey: string }[]; canSend: boolean; to?: { name: string; phone?: string }[]; linked?: boolean; /** care team assigned: the requisition names them; before that it names the sender */ assigned?: boolean; /** the admin chose the car's pick-up time (the form needs it) */ timesSet?: boolean; me?: { name: string }; requestedAs?: { name?: string; designation?: string } | null; /** a gate pass is made with this send (switched on in Settings and a car is allotted) */ gatePass?: boolean; bare?: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const { confirmSend, confirmDialog } = useConfirmSend()
  const [busy, setBusy] = useState(false)
  // before assignment: "Send now in my name" — the name and designation printed as the requester (Section A)
  const [asOpen, setAsOpen] = useState(false)
  const [as, setAs] = useState({ name: requestedAs?.name || me?.name || '', designation: requestedAs?.designation || 'Home Care Coordinator' })
  useEffect(() => {
    if (requestedAs?.designation) return
    try {
      const d = localStorage.getItem(AS_KEY)
      if (d) setAs((s) => ({ ...s, designation: d }))
    } catch {}
  }, [requestedAs?.designation])
  // claimed by the automatic send but no file yet: it is being made (a few seconds) — no second "Make & send"
  const making = !requisitionId && !!sentAt && Date.now() - new Date(sentAt).getTime() < 2 * 60_000
  useEffect(() => {
    if (!making) return
    const t = setTimeout(() => router.refresh(), 8_000)
    return () => clearTimeout(t)
  }, [making, router])
  const ok = (s: string) => ['SENT', 'DELIVERED', 'SENT_CONFIRMED'].includes(s)
  const last = (k: string) => sent.find((m) => m.templateKey === k)
  const line = (k: string) => {
    const m = last(k)
    return !m ? 'not sent' : ok(m.status) ? `sent ✓ ${new Date(m.at).toLocaleTimeString('en-US', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' })}` : m.status === 'FAILED' ? 'failed' : m.status === 'PENDING' ? 'waiting for approval (Outbox)' : m.status === 'SKIPPED' ? 'not sent' : m.status === 'OPENED' ? 'opened in WhatsApp' : m.status === 'QUEUED' && !linked ? 'waiting for WhatsApp link' : 'sending…'
  }
  async function resend() {
    if (!assigned && (as.name.trim().length < 2 || as.designation.trim().length < 2)) return toast('Enter the name and designation for the form', 'err')
    const ok = await confirmSend({
      title: `${sentAt ? 'Send the car paperwork again' : 'Make and send the car paperwork'} to security?`,
      to: to.map((p) => ({ ...p, note: 'security supervisor' })),
      files: [`Vehicle requisition${requestNo ? ` · ${requestNo}` : ''} (PDF)`, ...(gatePass ? ['Gate pass (PDF)'] : [])],
      linked,
      note: assigned ? undefined : `Requester on the form: ${as.name.trim()} · ${as.designation.trim()}. When staff are assigned, an UPDATED form naming the team goes automatically.`,
    })
    if (!ok) return
    setBusy(true)
    try {
      if (!assigned)
        try {
          localStorage.setItem(AS_KEY, as.designation.trim())
        } catch {}
      const r = await api<{ sent: number }>(`/requests/${requestId}/transport-docs`, { body: assigned ? {} : { asName: as.name.trim(), asDesignation: as.designation.trim() } })
      setAsOpen(false)
      toast(r.sent ? `Sent to the security supervisor (${r.sent} file${r.sent === 1 ? '' : 's'})` : 'Made the forms — not sent (no supervisor set or WhatsApp not paired)', r.sent ? 'ok' : 'err')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] ${bare ? '' : 'rounded-lg bg-white px-3.5 py-2.5 shadow-card'}`}>
      <Car size={16} className="flex-none text-primary-700" />
      <span className="font-semibold">Unico car paperwork</span>
      {requisitionId ? (
        <a href={`/api/v1/attachments/${requisitionId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary-700 hover:underline">
          <Eye size={14} /> Requisition form
        </a>
      ) : making ? (
        <span className="inline-flex items-center gap-1.5 text-primary-700">
          <Loader2 size={14} className="animate-spin" /> Making the requisition…
        </span>
      ) : (
        <span className="text-slate-400">{assigned ? 'Requisition not made yet' : 'Not made yet · send it now in your name, or it goes automatically once the care team is assigned'}</span>
      )}
      <span className="text-slate-500">· {line('vehicle_requisition')}</span>
      {gatePassId && (
        <>
          <a href={`/api/v1/attachments/${gatePassId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary-700 hover:underline">
            <Eye size={14} /> Gate pass
          </a>
          <span className="text-slate-500">· {line('gate_pass')}</span>
        </>
      )}
      {canSend && !making && !timesSet && <span className="basis-full text-[12.5px] text-[#B45309]">Set the car&apos;s pick-up time first (Transport → Pick-up) — the requisition needs it.</span>}
      {canSend && !making && timesSet && assigned && (
        <button type="button" disabled={busy} onClick={resend} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} {sentAt ? 'Resend' : 'Make & send'} to security
        </button>
      )}
      {canSend && !making && timesSet && !assigned && !asOpen && (
        <button type="button" onClick={() => setAsOpen(true)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary-50 px-3 font-semibold text-primary-700 hover:bg-primary-50/70">
          <UserPen size={14} /> {sentAt ? 'Resend' : 'Send now'} in my name
        </button>
      )}
      {canSend && !making && timesSet && !assigned && asOpen && (
        <div className="basis-full rounded-lg border border-primary/30 bg-primary-50/60 p-3">
          <div className="mb-2 text-[12.5px] font-semibold text-slate-700">Requester on the form (Section A) — no team assigned yet</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="hc-label">Name</span>
              <input className="hc-input h-9" value={as.name} onChange={(e) => setAs({ ...as, name: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="hc-label">Designation</span>
              <input className="hc-input h-9" value={as.designation} onChange={(e) => setAs({ ...as, designation: e.target.value })} placeholder="Home Care Coordinator" />
            </label>
          </div>
          <div className="mt-1.5 text-[12px] text-slate-500">When staff are assigned, an UPDATED form naming the team goes automatically.</div>
          <div className="mt-2.5 flex gap-2">
            <button type="button" disabled={busy} onClick={resend} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send to security
            </button>
            <button type="button" onClick={() => setAsOpen(false)} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      )}
      {confirmDialog}
    </div>
  )
}
