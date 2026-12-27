'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { X, Loader2, MessageCircle, Timer, CarFront } from 'lucide-react'
import { api, useAction } from './api'
import { btnClass, type BtnKind } from '@/components/ui'
import { cx, mmss } from '@/lib/format'
import { isScanned } from '@/components/scanner/output'

export { api, useAction, stamp } from './api'
export { useToast } from './toast'

// ---------------------------------------------------------------- ActionButton
/** Button that POSTs to the API, toasts and refreshes. `confirm` shows a browser confirm first. */
export function ActionButton({
  path,
  body,
  method,
  children,
  kind = 'p',
  size = 'md',
  success,
  confirm,
  className,
  redirect,
  disabled,
  onDone,
}: {
  path: string
  body?: unknown
  method?: string
  children: ReactNode
  kind?: BtnKind
  size?: 'sm' | 'md' | 'lg' | 'xl'
  success?: string
  confirm?: string
  className?: string
  redirect?: string
  disabled?: boolean
  onDone?: (r: any) => void
}) {
  const { run, busy } = useAction()
  return (
    <button
      type="button"
      disabled={busy || disabled}
      className={btnClass(disabled ? 'd' : kind, size, className)}
      onClick={async () => {
        if (confirm && !window.confirm(confirm)) return
        const r = await run(() => api(path, { method: method ?? 'POST', body: body ?? {} }), success, { redirect })
        if (r !== undefined) onDone?.(r)
      }}
    >
      {busy && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  )
}

// ---------------------------------------------------------------- Drawer (web) & Sheet (mobile)
// Rendered into <body>: a `position: fixed` overlay inside a transformed / filtered / blurred ancestor (hover-lift cards,
// the page enter animation, blurred bars) is trapped in that box — it dimmed only part of the page and squeezed the drawer.
let locks = 0
export function Overlay({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setHost(document.body)
    // no page scrolling behind an open drawer / sheet (counted, so nested overlays restore it correctly)
    if (locks++ === 0) document.documentElement.style.overflow = 'hidden'
    return () => {
      if (--locks === 0) document.documentElement.style.overflow = ''
    }
  }, [])
  return host ? createPortal(children, host) : null
}

export function Drawer({ open, onClose, title, sub, children, footer, width = 520 }: { open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <Overlay>
      <div className="fixed inset-0 z-50">
        <div className="absolute inset-0 bg-slate-900/35" onClick={onClose} />
        <div className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-drawer" style={{ maxWidth: width }}>
          <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-5">
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold">{title}</div>
              {sub && <div className="mt-0.5 text-[13px] text-slate-500">{sub}</div>}
            </div>
            <button onClick={onClose} className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50" aria-label="Close">
              <X size={16} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div className="flex items-center gap-3 border-t border-slate-200 px-6 py-4">{footer}</div>}
        </div>
      </div>
    </Overlay>
  )
}

export function Sheet({ open, onClose, title, sub, children, footer }: { open: boolean; onClose: () => void; title?: ReactNode; sub?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null
  return (
    <Overlay>
      <div className="fixed inset-0 z-50 flex items-end justify-center">
        <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
        <div className="relative flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-2xl bg-white shadow-sheet">
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-slate-300" />
          {(title || sub) && (
            <div className="px-5 pb-2 pt-3">
              {title && <div className="text-[19px] font-bold">{title}</div>}
              {sub && <div className="mt-0.5 text-[13px] text-slate-500">{sub}</div>}
            </div>
          )}
          <div className="flex-1 overflow-y-auto px-5 py-3">{children}</div>
          {footer && <div className="flex gap-2.5 border-t border-slate-200 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">{footer}</div>}
        </div>
      </div>
    </Overlay>
  )
}

// ---------------------------------------------------------------- Toggle
export function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cx('relative h-8 w-[52px] flex-none rounded-full transition disabled:opacity-50', on ? 'bg-primary' : 'bg-slate-300')}
    >
      <span className={cx('absolute top-[3px] size-[26px] rounded-full bg-white shadow transition-all', on ? 'left-[23px]' : 'left-[3px]')} />
    </button>
  )
}

/** Segmented control (design `seg`) */
export function Segmented<T extends string>({ items, value, onChange, h = 36 }: { items: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; h?: number }) {
  return (
    <div className="flex gap-[3px] rounded-[10px] bg-slate-200 p-[3px]">
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          onClick={() => onChange(i.value)}
          className={cx('flex flex-1 items-center justify-center whitespace-nowrap rounded-lg px-2 text-sm font-semibold', i.value === value ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,.1)]' : 'text-slate-500')}
          style={{ height: h }}
        >
          {i.label}
        </button>
      ))}
    </div>
  )
}

/** Multi-select chip picker */
export function ChipPicker({ options, value, onChange, max }: { options: { value: string; label: string }[] | string[]; value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
  return (
    <div className="flex flex-wrap gap-2">
      {opts.map((o) => {
        const on = value.includes(o.value)
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : max === 1 ? [o.value] : [...value, o.value])}
            className={cx('inline-flex min-h-9 items-center rounded-full px-3.5 text-[13px] font-semibold transition', on ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-700 hover:border-primary')}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- WhatsApp (deep link tier 1)
/**
 * Prepares a templated WhatsApp message on the server (logged), opens wa.me, then asks the
 * user to confirm they tapped Send (records SENT_CONFIRMED).
 */
export function WhatsAppButton({
  requestId,
  patientId,
  templateKey,
  to = 'patient',
  staffId,
  phone,
  text,
  extra,
  children,
  kind = 'o',
  size = 'md',
  className,
}: {
  requestId?: string
  patientId?: string
  templateKey?: string
  to?: 'patient' | 'staff' | 'custom'
  staffId?: string
  phone?: string
  text?: string
  /** more fields for /messages/whatsapp (e.g. { bkash: true }) */
  extra?: Record<string, unknown>
  children?: ReactNode
  kind?: BtnKind
  size?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
}) {
  const { run, busy, toast } = useAction()
  const [pending, setPending] = useState<{ logId: string } | null>(null)
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className={btnClass(kind, size, className)}
        onClick={async () => {
          const r = await run(() => api<{ url: string; logId: string }>('/messages/whatsapp', { body: { ...extra, requestId, patientId, templateKey, to, staffId, phone, text } }), undefined, { refresh: false })
          if (!r) return
          window.open(r.url, '_blank')
          setPending({ logId: r.logId })
        }}
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} />}
        {children ?? 'WhatsApp'}
      </button>
      {pending && (
        <Overlay>
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
              <div className="text-[17px] font-bold">Did you send it?</div>
              <div className="mt-1 text-sm text-slate-500">WhatsApp opened with the message filled in. Confirm once you tapped Send, so it is logged on the record.</div>
              <div className="mt-4 flex gap-2">
                <button className={btnClass('o', 'md', 'flex-1')} onClick={() => setPending(null)}>
                  Not sent
                </button>
                <button
                  className={btnClass('g', 'md', 'flex-1')}
                  onClick={async () => {
                    await api(`/messages/${pending.logId}`, { method: 'PATCH', body: { status: 'SENT_CONFIRMED' } }).catch(() => {})
                    setPending(null)
                    toast('WhatsApp message logged')
                  }}
                >
                  I sent it
                </button>
              </div>
            </div>
          </div>
        </Overlay>
      )}
    </>
  )
}

// ---------------------------------------------------------------- timers
/** Ticking clock that is null during SSR/hydration, so server and client markup always match. */
function useNow() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

/** Live mm:ss elapsed since `from` (TimerWidget core) */
export function Elapsed({ from, className }: { from: string | Date; className?: string }) {
  const now = useNow()
  if (now == null) return <span className={className} suppressHydrationWarning>--:--</span>
  const sec = Math.max(0, (now - new Date(from).getTime()) / 1000)
  const h = Math.floor(sec / 3600)
  return <span className={className}>{h ? `${h}:${mmss(sec % 3600)}` : mmss(sec)}</span>
}

/** Live countdown to `to`; shows "Overdue mm:ss" after. */
export function Countdown({ to, className, overdueClassName }: { to: string | Date; className?: string; overdueClassName?: string }) {
  const now = useNow()
  if (now == null) return <span className={className} suppressHydrationWarning>--:--</span>
  const sec = (new Date(to).getTime() - now) / 1000
  if (sec < 0) return <span className={overdueClassName ?? className}>-{mmss(-sec)}</span>
  const h = Math.floor(sec / 3600)
  return <span className={className}>{h ? `${h}h ${Math.floor((sec % 3600) / 60)}m` : mmss(sec)}</span>
}

/** "2d 18:27:45" / "18:27:45" from seconds. */
export function fmtCountdown(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  const d = Math.floor(s / 86400)
  const hms = [Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':')
  return d ? `${d}d ${hms}` : hms
}

/**
 * Live countdown to a visit, ticking every second in the browser (no server calls):
 * "Starts in 2d 18:27:45" (blue; amber within 2 h) → red "Late 00:12:30" until check-in → green "In progress 00:35:10".
 * Finished / cancelled visits show nothing.
 */
export function VisitCountdown({ at, checkInAt, status, size = 'md', className }: { at: string | null; checkInAt?: string | null; status: string; size?: 'sm' | 'md' | 'lg' | 'card'; className?: string }) {
  const now = useNow()
  if (!at || ['COMPLETED', 'CLOSED', 'CANCELLED'].includes(status)) return null
  if (size === 'lg' || size === 'card') return <CountdownTiles at={at} checkInAt={checkInAt} status={status} now={now} big={size === 'lg'} className={className} />
  const base = cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-bold tabular-nums', size === 'sm' ? 'h-[22px] px-2 text-[11px]' : 'h-8 px-3 text-[13px]', className)
  if (now == null)
    return (
      <span className={cx(base, 'bg-slate-100 text-slate-500')} suppressHydrationWarning>
        ⏱ --:--:--
      </span>
    )
  if (checkInAt || status === 'IN_PROGRESS') {
    const from = new Date(checkInAt ?? at).getTime()
    return <span className={cx(base, 'bg-[#DCFCE7] text-[#15803D]')}>● In progress {fmtCountdown((now - from) / 1000)}</span>
  }
  const sec = (new Date(at).getTime() - now) / 1000
  if (sec < 0) return <span className={cx(base, 'bg-[#FEE2E2] text-[#B91C1C]')}>⏱ Late {fmtCountdown(-sec)}</span>
  const soon = sec < 2 * 3600
  return <span className={cx(base, soon ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-primary-50 text-primary-700')}>⏱ {size === 'sm' ? '' : 'Starts in '}{fmtCountdown(sec)}</span>
}

/** One digit tile that slides in whenever its value changes (keyed by the value). */
function Tile({ v, label, big, tone }: { v: string; label: string; big: boolean; tone: string }) {
  return (
    <span className="flex flex-col items-center">
      <span className={cx('relative overflow-hidden rounded-lg bg-white/90 font-extrabold tabular-nums shadow-[0_1px_2px_rgba(15,23,42,.08)] ring-1 ring-black/5', big ? 'min-w-[34px] px-1 text-[20px] leading-6' : 'min-w-[30px] px-1 text-[16px] leading-6', tone)}>
        <span key={v} className="hc-tick block text-center">
          {v}
        </span>
      </span>
      {big && <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[.08em] opacity-70">{label}</span>}
    </span>
  )
}

/** Large countdown with digit tiles — the request page top bar (`big`) and the board cards. */
function CountdownTiles({ at, checkInAt, status, now, big, className }: { at: string; checkInAt?: string | null; status: string; now: number | null; big: boolean; className?: string }) {
  const started = !!checkInAt || status === 'IN_PROGRESS'
  const sec = now == null ? null : started ? (now - new Date(checkInAt ?? at).getTime()) / 1000 : (new Date(at).getTime() - now) / 1000
  const late = !started && sec != null && sec < 0
  const s = sec == null ? 0 : Math.floor(Math.abs(sec))
  const d = Math.floor(s / 86400)
  const parts = [Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => (sec == null ? '--' : String(n).padStart(2, '0')))
  const urgent = !started && sec != null && (late || sec < 15 * 60)
  const theme = started
    ? { wrap: 'bg-[#DCFCE7] text-[#15803D] ring-[#86EFAC]', tile: 'text-[#166534]', label: 'In progress' }
    : late
      ? { wrap: 'bg-[#FEE2E2] text-[#B91C1C] ring-[#FCA5A5]', tile: 'text-[#991B1B]', label: 'Late by' }
      : sec != null && sec < 2 * 3600
        ? { wrap: 'bg-[#FEF3C7] text-[#B45309] ring-[#FCD34D]', tile: 'text-[#92400E]', label: 'Starts in' }
        : { wrap: 'bg-white text-[#33476B] ring-[#D3DCEA]', tile: 'text-navy !bg-[#F2F5FA]', label: 'Starts in' }
  const colon = <span className={cx('hc-blink font-extrabold', big ? 'text-[18px] leading-6' : 'text-[13px]')}>:</span>
  if (!big) {
    // board card (narrow column): a coloured glass panel — label + start time, frosted digit tiles with units
    // ("2d 17:53:41"), and a bar that fills over the last 24 h before the visit.
    // one flat colour per state — no gradient
    const fill = started ? 'bg-[#16A34A]' : late ? 'bg-[#DC2626]' : sec != null && sec < 2 * 3600 ? 'bg-[#D97706]' : 'bg-[#0090CA]'
    const target = new Date(started ? (checkInAt ?? at) : at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' })
    const [clockPart, ampm] = target.split(' ')
    const pct = started || late ? 100 : sec == null ? 0 : Math.max(4, Math.min(100, 100 - (sec / 86400) * 100))
    const tile = (v: string, unit: string) => (
      <span className="flex min-w-0 flex-1 flex-col items-center">
        <span className="w-full overflow-hidden rounded-md bg-white/20 text-center text-[15px] font-black leading-[24px] tabular-nums text-white">
          <span key={v} className="hc-tick block">
            {v}
          </span>
        </span>
        <span className="mt-px text-[8.5px] font-bold uppercase tracking-[.1em] text-white/75">{unit}</span>
      </span>
    )
    const sep = <span className="hc-blink flex-none self-start text-[13px] font-black leading-[24px] text-white/80">:</span>
    return (
      <span className={cx('flex w-full min-w-0 flex-col gap-1.5 rounded-xl px-2.5 pb-2 pt-1.5 text-white shadow-[0_3px_10px_rgba(15,23,42,.16)]', fill, urgent && 'hc-pulse', className)} suppressHydrationWarning>
        {/* the visit time, large — the thing to catch at a glance */}
        <span className="flex items-baseline justify-between gap-1">
          <span className="whitespace-nowrap text-[9.5px] font-extrabold uppercase tracking-[.08em] text-white/85">{started ? 'Started' : late ? 'Was due' : 'Visit at'}</span>
          <span className="whitespace-nowrap font-black tabular-nums leading-none">
            <span className="text-[22px]">{clockPart}</span>
            <span className="ml-0.5 text-[11px] font-extrabold">{ampm}</span>
          </span>
        </span>
        <span className="h-px w-full bg-white/25" />
        <span className="text-[9.5px] font-extrabold uppercase tracking-[.08em] text-white/85">{theme.label}</span>
        <span className="-mt-1 flex w-full min-w-0 items-start gap-1">
          {d > 0 && sec != null && (
            <>
              {tile(String(d), d === 1 ? 'day' : 'days')}
              <span className="w-px flex-none" />
            </>
          )}
          {tile(parts[0], 'hrs')}
          {sep}
          {tile(parts[1], 'min')}
          {sep}
          {tile(parts[2], 'sec')}
        </span>
        {!started && (
          <span className="h-1 w-full overflow-hidden rounded-full bg-white/25" title="How close the visit is (last 24 hours)">
            <span className="block h-full rounded-full bg-white transition-[width] duration-1000" style={{ width: `${pct}%` }} />
          </span>
        )}
      </span>
    )
  }
  return (
    <span
      // big (request page top bar): the label sits above the digits, so the clock is narrow enough for one line
      className={cx('relative inline-flex rounded-xl ring-1', big ? 'flex-col items-center gap-0.5 px-2.5 pb-1 pt-1' : 'w-full items-center justify-between gap-2 px-2.5 py-1.5', theme.wrap, urgent && 'hc-pulse', className)}
      suppressHydrationWarning
    >
      <span className={cx('inline-flex items-center gap-1 whitespace-nowrap font-semibold', big ? 'text-[11px] leading-[13px]' : 'text-[11.5px]')}>
        <Timer size={12} strokeWidth={2.4} className="flex-none" /> {theme.label}
      </span>
      <span className="flex items-start gap-1">
        {d > 0 && <Tile v={sec == null ? '-' : String(d)} label="days" big={big} tone={theme.tile} />}
        {d > 0 && <span className={cx('font-bold', big ? 'pt-1 text-[13px]' : 'text-[12px] leading-6')}>d</span>}
        <Tile v={parts[0]} label="hrs" big={big} tone={theme.tile} />
        {colon}
        <Tile v={parts[1]} label="min" big={big} tone={theme.tile} />
        {colon}
        <Tile v={parts[2]} label="sec" big={big} tone={theme.tile} />
      </span>
    </span>
  )
}

/**
 * Live countdown to the Unico car's pick-up time (request page top bar, next to "Starts in"):
 * "Car pick-up 6:00 PM · 05:49:12" (violet; amber within 30 min) → red "Pick-up late 00:04:10" until the team leaves.
 * Gone once the team is on the way (`leftAt`) or the visit is finished / cancelled.
 */
export function PickupCountdown({ at, leftAt, status, size = 'md', className }: { at: string | null; leftAt?: string | null; status: string; size?: 'md' | 'lg'; className?: string }) {
  const now = useNow()
  if (!at || leftAt || ['EN_ROUTE', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'CANCELLED'].includes(status)) return null
  const big = size === 'lg'
  const sec = now == null ? null : (new Date(at).getTime() - now) / 1000
  const late = sec != null && sec < 0
  const s = sec == null ? 0 : Math.floor(Math.abs(sec))
  const d = Math.floor(s / 86400)
  const parts = [Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => (sec == null ? '--' : String(n).padStart(2, '0')))
  const soon = sec != null && !late && sec < 30 * 60
  const theme = late ? { wrap: 'bg-[#FEE2E2] text-[#B91C1C] ring-[#FCA5A5]', tile: 'text-[#991B1B]' } : soon ? { wrap: 'bg-[#FEF3C7] text-[#B45309] ring-[#FCD34D]', tile: 'text-[#92400E]' } : { wrap: 'bg-white text-[#33476B] ring-[#D3DCEA]', tile: 'text-navy !bg-[#F2F5FA]' }
  const when = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' })
  if (!big)
    return (
      <span className={cx('inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-bold tabular-nums ring-1', theme.wrap, className)} suppressHydrationWarning>
        🚗 {late ? `Pick-up late ${fmtCountdown(s)}` : `Pick-up ${when} · ${sec == null ? '--:--:--' : fmtCountdown(s)}`}
      </span>
    )
  const colon = <span className="hc-blink text-[18px] font-extrabold leading-6">:</span>
  return (
    <span className={cx('relative inline-flex flex-col items-center gap-0.5 rounded-xl px-2.5 pb-1 pt-1 ring-1', theme.wrap, (late || soon) && 'hc-pulse', className)} suppressHydrationWarning title={`Unico car pick-up at ${when}`}>
      {/* label and pick-up time above the digits (narrow enough for one line in the top bar) */}
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold leading-[13px]">
        <CarFront size={12} strokeWidth={2.4} className="flex-none" /> {late ? 'Pick-up late' : 'Car pick-up'} · {when}
      </span>
      <span className="flex items-start gap-1">
        {d > 0 && <Tile v={String(d)} label="days" big tone={theme.tile} />}
        {d > 0 && <span className="pt-1 text-[13px] font-bold">d</span>}
        <Tile v={parts[0]} label="hrs" big tone={theme.tile} />
        {colon}
        <Tile v={parts[1]} label="min" big tone={theme.tile} />
        {colon}
        <Tile v={parts[2]} label="sec" big tone={theme.tile} />
      </span>
    </span>
  )
}

/**
 * True once nobody has moved the mouse, typed, scrolled or touched the page for `ms` (default 5 min). A screen left
 * open on a desk then stops asking the server for updates (saves Vercel CPU); `onBack` runs when someone returns.
 */
export function useIdle(ms = 5 * 60_000, onBack?: () => void) {
  const [idle, setIdle] = useState(false)
  const idleRef = useRef(false)
  const back = useRef(onBack)
  back.current = onBack
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const arm = () => {
      clearTimeout(t)
      if (idleRef.current) {
        idleRef.current = false
        setIdle(false)
        back.current?.()
      }
      t = setTimeout(() => {
        idleRef.current = true
        setIdle(true)
      }, ms)
    }
    const evs = ['mousemove', 'keydown', 'scroll', 'touchstart', 'pointerdown'] as const
    evs.forEach((e) => window.addEventListener(e, arm, { passive: true }))
    arm()
    return () => {
      clearTimeout(t)
      evs.forEach((e) => window.removeEventListener(e, arm))
    }
  }, [ms])
  return idle
}

/** Re-fetches server components every `seconds` while the tab is visible and someone is using it (stops after
 *  5 idle minutes, refreshes once as soon as they are back). */
export function AutoRefresh({ seconds = 45 }: { seconds?: number }) {
  const router = useRouter()
  const idleRef = useRef(false)
  idleRef.current = useIdle(5 * 60_000, () => router.refresh())
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && !idleRef.current) router.refresh()
    }, seconds * 1000)
    return () => clearInterval(t)
  }, [router, seconds])
  return null
}

/** Unread notifications badge that polls /api/v1/notifications?unread=1 */
export function UnreadBadge({ initial, className }: { initial: number; className?: string }) {
  const [n, setN] = useState(initial)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) first.current = false
    const t = setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const r = await api<{ unread: number }>('/notifications?unread=1&limit=1')
        setN(r.unread)
      } catch {}
    }, 30_000)
    return () => clearInterval(t)
  }, [])
  if (!n) return null
  return <span className={cx('flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white', className)}>{n > 99 ? '99+' : n}</span>
}

// ---------------------------------------------------------------- uploads
/** Compress an image in the browser (max 1600px, JPEG 0.8) and stamp the time on it.
 *  Document-scanner output is already sized and encoded for upload, so it passes through untouched. */
export async function compressImage(file: File, watermark = true): Promise<File> {
  if (!file.type.startsWith('image/') || isScanned(file)) return file
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  if (watermark) {
    const text = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    const fs = Math.max(16, Math.round(canvas.width / 40))
    ctx.font = `bold ${fs}px sans-serif`
    const w = ctx.measureText(text).width
    ctx.fillStyle = 'rgba(15,23,42,.6)'
    ctx.fillRect(canvas.width - w - fs * 1.4, canvas.height - fs * 2.2, w + fs, fs * 1.6)
    ctx.fillStyle = '#fff'
    ctx.fillText(text, canvas.width - w - fs * 0.9, canvas.height - fs * 0.95)
  }
  const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.8))
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
}

export async function uploadFile(file: File, fields: { kind: string; requestId?: string; patientId?: string; caption?: string }) {
  const form = new FormData()
  form.append('file', await compressImage(file))
  for (const [k, v] of Object.entries(fields)) if (v) form.append(k, v)
  return api<{ id: string; url: string }>('/attachments', { form })
}
