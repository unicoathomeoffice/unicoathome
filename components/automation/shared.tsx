'use client'
// Visit automation — the pieces the visit's Automation tab and the template maker share: the per-kind colours, a
// ticking clock, the countdown ring, and SetupEditor (time chips with delivery status, App / WhatsApp, Outbox or
// direct, the message bubble with its editor).
import { useEffect, useRef, useState } from 'react'
import { Bell, Check, CheckCheck, Clock3, Lock, MessageCircle, Pencil, Plus, RotateCcw, Send, ShieldCheck, X } from 'lucide-react'
import { cx, time as fmtTime } from '@/lib/format'
import { renderText } from '@/lib/templates'
import { deliveryOf, dueAt, EVE, HAS_APP, MAX_BEFORE_MIN, MAX_TIMES, PRESET_TIMES, REMINDER_PLACEHOLDERS, sortTimes, timeShort, type PersonKind, type SentMark } from '@/lib/reminders'

export const KIND_TONE: Record<PersonKind, { text: string; soft: string; solid: string; ring: string; stroke: string; bar: string }> = {
  PATIENT: { text: 'text-[#0F766E]', soft: 'bg-[#CCFBF1] text-[#0F766E]', solid: 'bg-[#0D9488] text-white', ring: 'ring-[#99F6E4]', stroke: '#0D9488', bar: 'bg-[#0D9488]' },
  STAFF: { text: 'text-primary-700', soft: 'bg-primary-50 text-primary-700', solid: 'bg-primary text-white', ring: 'ring-[#BAE6FD]', stroke: '#0090CA', bar: 'bg-primary' },
  DRIVER: { text: 'text-[#B45309]', soft: 'bg-[#FEF3C7] text-[#B45309]', solid: 'bg-[#D97706] text-white', ring: 'ring-[#FDE68A]', stroke: '#D97706', bar: 'bg-[#D97706]' },
  CAR_SUPERVISOR: { text: 'text-[#6D28D9]', soft: 'bg-[#EDE9FE] text-[#6D28D9]', solid: 'bg-[#7C3AED] text-white', ring: 'ring-[#DDD6FE]', stroke: '#7C3AED', bar: 'bg-[#7C3AED]' },
  SECURITY: { text: 'text-[#4338CA]', soft: 'bg-[#E0E7FF] text-[#4338CA]', solid: 'bg-[#4F46E5] text-white', ring: 'ring-[#C7D2FE]', stroke: '#4F46E5', bar: 'bg-[#4F46E5]' },
  COORDINATOR: { text: 'text-navy', soft: 'bg-[#E2E8F0] text-navy', solid: 'bg-navy text-white', ring: 'ring-[#CBD5E1]', stroke: '#1F3864', bar: 'bg-navy' },
  CUSTOM: { text: 'text-slate-700', soft: 'bg-slate-100 text-slate-700', solid: 'bg-slate-700 text-white', ring: 'ring-slate-200', stroke: '#475569', bar: 'bg-slate-600' },
}

/** A clock that ticks every second on the client only (null while the server markup is in place). */
export function useTick() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

const two = (n: number) => String(n).padStart(2, '0')
/** "1d 02:14:09" · "02:14:09" · "14:09" */
export function clockText(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  return d ? `${d}d ${two(h)}:${two(m)}:${two(s % 60)}` : h ? `${two(h)}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`
}

/** The ring around a person's next reminder: full when far away, empties as the time comes. */
export function Ring({ leftMs, spanMs, color, size = 58, children }: { leftMs: number | null; spanMs: number; color: string; size?: number; children?: React.ReactNode }) {
  const r = (size - 8) / 2
  const c = 2 * Math.PI * r
  const frac = leftMs == null ? 0 : Math.max(0, Math.min(1, leftMs / Math.max(1, spanMs)))
  return (
    <span className="relative inline-flex flex-none items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E2E8F0" strokeWidth="5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">{children}</span>
    </span>
  )
}

/** ✓ sent · ✓✓ delivered · blue ✓✓ read — and words for the rest. */
export function Delivery({ s, className }: { s: Pick<SentMark, 'state' | 'delivery'>; className?: string }) {
  const d = deliveryOf(s)
  const tone = { ok: 'text-[#15803D]', read: 'text-[#0284C7]', wait: 'text-[#B45309]', bad: 'text-[#B91C1C]', mute: 'text-slate-400' }[d.tone]
  return (
    <span className={cx('inline-flex items-center gap-0.5 font-semibold', tone, className)}>
      {d.ticks === 2 ? <CheckCheck size={13} /> : d.ticks === 1 ? <Check size={13} /> : d.tone === 'wait' ? <Clock3 size={12} /> : null}
      {d.label}
    </span>
  )
}

export type Setup = { on: boolean; times: number[]; app: boolean; wa: boolean; direct: boolean; body: string }

/**
 * One person's (or one role's) reminder choices. With `anchor` each time chip shows its clock time and, once it went
 * out, its delivery status.
 */
export function SetupEditor({
  kind,
  value,
  onChange,
  baseBody,
  vars,
  canApprove,
  disabled,
  anchor,
  marks = [],
  hasApp = HAS_APP[kind],
  waNote,
  now,
  gender,
}: {
  kind: PersonKind
  value: Setup
  onChange: (v: Setup) => void
  baseBody: string
  vars: Record<string, string>
  canApprove: boolean
  disabled?: boolean
  anchor?: string
  marks?: SentMark[]
  hasApp?: boolean
  /** why WhatsApp cannot reach them */
  waNote?: string
  now?: number | null
  /** known gender: the preview greets with Sir or Madam, as the sent message will */
  gender?: 'M' | 'F'
}) {
  const tone = KIND_TONE[kind]
  const [editing, setEditing] = useState(false)
  const [custom, setCustom] = useState(false)
  const [n, setN] = useState('45')
  const [unit, setUnit] = useState<'min' | 'h'>('min')
  const [open, setOpen] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)
  const set = (patch: Partial<Setup>) => onChange({ ...value, ...patch })
  const shown = sortTimes([...PRESET_TIMES.filter((t) => t !== 180 && t !== 5), ...value.times])
  const toggle = (t: number) => set({ times: value.times.includes(t) ? value.times.filter((x) => x !== t) : sortTimes([...value.times, t]).slice(0, MAX_TIMES) })
  const addCustom = () => {
    const v = Math.round(Number(n) * (unit === 'h' ? 60 : 1))
    if (!Number.isFinite(v) || v < 1 || v > MAX_BEFORE_MIN) return
    if (!value.times.includes(v)) set({ times: sortTimes([...value.times, v]).slice(0, MAX_TIMES) })
    setCustom(false)
  }
  const insert = (ph: string) => {
    const el = ta.current
    const at = el ? el.selectionStart : value.body.length
    const next = `${value.body.slice(0, at)}{${ph}}${value.body.slice(el ? el.selectionEnd : at)}`
    set({ body: next })
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + ph.length + 2, at + ph.length + 2)
    })
  }
  const own = value.body.trim() !== baseBody.trim()
  const filled = renderText(value.body, vars)
  const preview = gender ? filled.replace(/Sir\s*\/\s*Madam/g, gender === 'M' ? 'Sir' : 'Madam').replace(/স্যার\s*\/\s*ম্যাডাম/g, gender === 'M' ? 'স্যার' : 'ম্যাডাম') : filled

  return (
    <div className={cx('flex flex-col gap-3', !value.on && 'opacity-55')}>
      {/* when */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.05em] text-slate-500">
          <Clock3 size={12} /> Reminds
        </div>
        <div className="flex flex-wrap gap-1.5">
          {shown.map((t) => {
            const sel = value.times.includes(t)
            const due = anchor ? dueAt(anchor, t) : null
            const mark = anchor ? marks.find((m) => m.t === t && m.forAt === anchor) : undefined
            const past = !!due && now != null && due.getTime() <= now
            return (
              <button
                key={t}
                type="button"
                disabled={disabled || !value.on}
                aria-pressed={sel}
                onClick={() => toggle(t)}
                title={t === EVE ? 'The evening before the visit day, 8 PM' : `${t} minutes before`}
                className={cx(
                  'flex min-h-[44px] min-w-[70px] flex-col items-center justify-center rounded-xl px-2.5 py-1 text-center ring-1 transition disabled:cursor-default',
                  sel ? (mark || past ? 'bg-slate-50 ring-slate-200' : cx(tone.soft, tone.ring)) : 'bg-white text-slate-400 ring-slate-200 hover:bg-slate-50',
                )}
              >
                <span className={cx('text-[13px] font-bold leading-tight', sel && (mark || past) && 'text-slate-600')}>{timeShort(t)}</span>
                {sel &&
                  (mark ? (
                    <Delivery s={mark} className="text-[10.5px] leading-tight" />
                  ) : due ? (
                    <span className={cx('text-[10.5px] font-semibold leading-tight', past ? 'text-slate-400' : 'opacity-80')}>{past ? 'passed' : fmtTime(due)}</span>
                  ) : null)}
              </button>
            )
          })}
          {custom ? (
            <span className="flex h-[44px] items-center gap-1 rounded-xl bg-white px-2 ring-1 ring-slate-300">
              <input value={n} onChange={(e) => setN(e.target.value.replace(/[^\d.]/g, ''))} inputMode="numeric" className="w-10 bg-transparent text-center text-[13px] font-bold outline-none" aria-label="How long before" autoFocus onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustom())} />
              <select value={unit} onChange={(e) => setUnit(e.target.value as 'min' | 'h')} className="bg-transparent text-[12px] font-semibold text-slate-600 outline-none" aria-label="Unit">
                <option value="min">min</option>
                <option value="h">hours</option>
              </select>
              <button type="button" onClick={addCustom} className="flex size-7 items-center justify-center rounded-lg bg-primary text-white" aria-label="Add this time">
                <Check size={14} />
              </button>
              <button type="button" onClick={() => setCustom(false)} className="flex size-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Cancel">
                <X size={14} />
              </button>
            </span>
          ) : (
            !disabled &&
            value.on &&
            value.times.length < MAX_TIMES && (
              <button type="button" onClick={() => setCustom(true)} className="flex h-[44px] items-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-50">
                <Plus size={14} /> Other
              </button>
            )
          )}
        </div>
      </div>

      {/* how */}
      <div className="flex flex-wrap items-center gap-2">
        {hasApp && (
          <button type="button" disabled={disabled || !value.on} aria-pressed={value.app} onClick={() => set({ app: !value.app })} className={cx('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold ring-1 transition', value.app ? 'bg-[#EEF2FF] text-[#4338CA] ring-[#C7D2FE]' : 'bg-white text-slate-400 ring-slate-200')}>
            <Bell size={14} /> App
          </button>
        )}
        <button type="button" disabled={disabled || !value.on} aria-pressed={value.wa} onClick={() => set({ wa: !value.wa })} className={cx('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold ring-1 transition', value.wa ? 'bg-[#DCFCE7] text-[#15803D] ring-[#86EFAC]' : 'bg-white text-slate-400 ring-slate-200')}>
          <MessageCircle size={14} /> WhatsApp
        </button>
        {value.wa && (
          <span className="ml-auto inline-flex rounded-full bg-slate-100 p-[3px]" role="radiogroup" aria-label="How the WhatsApp is sent">
            <button type="button" role="radio" aria-checked={!value.direct} disabled={disabled || !value.on} onClick={() => set({ direct: false })} className={cx('inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold transition', !value.direct ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500')}>
              <ShieldCheck size={13} /> Ask in Outbox
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={value.direct}
              disabled={disabled || !value.on || (!canApprove && !value.direct)}
              onClick={() => set({ direct: true })}
              title={canApprove ? 'Goes out at its time without anyone approving it' : 'Only a person who may approve WhatsApp (super admin) can switch this on'}
              className={cx('inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold transition', value.direct ? 'bg-[#16A34A] text-white shadow-sm' : 'text-slate-500', !canApprove && !value.direct && 'cursor-not-allowed opacity-60')}
            >
              {!canApprove && !value.direct ? <Lock size={12} /> : <Send size={12} />} Send directly
            </button>
          </span>
        )}
      </div>
      {value.wa && waNote && <div className="-mt-1 rounded-lg bg-[#FFFBEB] px-2.5 py-1.5 text-[12px] font-medium text-[#B45309]">{waNote}</div>}

      {/* what */}
      {editing ? (
        <div>
          <textarea ref={ta} value={value.body} onChange={(e) => set({ body: e.target.value })} rows={7} maxLength={1500} className="hc-input w-full text-[13px] leading-[19px]" aria-label="Message" />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {REMINDER_PLACEHOLDERS.map((ph) => (
              <button key={ph} type="button" onClick={() => insert(ph)} className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 hover:bg-primary-50 hover:text-primary-700" title={vars[ph] ? `Now: ${vars[ph]}` : 'Filled in for each visit'}>
                {`{${ph}}`}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button type="button" onClick={() => setEditing(false)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-white">
              <Check size={14} /> Done
            </button>
            {own && (
              <button type="button" onClick={() => set({ body: baseBody })} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-100">
                <RotateCcw size={13} /> Back to the standard text
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="relative rounded-2xl rounded-tl-md bg-[#E7FCE3] px-3.5 py-2.5 ring-1 ring-[#C8EFC1]">
          <div className={cx('whitespace-pre-line text-[13px] leading-[19px] text-slate-800 [overflow-wrap:anywhere]', !open && 'line-clamp-4')} lang={kind === 'PATIENT' ? 'bn' : undefined}>
            {preview}
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[11.5px]">
            <button type="button" onClick={() => setOpen((v) => !v)} className="font-semibold text-[#15803D] hover:underline">
              {open ? 'Show less' : 'Show all'}
            </button>
            {own && <span className="rounded-full bg-white/80 px-1.5 py-px font-semibold text-[#B45309]">own text</span>}
            {!disabled && (
              <button type="button" onClick={() => (setEditing(true), setOpen(true))} className="ml-auto inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-primary-700">
                <Pencil size={12} /> Edit message
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
