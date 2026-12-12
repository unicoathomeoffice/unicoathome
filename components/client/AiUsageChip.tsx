'use client'
// Top bar: live AI use — today's tokens and cost, a bar for this month against the budget (amber from 80 %, red at the
// limit). Reads our own ledger (GET /ai/usage), never DeepSeek; refreshes every minute and right after each AI press.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Sparkles } from 'lucide-react'
import { api } from './api'
import { cx } from '@/lib/format'

type Spend = { usd: number; calls: number; aiCalls: number; tokIn: number; tokOut: number; saved: number }
type Usage = { today: Spend; month: Spend; mine: Spend; limits: { monthlyUsd: number; dailyUsd: number; perUserDaily: number }; economy: boolean; enabled: boolean; keySet: boolean; bdtPerUsd: number }

const tok = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
const usd = (n: number) => (n === 0 ? '$0' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`)
const bdt = (n: number, r: number) => `৳${(n * r).toFixed(n * r < 10 ? 2 : 0)}` // taka first, dollars beside

export function AiUsageChip({ canManage = false, compact = false }: { canManage?: boolean; compact?: boolean }) {
  const [u, setU] = useState<Usage | null>(null)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const load = () => api<Usage>('/ai/usage').then((x) => live && setU(x)).catch(() => {})
    load()
    const t = setInterval(load, 60_000)
    const onUse = () => setTimeout(load, 400)
    window.addEventListener('ai:used', onUse)
    return () => {
      live = false
      clearInterval(t)
      window.removeEventListener('ai:used', onUse)
    }
  }, [])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  if (!u) return null
  const pct = u.limits.monthlyUsd > 0 ? Math.min(100, (u.month.usd / u.limits.monthlyUsd) * 100) : 0
  const dayPct = u.limits.dailyUsd > 0 ? (u.today.usd / u.limits.dailyUsd) * 100 : 0
  const tone = pct >= 100 || dayPct >= 100 ? 'red' : pct >= 80 || dayPct >= 80 || u.economy ? 'amber' : 'ok'
  const ring = tone === 'red' ? 'ring-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]' : tone === 'amber' ? 'ring-[#FCD34D] bg-[#FFFBEB] text-[#B45309]' : 'ring-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]'
  const bar = tone === 'red' ? 'bg-[#DC2626]' : tone === 'amber' ? 'bg-[#F59E0B]' : 'bg-[#7C3AED]'
  return (
    <div ref={box} className="relative flex-none">
      <button type="button" onClick={() => setOpen((o) => !o)} className={cx('flex h-10 flex-col justify-center rounded-lg px-2.5 ring-1 transition hover:brightness-95', ring)} title="AI use today — click for details">
        <span className="flex items-center gap-1 text-[12px] font-bold leading-none">
          <Sparkles size={13} />
          {compact ? bdt(u.today.usd, u.bdtPerUsd) : `${bdt(u.today.usd, u.bdtPerUsd)} · ${tok(u.today.tokIn + u.today.tokOut)} tok`}
        </span>
        <span className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-black/10">
          <span className={cx('block h-full rounded-full', bar)} style={{ width: `${Math.max(2, pct)}%` }} />
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-[300px] rounded-xl bg-white p-3.5 text-[12.5px] shadow-[0_16px_40px_rgba(15,23,42,.18)] ring-1 ring-slate-200">
          <div className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-[#6D28D9]">
            <Sparkles size={14} /> AI writing help
            {!u.enabled && <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] text-slate-500">{u.keySet ? 'off' : 'not set up'}</span>}
            {u.economy && <span className="ml-auto rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10.5px] text-[#B45309]">economy mode</span>}
          </div>
          {(
            [
              ['Today', u.today, u.limits.dailyUsd],
              ['This month', u.month, u.limits.monthlyUsd],
            ] as const
          ).map(([k, s, lim]) => (
            <div key={k} className="mb-2 rounded-lg bg-slate-50 px-2.5 py-2">
              <div className="flex items-baseline justify-between">
                <b className="text-slate-700">{k}</b>
                <span className="font-bold">
                  {bdt(s.usd, u.bdtPerUsd)} <span className="font-normal text-slate-500">· {usd(s.usd)}</span>
                </span>
              </div>
              <div className="mt-0.5 flex justify-between text-[11.5px] text-slate-500">
                <span>
                  {s.calls} presses · {s.aiCalls} to DeepSeek
                </span>
                <span>
                  {tok(s.tokIn)} in · {tok(s.tokOut)} out
                </span>
              </div>
              {lim > 0 && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div className={cx('h-full rounded-full', s.usd >= lim ? 'bg-[#DC2626]' : s.usd >= lim * 0.8 ? 'bg-[#F59E0B]' : 'bg-[#7C3AED]')} style={{ width: `${Math.min(100, (s.usd / lim) * 100)}%` }} />
                </div>
              )}
              <div className="mt-0.5 text-[11px] text-slate-400">
                Limit {lim > 0 ? `${bdt(lim, u.bdtPerUsd)} (${usd(lim)})` : 'none'}
                {s.saved > 0 ? ` · saved ${bdt(s.saved, u.bdtPerUsd)} by learned answers` : ''}
              </div>
            </div>
          ))}
          <div className="flex justify-between text-[12px] text-slate-600">
            <span>My presses today</span>
            <b>
              {u.mine.calls}
              {u.limits.perUserDaily > 0 ? ` / ${u.limits.perUserDaily}` : ''}
            </b>
          </div>
          {canManage && (
            <Link href="/settings/ai" className="mt-2.5 block rounded-lg bg-[#F5F3FF] py-1.5 text-center text-[12.5px] font-semibold text-[#6D28D9] hover:bg-[#EDE9FE]">
              Settings → AI · costs &amp; limits
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
