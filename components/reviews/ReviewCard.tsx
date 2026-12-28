'use client'
// Reviews page: one patient review — stars, chips, comment, who / which visit — with the office's follow-up
// (New → Contacted → Resolved + a note) and, for 4–5 ★ with a comment, "Show on booking page". Both audited.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarDays, CheckCircle2, CircleDot, Clock3, Copy, Check, ExternalLink, Globe, Loader2, Phone, PhoneCall, Star, Stethoscope } from 'lucide-react'
import { api } from '@/components/client/api'
import { Toggle } from '@/components/client'
import { useToast } from '@/components/client/toast'
import { Avatar, btnClass, telUrl } from '@/components/ui'
import { cx } from '@/lib/format'
import { FEEDBACK_TAGS, RATING_WORD_EN } from '@/lib/feedback'
import type { FollowUpStatus, ReviewItem } from '@/lib/services/reviews'
import { ShareImage } from './ShareImage'

export function Stars({ n, size = 15 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={i <= n ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300'} />
      ))}
    </span>
  )
}

const STATUS: { value: FollowUpStatus; label: string; icon: typeof Phone; on: string }[] = [
  { value: 'NEW', label: 'New', icon: CircleDot, on: 'bg-[#FEE2E2] text-[#B91C1C] ring-[#FCA5A5]' },
  { value: 'CONTACTED', label: 'Contacted', icon: PhoneCall, on: 'bg-[#FEF3C7] text-[#B45309] ring-[#FCD34D]' },
  { value: 'RESOLVED', label: 'Resolved', icon: CheckCircle2, on: 'bg-[#DCFCE7] text-[#15803D] ring-[#86EFAC]' },
]

export function StatusBadge({ s }: { s: FollowUpStatus }) {
  const x = STATUS.find((v) => v.value === s) ?? STATUS[0]
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-bold ring-1', x.on)}>
      <x.icon size={12} /> {x.label}
    </span>
  )
}

export function ReviewCard({ r, canManage, followUp = false, phone }: { r: ReviewItem; canManage: boolean; followUp?: boolean; phone?: string }) {
  const router = useRouter()
  const toast = useToast()
  const [status, setStatus] = useState<FollowUpStatus>(r.followUp.status)
  const [note, setNote] = useState(r.followUp.note ?? '')
  const [busy, setBusy] = useState<'' | 'follow' | 'public'>('')
  const [pub, setPub] = useState(r.public)
  const dirty = status !== r.followUp.status || note.trim() !== (r.followUp.note ?? '')
  const low = r.rating <= 2
  const showFollow = followUp || low || r.followUp.status !== 'NEW' || !!r.followUp.note

  async function saveFollowUp() {
    setBusy('follow')
    try {
      await api(`/reviews/${r.id}`, { method: 'PATCH', body: { followUp: { status, note: note.trim() || undefined } } })
      toast(status === 'RESOLVED' ? 'Marked resolved' : 'Follow-up saved')
      router.refresh()
    } catch (e: any) {
      toast(e?.message ?? 'Could not save', 'err')
    } finally {
      setBusy('')
    }
  }
  async function togglePublic(v: boolean) {
    setBusy('public')
    setPub(v)
    try {
      await api(`/reviews/${r.id}`, { method: 'PATCH', body: { public: v } })
      toast(v ? 'Shown on the booking page (first name only)' : 'Hidden from the booking page')
      router.refresh()
    } catch (e: any) {
      setPub(!v)
      toast(e?.message ?? 'Could not change', 'err')
    } finally {
      setBusy('')
    }
  }

  return (
    <article className={cx('rounded-card bg-white shadow-card ring-1', low ? 'ring-[#FECACA]' : r.rating === 3 ? 'ring-[#FDE68A]' : 'ring-slate-200/60')}>
      <div className="px-5 pt-4">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2.5">
          {/* who, and how they rated — keeps its width; the buttons wrap below when the card is narrow */}
          <div className="flex min-w-[260px] flex-[1_1_320px] items-start gap-3">
            <Avatar name={r.patient} size={40} tone={low ? 'slate' : r.rating === 3 ? 'amber' : 'green'} />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-[14.5px] font-semibold text-slate-900" title={r.patient}>
                  {r.patient}
                </span>
                {r.uhid && <span className="flex-none text-[12px] text-slate-500">UHID {r.uhid}</span>}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <Stars n={r.rating} size={14} />
                <span className={cx('text-[12.5px] font-bold', low ? 'text-[#B91C1C]' : r.rating === 3 ? 'text-[#B45309]' : 'text-[#15803D]')}>
                  {r.rating}/5 · {RATING_WORD_EN[r.rating]}
                </span>
                {showFollow && <StatusBadge s={r.followUp.status} />}
                {r.public && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 text-[11.5px] font-bold text-primary-700 ring-1 ring-primary/20">
                    <Globe size={12} /> On booking page
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="ml-auto flex flex-none flex-wrap items-center gap-1.5">
            {/* a good review with words: a picture to share (first name only) */}
            {r.rating >= 4 && !!r.comment && <ShareImage r={r} phone={phone} />}
            {r.phone && (
              <a href={telUrl(r.phone)} className={btnClass('o', 'sm')} title={`Call ${r.phone}`}>
                <Phone size={14} /> Call
              </a>
            )}
            <Link href={`/requests/${r.id}`} className={btnClass('o', 'sm')} title="Open the visit">
              {r.requestNo} <ExternalLink size={13} />
            </Link>
          </div>
        </div>

        {/* the visit: service, day, team, when the feedback came */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-2.5 text-[12.5px] text-slate-600">
          {r.service && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Stethoscope size={14} className="flex-none text-slate-400" /> {r.service}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays size={14} className="flex-none text-slate-400" /> Visit {r.visitDay}
          </span>
          {r.staff.length > 0 && (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {r.staff.map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-0.5 pr-2 ring-1 ring-slate-200/70" title={s.designation ? `${s.name} · ${s.designation}` : s.name}>
                  <Avatar name={s.name} photo={s.photoUrl} size={20} />
                  <span className="font-medium text-slate-700">{s.name}</span>
                </span>
              ))}
            </span>
          )}
          {r.at && (
            <span className="ml-auto inline-flex items-center gap-1.5 text-slate-500">
              <Clock3 size={14} className="flex-none text-slate-400" /> {r.at}
            </span>
          )}
        </div>
      </div>

      <div className="px-5 pb-4 pt-2.5">
        {r.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {r.tags.map((t) => {
              const tag = FEEDBACK_TAGS.find((x) => x.key === t)
              return (
                <span key={t} className={cx('rounded-full px-2.5 py-0.5 text-[12px] font-semibold', tag?.good ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]')}>
                  {tag?.en ?? t}
                </span>
              )
            })}
          </div>
        )}
        {r.comment ? (
          <blockquote className={cx('mt-2 rounded-xl px-3.5 py-2.5 text-[14px] leading-[21px] text-slate-800 [overflow-wrap:anywhere]', low ? 'bg-[#FEF2F2]' : 'bg-slate-50')}>“{r.comment}”</blockquote>
        ) : (
          !r.tags.length && <div className="text-[13px] text-slate-400">Stars only — no chips or comment</div>
        )}
      </div>

      {/* the office's follow-up */}
      {showFollow && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[.05em] text-slate-500">Follow-up</span>
            {canManage ? (
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Follow-up status">
                {STATUS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={status === s.value}
                    onClick={() => setStatus(s.value)}
                    className={cx('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold ring-1 transition', status === s.value ? s.on : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}
                  >
                    <s.icon size={14} /> {s.label}
                  </button>
                ))}
              </div>
            ) : (
              <StatusBadge s={r.followUp.status} />
            )}
            {r.followUp.byName && (
              <span className="ml-auto text-[12px] text-slate-500">
                {r.followUp.byName} · {r.followUp.at}
              </span>
            )}
          </div>
          {canManage ? (
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-start">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={1000}
                placeholder="What was done — e.g. called the patient, apologised, spoke to the nurse…"
                className="hc-input min-h-[60px] flex-1 text-[13.5px]"
              />
              <button type="button" onClick={saveFollowUp} disabled={!dirty || busy === 'follow'} className={btnClass(status === 'RESOLVED' ? 'g' : 'p', 'md', 'sm:w-[120px]')}>
                {busy === 'follow' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save
              </button>
            </div>
          ) : (
            r.followUp.note && <div className="mt-2 whitespace-pre-line text-[13.5px] text-slate-700">{r.followUp.note}</div>
          )}
        </div>
      )}

      {/* show on the public booking page */}
      {canManage && !followUp && r.rating >= 4 && (
        <div className="flex items-center gap-3 border-t border-slate-100 px-5 py-3">
          <Globe size={16} className="text-slate-400" />
          <div className="min-w-0 flex-1 text-[13px]">
            <div className="font-semibold text-slate-700">Show on booking page</div>
            <div className="text-[12px] text-slate-500">{r.canPublish ? 'As a patient review with the first name only — nothing else about the patient.' : 'Needs a written comment to be shown.'}</div>
          </div>
          {busy === 'public' && <Loader2 size={15} className="animate-spin text-slate-400" />}
          <Toggle on={pub} onChange={togglePublic} disabled={!r.canPublish || busy === 'public'} label="Show on booking page" />
        </div>
      )}
    </article>
  )
}

/** Waiting tab: copy this visit's own feedback link (made on demand). */
export function CopyLinkButton({ id }: { id: string }) {
  const toast = useToast()
  const [state, setState] = useState<'' | 'busy' | 'done'>('')
  return (
    <button
      type="button"
      className={btnClass('o', 'sm')}
      disabled={state === 'busy'}
      title="Copy the patient's own feedback link"
      onClick={async () => {
        setState('busy')
        try {
          const { link } = await api<{ link: string }>(`/reviews/${id}/link`)
          await navigator.clipboard.writeText(link)
          toast('Feedback link copied')
          setState('done')
          setTimeout(() => setState(''), 1800)
        } catch (e: any) {
          toast(e?.message ?? 'Could not copy the link', 'err')
          setState('')
        }
      }}
    >
      {state === 'busy' ? <Loader2 size={14} className="animate-spin" /> : state === 'done' ? <Check size={14} /> : <Copy size={14} />} {state === 'done' ? 'Copied' : 'Link'}
    </button>
  )
}
