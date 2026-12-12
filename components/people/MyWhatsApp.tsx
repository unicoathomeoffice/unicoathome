'use client'
// /account and the phone app profile: my own WhatsApp number when it differs from my phone — every WhatsApp to me
// (assignments, team messages, Send details, trip details) then goes there.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Pencil } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { cx, phone as fmtPhone } from '@/lib/format'

export function MyWhatsApp({ phone, whatsapp, big = false }: { phone?: string | null; whatsapp?: string | null; big?: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const differs = !!whatsapp && whatsapp !== phone
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(differs ? whatsapp! : '')
  const [busy, setBusy] = useState(false)
  async function save(value: string) {
    setBusy(true)
    try {
      await api('/users/me', { method: 'PATCH', body: { whatsapp: value.trim() } })
      toast(value.trim() ? 'WhatsApp number saved — messages to you go there now' : 'WhatsApp messages go to your phone number', 'ok')
      setEdit(false)
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  if (!edit)
    return (
      <div className={cx('flex items-center justify-between gap-3', big ? 'py-3' : 'py-1.5')}>
        <div className="min-w-0">
          <div className={cx('text-slate-500', big ? 'text-[13px]' : 'text-[12.5px]')}>WhatsApp</div>
          <div className={cx('font-semibold', big ? 'text-[15px]' : 'text-[13.5px]')}>{differs ? fmtPhone(whatsapp) : 'Same as phone'}</div>
        </div>
        <button type="button" onClick={() => setEdit(true)} className={cx('inline-flex flex-none items-center gap-1.5 rounded-lg font-semibold text-primary-700 ring-1 ring-slate-200 hover:bg-primary-50', big ? 'h-11 px-4 text-sm' : 'h-8 px-2.5 text-[12.5px]')}>
          <Pencil size={13} /> Change
        </button>
      </div>
    )
  return (
    <div className={cx('flex flex-col gap-2', big ? 'py-3' : 'py-1.5')}>
      <label className="hc-label" htmlFor="my-wa">
        WhatsApp number (if different from {phone ? fmtPhone(phone) : 'your phone'})
      </label>
      <input id="my-wa" className={cx('hc-input', big && 'hc-input-lg')} value={v} onChange={(e) => setV(e.target.value)} inputMode="tel" placeholder="01XXX-XXXXXX" autoFocus />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => save(v)} className={cx('inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 font-semibold text-white hover:bg-primary-700 disabled:opacity-60', big ? 'h-11 text-sm' : 'h-8 text-[12.5px]')}>
          {busy && <Loader2 size={13} className="animate-spin" />} Save
        </button>
        {differs && (
          <button type="button" disabled={busy} onClick={() => save('')} className={cx('rounded-lg px-3 font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50', big ? 'h-11 text-sm' : 'h-8 text-[12.5px]')}>
            Use my phone instead
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => setEdit(false)} className={cx('rounded-lg px-3 font-semibold text-slate-500 hover:bg-slate-50', big ? 'h-11 text-sm' : 'h-8 text-[12.5px]')}>
          Cancel
        </button>
      </div>
    </div>
  )
}
