'use client'
// "Mark paid": a bill paid at the counter, recorded by hand — in full or an amount, with the receipt / MR no.
// Used on the request page's Invoice tab and on the Due bills page (/dues). A later H360 refresh never lowers it.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx, taka } from '@/lib/format'

export type PayableInvoice = { _id: string; invoiceNo: string; payable: number; paid: number; due: number }

export function PaymentForm({
  requestId,
  inv,
  full: fullStart,
  onClose,
  onDone,
  refresh = true,
}: {
  requestId: string
  inv: PayableInvoice
  full: boolean
  onClose: () => void
  /** after a save: what was recorded (the page then refreshes) */
  onDone?: (r: { paid: number; full: boolean; status?: string }) => void
  /** refresh the page after a save (the Due bills page refreshes itself once its row has left) */
  refresh?: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const [full, setFull] = useState(fullStart)
  const [amount, setAmount] = useState(String(inv.payable ?? 0))
  const [receiptNo, setReceiptNo] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const amt = full ? inv.payable : Number(amount) || 0
  async function save() {
    if (!full && !(amt > 0)) return toast('Enter the amount paid', 'err')
    setBusy(true)
    try {
      const res = await api<{ status?: string }>(`/requests/${requestId}/bills/${inv._id}/payment`, { body: { amount: full ? undefined : amt, receiptNo: receiptNo.trim() || undefined, note: note.trim() || undefined } })
      toast(`${inv.invoiceNo || 'Invoice'} · ${amt >= inv.payable ? 'paid in full' : `${taka(amt)} paid`}`, 'ok')
      onDone?.({ paid: Math.min(amt, inv.payable), full: amt >= inv.payable, status: res?.status })
      if (refresh) router.refresh()
      onClose()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title={full ? `Mark ${inv.invoiceNo || 'invoice'} paid` : `Record payment · ${inv.invoiceNo || 'invoice'}`}
      sub={`Payable ${taka(inv.payable)} · paid so far ${taka(inv.paid)} · due ${taka(inv.due)}`}
      width={440}
      footer={
        <div className="flex w-full justify-end gap-2.5">
          <button type="button" className={btnClass('o')} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btnClass('g')} disabled={busy} onClick={save}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} {full ? `Mark paid · ${taka(inv.payable)}` : `Save · ${taka(amt)}`}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex gap-[3px] rounded-[10px] bg-slate-200 p-[3px]">
          {(
            [
              [true, 'Paid in full'],
              [false, 'Part / other amount'],
            ] as const
          ).map(([v, l]) => (
            <button key={l} type="button" onClick={() => setFull(v)} className={cx('h-9 flex-1 rounded-lg text-sm font-semibold', full === v ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,.1)]' : 'text-slate-500')}>
              {l}
            </button>
          ))}
        </div>
        {!full && (
          <label>
            <span className="hc-label">Amount paid (total so far, ৳)</span>
            <input className="hc-input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </label>
        )}
        <label>
          <span className="hc-label">Receipt / MR no (optional)</span>
          <input className="hc-input" value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} placeholder="e.g. 202610117" />
        </label>
        <label>
          <span className="hc-label">Note (optional)</span>
          <input className="hc-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. paid at cash counter, bKash" />
        </label>
        <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[12.5px] text-slate-600">
          Recorded with your name and the time. “Refresh paid / due” from H360 won’t lower it — if H360 later shows the payment, the numbers simply match.
        </div>
      </div>
    </Drawer>
  )
}
