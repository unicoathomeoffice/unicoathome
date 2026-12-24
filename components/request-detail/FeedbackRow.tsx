'use client'
// Request page → Visit wrap-up → "Patient feedback": what the patient said on their feedback page (stars, tags,
// comment) and whether they were thanked, or — while waiting — the visit's own feedback link to copy / open / send.
import { useState } from 'react'
import { Check, Copy, ExternalLink, Star } from 'lucide-react'
import { WhatsAppButton } from '@/components/client'
import { useToast } from '@/components/client/toast'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import { FEEDBACK_TAGS, RATING_WORD_EN } from '@/lib/feedback'

export type FeedbackRowData = {
  rating: number | null
  comment?: string | null
  tags?: string[]
  at?: string | null // "24 Dec · 2:38 PM"
  link: string
  /** "sent ✓ 11:18 AM", "waiting in the Outbox", … for the visit-completed message (feedback link) */
  requestSent?: string | null
  /** the same for the thank-you after the feedback */
  thanksSent?: string | null
  canSend: boolean
  /** the office's follow-up on the Reviews page (low ratings) */
  followUp?: { status: string; note?: string; by?: string } | null
  /** shown on the public booking page */
  isPublic?: boolean
}

export function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={i <= n ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300'} />
      ))}
    </span>
  )
}

export function FeedbackRow({ requestId, d }: { requestId: string; d: FeedbackRowData }) {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(d.link)
      setCopied(true)
      toast('Feedback link copied')
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast('Could not copy — select the link and copy it', 'err')
    }
  }
  const linkBox = (
    <div className="mt-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-[.05em] text-slate-500">This patient&apos;s feedback link</div>
      <div className="mt-1 flex items-center gap-1.5">
        <input readOnly value={d.link} onFocus={(e) => e.currentTarget.select()} className="hc-input h-9 min-w-0 flex-1 text-[12.5px]" aria-label="Feedback link" />
        <button type="button" onClick={copy} className={btnClass('o', 'sm', 'h-9 flex-none')} title="Copy the link">
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </button>
        <a href={d.link} target="_blank" rel="noreferrer" className={btnClass('o', 'sm', 'h-9 flex-none')} title="Open the patient's page (what they see)">
          <ExternalLink size={14} />
        </a>
      </div>
      <div className="mt-1 text-[11.5px] text-slate-500">Opens their own page in Bangla, greeted by name. Paste it in an SMS or a chat if WhatsApp did not reach them.</div>
    </div>
  )

  if (!d.rating)
    return (
      <div className="text-[13px]">
        <div className="text-slate-600">Feedback request: {d.requestSent ?? <span className="text-slate-400">not sent yet</span>}</div>
        {linkBox}
        {d.canSend && (
          <WhatsAppButton requestId={requestId} templateKey="patient_completed" kind="g" size="sm" className="mt-3 w-full">
            Send feedback request on WhatsApp
          </WhatsAppButton>
        )}
      </div>
    )

  const good = d.rating >= 4
  return (
    <div className="text-[13px]">
      <div className={cx('rounded-xl px-3.5 py-3 ring-1', good ? 'bg-[#F0FDF4] ring-[#BBF7D0]' : d.rating <= 2 ? 'bg-[#FEF2F2] ring-[#FECACA]' : 'bg-[#FFFBEB] ring-[#FDE68A]')}>
        <div className="flex items-center gap-2">
          <Stars n={d.rating} size={18} />
          <span className="font-bold">{d.rating}/5 · {RATING_WORD_EN[d.rating]}</span>
          {d.at && <span className="ml-auto text-[12px] text-slate-500">{d.at}</span>}
        </div>
        {(d.tags ?? []).length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {d.tags!.map((k) => {
              const t = FEEDBACK_TAGS.find((x) => x.key === k)
              return (
                <span key={k} className={cx('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', t?.good ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]')}>
                  {t?.en ?? k}
                </span>
              )
            })}
          </div>
        )}
        {d.comment ? (
          <blockquote className="mt-2 border-l-2 border-slate-300 pl-2.5 text-[13px] leading-[19px] text-slate-700 [overflow-wrap:anywhere]">“{d.comment}”</blockquote>
        ) : (
          <div className="mt-1.5 text-[12px] text-slate-400">No comment written</div>
        )}
      </div>
      <div className="mt-2 text-slate-600">Thank-you to the patient: {d.thanksSent ?? <span className="text-slate-400">not sent (no WhatsApp / email, or switched off in Templates)</span>}</div>
      {(d.followUp || d.rating <= 2) && (
        <div className="mt-1 text-slate-600">
          Follow-up:{' '}
          <span className={cx('font-semibold', d.followUp?.status === 'RESOLVED' ? 'text-[#15803D]' : d.followUp?.status === 'CONTACTED' ? 'text-[#B45309]' : 'text-[#B91C1C]')}>
            {d.followUp?.status === 'RESOLVED' ? 'Resolved' : d.followUp?.status === 'CONTACTED' ? 'Contacted' : 'Not handled yet'}
          </span>
          {d.followUp?.by && <span className="text-slate-500"> · {d.followUp.by}</span>}
          {d.followUp?.note && <div className="mt-0.5 whitespace-pre-line text-[12.5px] text-slate-500">{d.followUp.note}</div>}
        </div>
      )}
      {d.isPublic && <div className="mt-1 text-slate-600">Shown on the booking page (first name only)</div>}
      <a href="/reviews" className="mt-1.5 inline-block text-[12.5px] font-semibold text-primary-700 hover:underline">
        Manage in Reviews →
      </a>
    </div>
  )
}
