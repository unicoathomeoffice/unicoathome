'use client'
// Request page: one tidy "Visit desk" — the sidebar on the right of the request page (stacked above the tabs on
// smaller screens). Each row is either a one-line strip (confirmation, car paperwork, visit update — they carry their
// own action) or an accordion (bag, rides, consumables, after return) with a one-line status; the row that needs
// action now opens by itself.
import { useState, type ReactNode } from 'react'
import { ChevronDown, CircleCheck, CircleDot, Circle, Zap } from 'lucide-react'
import { cx } from '@/lib/format'

export type DeskRow =
  | { key: string; kind: 'inline'; content: ReactNode }
  | { key: string; kind: 'fold'; icon: ReactNode; title: string; summary: string; tone: 'done' | 'todo' | 'idle'; open?: boolean; action?: ReactNode; content: ReactNode; /** a tool, not a task: left out of "x / y done" */ tool?: boolean }

export function VisitDesk({ title, sub, rows }: { title: string; sub?: string; rows: DeskRow[] }) {
  if (!rows.length) return null
  const folds = rows.filter((r) => r.kind === 'fold' && !r.tool) as Extract<DeskRow, { kind: 'fold' }>[]
  const done = folds.filter((r) => r.tone === 'done').length
  return (
    // the framed teal card of the design's right rail: title on the gradient, the rows on a light inner panel
    <section className="hc-frame overflow-hidden p-1.5">
      <div className="flex items-center gap-1.5 px-1.5 pb-1.5 pt-0.5 text-white">
        <Zap size={15} className="flex-none text-white/70" strokeWidth={2.2} />
        <h2 className="text-[14px] font-semibold">{title}</h2>
        {sub && <span className="rounded-md bg-white/12 px-2 py-0.5 text-[12px] font-medium">{sub}</span>}
        {folds.length > 0 && (
          <span className={cx('ml-auto rounded-md px-2 py-px text-[12px] font-semibold', done === folds.length ? 'bg-[#E7F5EC] text-[#0A6B34]' : 'bg-white/12 text-white')}>
            {done} / {folds.length} done
          </span>
        )}
      </div>
      <div className="divide-y divide-[#DDE5F0] overflow-hidden rounded-[10px] bg-white">
        {rows.map((r) =>
          r.kind === 'inline' ? (
            <div key={r.key} className="px-3 py-2 [&_button.ml-auto]:ml-0 [&_button.ml-auto]:mt-1">
              {r.content}
            </div>
          ) : (
            <Fold key={r.key} row={r} />
          ),
        )}
      </div>
    </section>
  )
}

function Fold({ row }: { row: Extract<DeskRow, { kind: 'fold' }> }) {
  const [open, setOpen] = useState(!!row.open)
  const Dot = row.tone === 'done' ? CircleCheck : row.tone === 'todo' ? CircleDot : Circle
  return (
    <div>
      <div className="flex min-h-[46px] items-center gap-2.5 px-3">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left" aria-expanded={open}>
          <span className="flex size-[30px] flex-none items-center justify-center rounded-full bg-[#EDF2F9] text-[#2F5597]">{row.icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold leading-[17px] text-[#0C1B3F]">{row.title}</span>
            <span className={cx('flex items-center gap-1 text-[12.5px] leading-[16px]', row.tone === 'done' ? 'text-[#0A6B34]' : row.tone === 'todo' ? 'text-[#9A4D00]' : 'text-[#5B6B86]')}>
              <Dot size={12} className="flex-none" /> <span className="line-clamp-2">{row.summary}</span>
            </span>
          </span>
          <ChevronDown size={16} strokeWidth={2.2} className={cx('flex-none text-[#5B6B86] transition-transform', open && 'rotate-180')} />
        </button>
        {row.action}
      </div>
      {open && <div className="bg-[#F4F7FB] px-3 pb-3 pt-2">{row.content}</div>}
    </div>
  )
}
