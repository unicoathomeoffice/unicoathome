'use client'
// Phone app visit: the tubes to collect (coloured, in the order of draw) — tap a tube when it is filled and labelled.
// Ticks work without signal (offline outbox) and show at once.
import { useState } from 'react'
import Link from 'next/link'
import { Printer } from 'lucide-react'
import { stamp, useToast } from '@/components/client'
import { sendOrQueue } from '@/components/field/live'
import { TubeGuide, TubeIcon } from '@/components/tubes/TubeRack'
import { cx } from '@/lib/format'
import type { Tube, TubeNeed } from '@/lib/tubes'

export function TubesCard({ id, needs, unknown, done: initial, canTick, guide = [], fresh = [] }: { id: string; needs: TubeNeed[]; unknown: string[]; done: Record<string, boolean>; canTick: boolean; guide?: Tube[]; /** tubes for tests added during the visit */ fresh?: string[] }) {
  const toast = useToast()
  const [done, setDone] = useState<Record<string, boolean>>(initial)
  if (!needs.length && !unknown.length) return null
  const total = needs.length
  const got = needs.filter((n) => done[n.tube.key]).length
  async function tick(key: string) {
    if (!canTick) return
    const next = !done[key]
    setDone((d) => ({ ...d, [key]: next }))
    try {
      const { queued } = await sendOrQueue(`/requests/${id}/tubes`, { key, done: next, ...stamp() }, { method: 'PATCH', label: next ? 'Tube collected' : 'Tube unticked' })
      if (queued) toast('Saved on the phone — sends when there is signal', 'ok')
    } catch (e: any) {
      setDone((d) => ({ ...d, [key]: !next }))
      toast(e.message, 'err')
    }
  }
  return (
    <section className="rounded-card bg-white p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[15px] font-bold">Tubes to collect</div>
          <div className="text-[12.5px] text-slate-500">
            {got} / {total} collected · in this order
          </div>
        </div>
        <Link href={`/print/tubes/${id}`} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-primary-700 ring-1 ring-slate-200">
          <Printer size={15} /> Labels
        </Link>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {needs.map((n, i) => {
          const on = !!done[n.tube.key]
          return (
            <button
              key={n.tube.key}
              type="button"
              onClick={() => tick(n.tube.key)}
              disabled={!canTick}
              className={cx('flex min-h-[64px] items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 transition', on ? 'bg-[#F0FDF4] ring-[#86EFAC]' : 'bg-white ring-slate-200 active:bg-slate-50')}
            >
              <span className="w-4 flex-none text-center text-[12px] font-bold text-slate-400">{i + 1}</span>
              <span className="flex h-[56px] w-[34px] flex-none items-end justify-center">
                <TubeIcon tube={n.tube} h={56} done={on} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[14px] font-bold">
                  {n.tube.name}
                  {fresh.includes(n.tube.key) && !on && <span className="rounded-full bg-[#F59E0B] px-1.5 text-[11px] text-white">New</span>}
                  {n.count > 1 && <span className="rounded-full bg-slate-800 px-1.5 text-[11px] text-white">×{n.count}</span>}
                </span>
                <span className="block text-[12.5px] leading-snug text-slate-600">{n.tests.join(', ')}</span>
                {n.tube.note && <span className="block text-[11.5px] italic text-slate-500">{n.tube.note}</span>}
              </span>
              <span className={cx('flex size-7 flex-none items-center justify-center rounded-full border-2 text-[14px] font-bold', on ? 'border-[#16A34A] bg-[#16A34A] text-white' : 'border-slate-300 text-transparent')}>✓</span>
            </button>
          )
        })}
      </div>
      {unknown.length > 0 && <div className="mt-3 rounded-lg bg-[#FEF3C7] px-3 py-2 text-[12.5px] text-[#92400E]">Ask the lab which tube: {unknown.join(', ')}</div>}
      {guide.length > 0 && (
        <div className="mt-3">
          <TubeGuide tubes={guide} />
        </div>
      )}
    </section>
  )
}
