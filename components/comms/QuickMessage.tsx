'use client'
// "Send a message": pick a ready type (staff request to HOD, bill request, types from Settings → Message types) or
// write your own, tick who gets it, edit the text, send. Every message waits in the Outbox for approval.
// Used on the request page (Drawer), the WhatsApp page (Drawer, with a visit search) and the phone app (full screen).
import { AiTextarea } from '@/components/client/AiAssist'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, MessageSquarePlus, Plus, Search, Send, X } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

type Recipient = { key: string; name: string; role: string; phone: string; on: boolean }
type Option = { id: string; name: string; text: string; recipients: Recipient[]; needsVisit: boolean; note?: string }
type Data = { options: Option[]; visit: { id: string; label: string } | null; free: boolean }

const CUSTOM = 'custom'
const newId = () => Math.random().toString(36).slice(2, 10)

export function QuickMessageForm({ requestId: initialId, mobile = false, pickVisit = false, onSent }: { requestId?: string | null; mobile?: boolean; /** WhatsApp page: search a visit first (optional) */ pickVisit?: boolean; onSent?: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const [requestId, setRequestId] = useState<string | null>(initialId ?? null)
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [typeId, setTypeId] = useState('')
  const [text, setText] = useState('')
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [extra, setExtra] = useState<{ id: string; name: string; phone: string }[]>([])
  const [busy, setBusy] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let live = true
    setData(null)
    setErr('')
    api<Data>(`/quick-messages${requestId ? `?requestId=${requestId}` : ''}`)
      .then((d) => {
        if (!live) return
        setData(d)
        const first = d.options.find((o) => o.recipients.length) ?? d.options[0]
        if (first) choose(first, d)
        else if (d.free) choose(null, d)
      })
      .catch((e) => live && setErr(e.message))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId])

  // the box grows with the text
  useEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, mobile ? 420 : 380)}px`
  }, [text, mobile])

  /** an own message may go to anyone any type lists (nobody ticked to start) */
  const everyone = (d: Data) => {
    const seen = new Map<string, Recipient>()
    for (const o of d.options) for (const p of o.recipients) if (!seen.has(p.key)) seen.set(p.key, p)
    return [...seen.values()]
  }
  function choose(o: Option | null, d = data) {
    if (!d) return
    setTypeId(o ? o.id : CUSTOM)
    setText(o ? o.text : 'Respected Sir/Madam,\n\n')
    setTicked(new Set(o ? o.recipients.filter((p) => p.on).map((p) => p.key) : []))
  }

  const opt = data?.options.find((o) => o.id === typeId) ?? null
  const people = data ? (typeId === CUSTOM ? everyone(data) : opt?.recipients ?? []) : []
  const extraOk = extra.filter((x) => x.name.trim().length >= 2 && x.phone.replace(/\D/g, '').length >= 10)
  const extraBad = extra.some((x) => (x.name.trim() || x.phone.trim()) && !extraOk.includes(x))
  const count = people.filter((p) => ticked.has(p.key)).length + extraOk.length
  const canSend = !!data && !!typeId && text.trim().length >= 2 && count > 0 && !extraBad && !busy

  async function send() {
    if (!canSend) return
    setBusy(true)
    try {
      const r = await api<{ queued: number }>('/quick-messages', {
        body: { typeId, requestId, text: text.trim(), to: people.filter((p) => ticked.has(p.key)).map((p) => p.key), extra: extraOk.length ? extraOk.map((x) => ({ name: x.name.trim(), phone: x.phone.trim() })) : undefined },
      })
      toast(`${r.queued} message${r.queued === 1 ? '' : 's'} waiting in WhatsApp for approval`, 'ok')
      setExtra([])
      router.refresh()
      onSent?.()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const sendBtn = (
    <button type="button" onClick={send} disabled={!canSend} className={btnClass('p', mobile ? 'lg' : 'md', 'w-full')}>
      {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />} {count ? `Send for approval · ${count}` : 'Send for approval'}
    </button>
  )

  return (
    <div className={cx('flex flex-col gap-4', mobile && 'pb-2')}>
      {pickVisit && <VisitPicker value={data?.visit ?? null} onPick={(id) => setRequestId(id)} />}
      {err ? (
        <div className="rounded-lg bg-[#FEF2F2] px-3 py-2.5 text-[13px] text-[#B91C1C]">{err}</div>
      ) : !data ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 size={20} className="animate-spin text-slate-400" />
        </div>
      ) : (
        <>
          {!pickVisit && data.visit && <div className="text-[13px] text-slate-500">About: <span className="font-semibold text-slate-700">{data.visit.label}</span></div>}
          <div>
            <span className="hc-label">Message</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {data.options.map((o) => (
                <TypeChip key={o.id} on={typeId === o.id} label={o.name} mobile={mobile} onClick={() => choose(o)} />
              ))}
              {data.free && <TypeChip on={typeId === CUSTOM} label="Other message" mobile={mobile} onClick={() => choose(null)} />}
            </div>
            {!data.options.length && !data.free && <div className="mt-2 text-[13px] text-slate-500">No ready messages for this visit.</div>}
            {pickVisit && !data.visit && <div className="mt-1.5 text-[12px] text-slate-500">Pick a visit above to see the messages about a visit.</div>}
          </div>

          {typeId && (
            <div>
              <span className="hc-label">Send to</span>
              {opt?.note && !people.length && <div className="mt-1 rounded-lg bg-[#FEF3C7] px-3 py-2 text-[13px] text-[#92400E]">{opt.note}</div>}
              <div className="mt-1 flex flex-col divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
                {people.map((p) => {
                  const on = ticked.has(p.key)
                  return (
                    <label key={p.key} className={cx('flex cursor-pointer items-center gap-3 px-3', mobile ? 'min-h-[52px]' : 'min-h-[44px]')}>
                      <input
                        type="checkbox"
                        className="size-[18px] accent-[#0090CA]"
                        checked={on}
                        onChange={() => {
                          const n = new Set(ticked)
                          if (on) n.delete(p.key)
                          else n.add(p.key)
                          setTicked(n)
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">{p.name}</span>
                        <span className="block truncate text-[12px] text-slate-500">{[p.role, p.phone].filter(Boolean).join(' · ')}</span>
                      </span>
                    </label>
                  )
                })}
                {!people.length && !opt?.note && <div className="px-3 py-2.5 text-[13px] text-slate-500">{data.free ? 'Nobody listed — add a number below.' : 'Nobody listed.'}</div>}
              </div>
              {data.free && (
                <div className="mt-2 flex flex-col gap-2">
                  {extra.map((x) => (
                    <div key={x.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                      <input className="hc-input h-9" placeholder="Name" value={x.name} onChange={(e) => setExtra(extra.map((y) => (y.id === x.id ? { ...y, name: e.target.value } : y)))} aria-label="Name" />
                      <input className="hc-input h-9" placeholder="WhatsApp 01XXXXXXXXX" inputMode="tel" value={x.phone} onChange={(e) => setExtra(extra.map((y) => (y.id === x.id ? { ...y, phone: e.target.value } : y)))} aria-label="WhatsApp number" />
                      <button type="button" onClick={() => setExtra(extra.filter((y) => y.id !== x.id))} className="flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-50 hover:text-[#B91C1C]" aria-label="Remove">
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                  {extra.length < 10 && (
                    <button type="button" onClick={() => setExtra([...extra, { id: newId(), name: '', phone: '' }])} className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-slate-300 px-3 text-[13px] font-semibold text-primary-700 hover:bg-primary-50">
                      <Plus size={15} /> Add a number
                    </button>
                  )}
                  {extraBad && <div className="text-[12px] text-[#B91C1C]">Give every added number a name and a full mobile number.</div>}
                </div>
              )}
            </div>
          )}

          {typeId && (
            <label className="block">
              <span className="hc-label">Text</span>
              <AiTextarea aiRequestId={initialId ?? undefined} aiContext="message" ref={ta} value={text} onChange={(e) => setText(e.target.value)} maxLength={1500} spellCheck className={cx('hc-input hc-scroll min-h-[160px] w-full resize-none py-2.5 leading-[21px]', mobile && 'hc-input-lg')} />
              <span className="mt-1 flex justify-between text-[12px] text-slate-400">
                <span>“Sir/Madam” becomes Sir or Madam for each person.</span>
                <span>{text.length}/1500</span>
              </span>
            </label>
          )}

          {mobile ? (
            <div className="sticky bottom-0 z-20 -mx-5 border-t border-slate-200 bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">{sendBtn}</div>
          ) : (
            sendBtn
          )}
          <p className="-mt-2 text-center text-[11.5px] text-slate-400">Each message waits in WhatsApp for an admin to approve it.</p>
        </>
      )}
    </div>
  )
}

function TypeChip({ on, label, mobile, onClick }: { on: boolean; label: string; mobile: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={cx('inline-flex items-center gap-1.5 rounded-full px-3.5 font-semibold ring-1 transition-colors', mobile ? 'h-11 text-[14px]' : 'h-9 text-[13px]', on ? 'bg-primary text-white ring-primary' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50')}>
      {on && <Check size={14} strokeWidth={3} />}
      {label}
    </button>
  )
}

/** WhatsApp page: find the visit the message is about (patient name, phone, UHID). */
function VisitPicker({ value, onPick }: { value: { id: string; label: string } | null; onPick: (id: string | null) => void }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<{ id: string; label: string; sub: string }[]>([])
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const s = q.trim()
    if (s.length < 2) return setRows([])
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const r = await api<{ items: any[] }>(`/requests?q=${encodeURIComponent(s)}&sort=created&limit=8`)
        setRows(r.items.map((x) => ({ id: String(x._id), label: x.patientSnapshot?.name ?? 'Visit', sub: [(x.services ?? []).map((v: any) => v.name).join(', '), x.scheduledAt ? new Date(x.scheduledAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short' }) : '', String(x.status ?? '').replace('_', ' ').toLowerCase()].filter(Boolean).join(' · ') })))
      } catch {
        setRows([])
      } finally {
        setLoading(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [q])
  if (value)
    return (
      <div className="flex items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 text-[13px]">
        <span className="min-w-0 flex-1 truncate">
          About: <span className="font-semibold">{value.label}</span>
        </span>
        <button type="button" onClick={() => onPick(null)} className="font-semibold text-primary-700 hover:underline">
          Change
        </button>
      </div>
    )
  return (
    <div>
      <span className="hc-label">About a visit (optional)</span>
      <div className="relative mt-1">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className="hc-input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Patient name, phone or UHID" />
        {loading && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" />}
      </div>
      {rows.length > 0 && (
        <div className="mt-1 flex flex-col divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
          {rows.map((r) => (
            <button key={r.id} type="button" onClick={() => (onPick(r.id), setQ(''), setRows([]))} className="px-3 py-2 text-left hover:bg-slate-50">
              <span className="block text-[13.5px] font-semibold">{r.label}</span>
              <span className="block text-[12px] text-slate-500">{r.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Button + drawer (request page, WhatsApp page). */
export function QuickMessageButton({ requestId, pickVisit = false, label = 'Send a message', variant = 'o' }: { requestId?: string; pickVisit?: boolean; label?: string; variant?: 'o' | 'p' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnClass(variant, 'sm')}>
        <MessageSquarePlus size={14} /> {label}
      </button>
      <Drawer open={open} onClose={() => setOpen(false)} title="Send a message" sub="Staff request to HOD, bill request, or your own — on WhatsApp after approval" width={520}>
        {open && <QuickMessageForm requestId={requestId} pickVisit={pickVisit} onSent={() => setOpen(false)} />}
      </Drawer>
    </>
  )
}

/** Visit desk row content on the request page (loads when the row is opened). */
export function QuickMessageCard({ requestId }: { requestId: string }) {
  const [key, setKey] = useState(0)
  return <QuickMessageForm key={key} requestId={requestId} onSent={() => setKey((k) => k + 1)} />
}
