// Server-safe presentational pieces of the request detail (W04).
import type { ReactNode } from 'react'
import { Activity, Check, X } from 'lucide-react'
import { Tick } from './widgets'
import { cx, time } from '@/lib/format'
import type { Metric, Step, VitalRow } from './lib'

/** A field: blue label over the value. With `icon` it gets the design's round icon in front (patient / service cards). */
export function Field({ k, children, className, icon, tone }: { k: ReactNode; children: ReactNode; className?: string; icon?: ReactNode; tone?: 'blue' | 'teal' | 'violet' | 'amber' | 'green' }) {
  const body = (
    <>
      <div className="text-[12.5px] font-semibold leading-[16px] text-[#0A55B5]">{k}</div>
      <div className="mt-px break-words text-[13px] leading-[18px] text-[#0C1B3F]">{children ?? '—'}</div>
    </>
  )
  if (!icon) return <div className={cx('min-w-0', className)}>{body}</div>
  const tones = { blue: 'bg-[#CFE3FC] text-[#0A55C4]', teal: 'bg-[#C9EEF4] text-[#075E78]', violet: 'bg-[#E0D8FB] text-[#5A17C4]', amber: 'bg-[#FDE0D0] text-[#A83800]', green: 'bg-[#D2F4DD] text-[#0A6B34]' }
  return (
    <div className={cx('flex min-w-0 items-start gap-2', className)}>
      <span className={cx('mt-0.5 flex size-[26px] flex-none items-center justify-center rounded-full', tones[tone ?? 'blue'])}>{icon}</span>
      <div className="min-w-0 flex-1">{body}</div>
    </div>
  )
}

/** Card with the design's gradient title bar (navy, or teal with tone="teal"); `right` sits in the bar as a pill. */
export function Panel({ title, right, children, className, tone = 'navy', icon }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string; tone?: 'navy' | 'teal'; icon?: ReactNode }) {
  return (
    <section className={cx('hc-card2', className)}>
      <div className={cx('flex min-h-[36px] items-center justify-between gap-3 px-3.5 py-1', tone === 'teal' ? 'hc-head-teal' : 'hc-head-navy')}>
        <h2 className="flex min-w-0 items-center gap-2 text-[15px] font-bold leading-tight">
          {icon}
          <span className="min-w-0">{title}</span>
        </h2>
        {right && <div className="hc-head-right flex flex-none items-center gap-2">{right}</div>}
      </div>
      <div className="p-3.5">{children}</div>
    </section>
  )
}

/** "Visit Progress": the lifecycle as dots on a line with stamped times, the service on the right */
export function Stepper({ steps, aside }: { steps: Step[]; aside?: ReactNode }) {
  const cancelled = steps.some((s) => s.state === 'cancelled')
  const allDone = steps.every((s) => s.state === 'done' || s.state === 'skipped')
  return (
    <div className="flex items-stretch gap-4 rounded-[13px] bg-[#F8FBFF] px-3.5 pb-2 pt-2.5 shadow-[0_-2px_0_#C5DAF6,0_4px_14px_rgba(40,90,160,0.10)]">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5">
          <span className="h-5 w-[5px] flex-none rounded-full bg-[#0B8296]" aria-hidden />
          <Activity size={16} strokeWidth={2.4} className="flex-none text-[#0B8296]" />
          <h2 className="text-[15px] font-bold">Visit Progress</h2>
          <span className={cx('ml-1 inline-flex h-[21px] items-center gap-1.5 rounded-full px-2 text-[12px] font-bold', cancelled ? 'bg-[#FDE8EA] text-[#B30F1D]' : 'bg-[#D2F5DD] text-[#0A6B34]')}>
            <span className={cx('size-2 rounded-full', cancelled ? 'bg-[#E3061F]' : 'bg-[#0C9A4B]')} />
            {cancelled ? 'Cancelled' : allDone ? 'Done' : `${steps.filter((s) => s.state === 'done' || s.state === 'skipped').length} of ${steps.length} steps`}
          </span>
        </div>
        <div className="hc-scroll2 mt-2 overflow-x-auto pb-0.5">
          <div className="grid min-w-[660px]" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
            {steps.map((s, i) => {
              const first = i === 0
              const last = i === steps.length - 1
              const green = (x?: Step) => !!x && (x.state === 'done' || x.state === 'skipped')
              // the half line before a dot is green when this step is reached; the half after it when the next one is
              const before = green(s) || s.state === 'current'
              const after = green(s) && (green(steps[i + 1]) || steps[i + 1]?.state === 'current')
              return (
                <div key={s.key + i} className="flex min-w-0 flex-col items-center">
                  <div className="flex w-full items-center">
                    <div className={cx('h-[3px] flex-1', first ? 'bg-transparent' : before ? 'bg-[#1B9C55]' : 'bg-[#CBD8E9]')} />
                    {s.state === 'done' ? (
                      <div className="flex size-[22px] flex-none items-center justify-center rounded-full bg-[#0C9A4B] text-white">
                        <Check size={13} strokeWidth={3.2} />
                      </div>
                    ) : s.state === 'skipped' ? (
                      <div className="flex size-[22px] flex-none items-center justify-center rounded-full bg-[#A5DCCB] text-[#0A6B34]" title="Skipped">
                        <Check size={13} strokeWidth={3.2} />
                      </div>
                    ) : s.state === 'cancelled' ? (
                      <div className="flex size-[22px] flex-none items-center justify-center rounded-full bg-[#E3061F] text-white">
                        <X size={13} strokeWidth={3.2} />
                      </div>
                    ) : s.state === 'current' ? (
                      <div className="hc-pulse size-[22px] flex-none rounded-full border-[3px] border-[#F28C13] bg-white" />
                    ) : (
                      <div className="size-[22px] flex-none rounded-full border-2 border-[#A9BCD6] bg-white" />
                    )}
                    <div className={cx('h-[3px] flex-1', last ? 'bg-transparent' : after ? 'bg-[#1B9C55]' : 'bg-[#CBD8E9]')} />
                  </div>
                  <div className={cx('mt-1 max-w-full px-0.5 text-center text-[12px] font-bold leading-[15px]', s.state === 'todo' ? 'text-[#7C8DAA]' : s.state === 'cancelled' ? 'text-[#B30F1D]' : 'text-[#0C1B3F]')} title={s.label}>
                    {s.label}
                  </div>
                  <div className={cx('max-w-full px-0.5 text-center text-[11.5px] leading-[15px]', s.state === 'current' ? 'font-bold text-[#B45309]' : s.state === 'cancelled' ? 'font-bold text-[#B30F1D]' : 'text-[#48608A]')}>
                    {s.live ? (
                      <>
                        now · <Tick from={s.live} />
                      </>
                    ) : (
                      s.sub ?? (s.at ? time(s.at) : '—')
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {aside && <div className="hidden flex-none items-center rounded-[11px] bg-[#E9F0FC] px-3 py-1.5 md:flex">{aside}</div>}
    </div>
  )
}

/** Timing metrics table (Metric · Value · Target) */
export function MetricsTable({ rows, className }: { rows: Metric[]; className?: string }) {
  return (
    <div className={cx('overflow-hidden rounded-[11px] border border-[#D5E3F6] bg-[#F8FBFF]', className)}>
      <div className="grid h-8 grid-cols-[1fr_80px_90px] items-center bg-[#DDE9FA] px-3 text-[12.5px] font-bold text-[#0A4A9E]">
        <div className="pr-3">Metric</div>
        <div className="pr-3">Value</div>
        <div className="pr-3">Target</div>
      </div>
      {rows.map((m) => (
        <div key={m.key} className="grid min-h-[30px] grid-cols-[1fr_80px_90px] items-center px-3 text-[13px] odd:bg-[#EEF4FD]">
          <div className="truncate pr-3">{m.label}</div>
          <div className={cx('truncate pr-3', m.ok === false && 'font-semibold text-[#B91C1C]')}>
            {m.liveFrom ? (
              <span className="font-semibold text-[#B45309]">
                <Tick from={m.liveFrom} /> →
              </span>
            ) : (
              m.text
            )}
          </div>
          <div className="truncate pr-3">
            {m.target} {m.ok === true && <span className="text-[#15803D]">✓</span>}
            {m.ok === false && <span className="font-bold text-[#B91C1C]">✕</span>}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Vitals tiles, abnormal values outlined amber (E2 / visit data) */
export function VitalTiles({ rows, cols = 3 }: { rows: VitalRow[]; cols?: number }) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
      {rows.map((v) => (
        <div key={v.key} className={cx('rounded-lg border px-2.5 py-1.5', v.abnormal ? 'border-[#F59E0B] bg-[#FFFBEB]' : 'border-slate-200')}>
          <div className="text-[11px] text-slate-500">{v.label}</div>
          <div className={cx('text-[15px] font-bold', v.abnormal ? 'text-[#B45309]' : 'text-slate-900')}>
            {v.value} <span className="text-[11px] font-medium text-slate-500">{v.unit}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

export function SubTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('text-[13.5px] font-bold text-[#0C1B3F]', className)}>{children}</div>
}
