'use client'
// Request page: one tidy "Visit desk" — the sidebar on the right of the request page (stacked above the tabs on
// smaller screens). Each row is either a one-line strip (confirmation, car paperwork, visit update — they carry their
// own action) or an accordion (bag, rides, consumables, after return) with a one-line status; the row that needs
// action now opens by itself.
import { useState, type ReactNode } from 'react'
import { ChevronDown, CircleCheck, CircleDot, Circle, LayoutList } from 'lucide-react'
import { cx } from '@/lib/format'

export type DeskRow =
  | { key: string; kind: 'inline'; content: ReactNode }
  | { key: string; kind: 'fold'; icon: ReactNode; title: string; summary: string; tone: 'done' | 'todo' | 'idle'; open?: boolean; action?: ReactNode; content: ReactNode; /** a tool, not a task: left out of "x / y done" */ tool?: boolean }

export function VisitDesk({ title, sub, rows }: { title: string; sub?: string; rows: DeskRow[] }) {
  if (!rows.length) return null
  const folds = rows.filter((r) => r.kind === 'fold' && !r.tool) as Extract<DeskRow, { kind: 'fold' }>[]
  const done = folds.filter((r) => r.tone === 'done').length
  return (
    <section className="overflow-hidden rounded-card bg-white shadow-card ring-1 ring-slate-200/60">
      <div className="flex items-center gap-2 border-b border-slate-100 bg-gradient-to-r from-primary-50 to-white px-4 py-3">
        <LayoutList size={16} className="text-primary-700" />
        <h2 className="text-[15px] font-bold text-slate-900">{title}</h2>
        {sub && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{sub}</span>}
        {folds.length > 0 && (
          <span className={cx('ml-auto rounded-full px-2 py-0.5 text-[11.5px] font-bold', done === folds.length ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]')}>
            {done} / {folds.length} done
          </span>
        )}
      </div>
      <div className="divide-y divide-slate-100">
        {rows.map((r) =>
          r.kind === 'inline' ? (
            <div key={r.key} className="px-4 py-2.5 [&_button.ml-auto]:ml-0 [&_button.ml-auto]:mt-1">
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
      <div className="flex min-h-[52px] items-center gap-3 px-4">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left">
          <span className="flex size-8 flex-none items-center justify-center rounded-lg bg-slate-50 text-primary-700 ring-1 ring-slate-200/70">{row.icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-slate-900">{row.title}</span>
            <span className={cx('flex items-center gap-1 text-[12.5px] leading-[17px]', row.tone === 'done' ? 'text-[#15803D]' : row.tone === 'todo' ? 'text-[#B45309]' : 'text-slate-500')}>
              <Dot size={12} className="flex-none" /> <span className="line-clamp-2">{row.summary}</span>
            </span>
          </span>
          <ChevronDown size={18} className={cx('flex-none text-slate-400 transition-transform', open && 'rotate-180')} />
        </button>
        {row.action}
      </div>
      {open && <div className="bg-slate-50/50 px-4 pb-4 pt-2">{row.content}</div>}
    </div>
  )
}
