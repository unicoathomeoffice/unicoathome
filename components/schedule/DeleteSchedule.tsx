'use client'
// Delete a repeating schedule (soft): coming visits that have not started are cancelled, done visits are kept.
// Asks in the page first (no browser popup). Used on the Schedules list cards and the schedule's own page.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'

export function DeleteScheduleButton({ id, name, active, look = 'icon', after = 'refresh' }: { id: string; name: string; active: boolean; look?: 'icon' | 'button'; after?: 'refresh' | 'list' }) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      const r = await api<{ cancelled?: number }>(`/schedules/${id}`, { body: { action: 'delete', reason: reason.trim() || undefined } })
      toast(`Schedule deleted${r.cancelled ? ` · ${r.cancelled} coming visit${r.cancelled === 1 ? '' : 's'} cancelled` : ''}`, 'ok')
      setOpen(false)
      if (after === 'list') router.push('/schedules')
      else router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  const stop = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <>
      {look === 'icon' ? (
        <button
          type="button"
          aria-label="Delete schedule"
          title="Delete schedule"
          onClick={(e) => {
            stop(e)
            setOpen(true)
          }}
          className="flex size-7 flex-none items-center justify-center rounded-lg text-slate-400 hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
        >
          <Trash2 size={15} />
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={btnClass('r', 'sm', 'w-full')}>
          <Trash2 size={14} /> Delete schedule
        </button>
      )}
      {open && (
        <div onClick={stop}>
          <Drawer
            open
            onClose={() => setOpen(false)}
            title="Delete this schedule?"
            sub={name}
            width={440}
            footer={
              <div className="flex w-full justify-end gap-2.5">
                <button type="button" className={btnClass('o')} onClick={() => setOpen(false)}>
                  Keep it
                </button>
                <button type="button" className={btnClass('rf')} disabled={busy} onClick={go}>
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Delete schedule
                </button>
              </div>
            }
          >
            <div className="flex flex-col gap-3.5 text-[13.5px] text-slate-700">
              <ul className="list-disc space-y-1 pl-5">
                {active && <li>Coming visits that have not started are <b>cancelled</b> (the patient and team are told as usual).</li>}
                <li>Visits already done are <b>kept</b> on the patient’s record.</li>
                <li>The schedule disappears from this list. It stays in the audit log.</li>
              </ul>
              <label>
                <span className="hc-label">Reason (optional)</span>
                <input className="hc-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Made by mistake / duplicate" maxLength={160} />
              </label>
            </div>
          </Drawer>
        </div>
      )}
    </>
  )
}
