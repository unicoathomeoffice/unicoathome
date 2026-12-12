'use client'
// Staff links → Send: the visit's details to one team member's WhatsApp. Tick the blocks (visit, notes, staff,
// transport, bill, their bag & checklist link) and the request's files to attach (H360 bill copy, prescription…); the
// text can be edited before sending. Everything waits in the Outbox for approval; the HC number is never in it.
import { AiTextarea } from '@/components/client/AiAssist'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Image as ImageIcon, Loader2, RotateCcw, Send } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

type Data = {
  to: { id: string; name: string; designation: string; phone: string } | null
  blocks: Record<string, string>
  list: { key: string; label: string; sub: string }[]
  files: { id: string; kind: string; name: string; filename: string; mime: string; size: number; at: string }[]
}

const DEFAULT_ON = ['visit', 'notes', 'team', 'transport', 'tubes', 'link']
const KIND: Record<string, string> = {
  INVOICE: 'Bill / invoice',
  RECEIPT: 'Receipt',
  PRESCRIPTION: 'Prescription',
  REPORT: 'Report',
  VISIT_REPORT: 'Visit report',
  REQUISITION: 'Car requisition',
  GATE_PASS: 'Gate pass',
  CLAIM: 'Claim',
  VOUCHER: 'Voucher',
  WOUND_PHOTO: 'Wound photo',
  DRESSING_PHOTO: 'Dressing photo',
  SAMPLE_LABEL: 'Sample label',
  PHOTO: 'Photo',
  EQUIPMENT: 'Equipment',
  WHATSAPP: 'WhatsApp file',
  OTHER: 'File',
}
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

export function SendDetails({ requestId, member, onClose }: { requestId: string; member: { id: string; name: string }; onClose: () => void }) {
  const toast = useToast()
  const router = useRouter()
  const [d, setD] = useState<Data | null>(null)
  const [on, setOn] = useState<string[]>(DEFAULT_ON)
  const [files, setFiles] = useState<string[]>([])
  const [text, setText] = useState('')
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<Data>(`/requests/${requestId}/send-details?userId=${member.id}`)
      .then(setD)
      .catch((e) => {
        toast(e.message, 'err')
        onClose()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, member.id])

  // the message from the ticked blocks, in the panel's order
  const composed = useMemo(() => {
    if (!d) return ''
    const first = (d.to?.name ?? member.name).split(' ').slice(0, /^dr\.?$/i.test((d.to?.name ?? member.name).split(' ')[0]) ? 2 : 1).join(' ')
    const parts = d.list.filter((b) => on.includes(b.key)).map((b) => d.blocks[b.key]).filter(Boolean)
    return [`Dear ${first},`, ...parts, '— Unico HomeCare'].join('\n\n')
  }, [d, on, member.name])
  useEffect(() => {
    if (!edited) setText(composed)
  }, [composed, edited])

  async function send() {
    if (!d?.to?.phone) return toast(`${member.name} has no mobile number — add it on their staff profile`, 'err')
    setBusy(true)
    try {
      const r = await api<{ queued: number; pending: number; skipped: string | null }>(`/requests/${requestId}/send-details`, { body: { userId: member.id, text, attachmentIds: files } })
      if (r.skipped) toast(`Not sent: ${r.skipped}`, 'err')
      else toast(r.pending ? `${r.queued} message${r.queued === 1 ? '' : 's'} waiting in the Outbox for approval` : `Sending ${r.queued} message${r.queued === 1 ? '' : 's'} to ${member.name}`, 'ok')
      router.refresh()
      onClose()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const toggle = (list: string[], set: (v: string[]) => void, k: string) => set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k])

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Send details to ${member.name}`}
      sub={d?.to ? [d.to.designation, d.to.phone ? `WhatsApp ${d.to.phone}` : 'No mobile number'].filter(Boolean).join(' · ') : 'Loading…'}
      width={600}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <span className="mr-auto text-[12px] text-slate-500">Waits in the Outbox for approval{files.length ? ` · ${files.length + 1} messages` : ''}</span>
          <button type="button" className={btnClass('o')} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btnClass('p')} disabled={busy || !d || !d.to?.phone || text.trim().length < 3} onClick={send}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send on WhatsApp
          </button>
        </div>
      }
    >
      {!d ? (
        <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
          <Loader2 size={18} className="animate-spin" /> Loading the visit details…
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {!d.to?.phone && <div className="rounded-lg bg-[#FEF2F2] px-3 py-2.5 text-[13px] text-[#B91C1C] ring-1 ring-[#FECACA]">{member.name} has no mobile number. Add it on their staff profile to send.</div>}

          <div>
            <div className="hc-label">What to include</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {d.list.map((b) => (
                <label key={b.key} className={cx('flex cursor-pointer items-start gap-2.5 rounded-lg px-3 py-2.5 ring-1', on.includes(b.key) ? 'bg-primary-50 ring-primary/40' : 'ring-slate-200 hover:bg-slate-50')}>
                  <input type="checkbox" className="mt-0.5 size-4 flex-none accent-[#0090CA]" checked={on.includes(b.key)} onChange={() => toggle(on, setOn, b.key)} />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold">{b.label}</span>
                    <span className="block text-[11.5px] leading-[15px] text-slate-500">{b.sub}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="hc-label">Attach files {files.length > 0 && <span className="font-normal normal-case text-slate-500">· {files.length} picked, each sent as its own message</span>}</div>
            {d.files.length ? (
              <div className="flex max-h-[220px] flex-col overflow-y-auto rounded-lg ring-1 ring-slate-200">
                {d.files.map((f) => (
                  <label key={f.id} className={cx('flex cursor-pointer items-center gap-2.5 border-b border-slate-100 px-3 py-2 last:border-0', files.includes(f.id) ? 'bg-primary-50' : 'hover:bg-slate-50')}>
                    <input type="checkbox" className="size-4 flex-none accent-[#0090CA]" checked={files.includes(f.id)} onChange={() => toggle(files, setFiles, f.id)} />
                    {f.mime.startsWith('image/') ? <ImageIcon size={16} className="flex-none text-slate-400" /> : <FileText size={16} className="flex-none text-slate-400" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{f.name}</span>
                      <span className="block text-[11.5px] text-slate-500">
                        {KIND[f.kind] ?? f.kind}
                        {f.size ? ` · ${kb(f.size)}` : ''}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[12.5px] text-slate-500">No files on this request yet. The H360 bill copy, prescriptions and reports appear here once added (Invoice / Attachments tabs).</div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <div className="hc-label">Message</div>
              {edited && (
                <button type="button" onClick={() => setEdited(false)} className="mb-1.5 inline-flex items-center gap-1 text-[12px] font-semibold text-primary-700 hover:underline">
                  <RotateCcw size={12} /> Back to the ticked details
                </button>
              )}
            </div>
            <AiTextarea aiRequestId={requestId} aiContext="message"
              className="hc-input min-h-[260px] font-mono text-[12.5px] leading-[19px]"
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setEdited(true)
              }}
            />
            <div className="mt-1 text-[11.5px] text-slate-500">
              {'{staffLink}'} becomes their own bag &amp; checklist link when sent · *bold* shows bold in WhatsApp · {text.length} chars
            </div>
          </div>
        </div>
      )}
    </Drawer>
  )
}
