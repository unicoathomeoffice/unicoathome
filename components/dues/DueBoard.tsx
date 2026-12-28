'use client'
// Due bills (/dues): every visit that still owes money. Check its bills in H360 (reads paid / due, H360 is not
// changed) one visit at a time or all of them, or mark a bill paid at the counter. A paid visit turns green and
// slides out; the page refreshes once it has left.
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowDownWideNarrow, CalendarClock, CheckCircle2, Clock3, ExternalLink, FileWarning, Hourglass, Loader2, PieChart, RefreshCw, Search, Sparkles, Wallet } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { PaymentForm, type PayableInvoice } from '@/components/billing/PaymentForm'
import { UnicoLoader } from '@/components/UnicoLoader'
import { ago, cx, day, initialsOf, taka } from '@/lib/format'
import type { DueRow, DueSummary } from '@/lib/services/dues'

type Filter = 'all' | 'due' | 'partial' | 'nobill' | 'old'
type Sort = 'old' | 'big'
type RowState = { kind: 'checking' } | { kind: 'paid'; how: string } | { kind: 'updated'; text: string } | { kind: 'error'; text: string }
type SyncResult = { checked: number; changed: number; errors: string[]; status?: string; hints: unknown[]; kept: string[] }

const FILTERS: { key: Filter; label: string; test: (r: DueRow) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'due', label: 'Fully due', test: (r) => r.status === 'DUE' && !r.noInvoice },
  { key: 'partial', label: 'Part paid', test: (r) => r.status === 'PARTIAL' },
  { key: 'nobill', label: 'No H360 bill yet', test: (r) => r.noInvoice },
  { key: 'old', label: 'Over 7 days', test: (r) => r.ageDays >= 7 },
]

/** amber under 3 days, orange under 7, red from 7 days */
const ageTone = (d: number) => (d >= 7 ? { bar: '#DC2626', soft: '#FEF2F2', text: '#B91C1C' } : d >= 3 ? { bar: '#EA580C', soft: '#FFF7ED', text: '#C2410C' } : { bar: '#F59E0B', soft: '#FFFBEB', text: '#B45309' })
const ageText = (d: number) => (d === 0 ? 'today' : d === 1 ? '1 day' : `${d} days`)
const LEAVE_MS = 1500

/** the number climbs to its new value (from the last one shown) */
function useCountUp(value: number, ms = 700) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = performance.now()
    const a = from.current
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      setShown(Math.round(a + (value - a) * (1 - Math.pow(1 - k, 3))))
      if (k < 1) raf = requestAnimationFrame(step)
      else from.current = value
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return shown
}

export function DueBoard({ rows, summary, canPay }: { rows: DueRow[]; summary: DueSummary; canPay: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('old')
  const [q, setQ] = useState('')
  const [state, setState] = useState<Record<string, RowState>>({})
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [pay, setPay] = useState<{ row: DueRow; inv: PayableInvoice } | null>(null)
  const [run, setRun] = useState<{ i: number; n: number; paid: number } | null>(null)
  const stop = useRef(false)

  // rows that came back from the server are fresh: forget what was hidden or flagged for them
  useEffect(() => {
    setGone(new Set())
    setState((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v.kind === 'paid')))
  }, [rows])

  const live = rows.filter((r) => !gone.has(r.id))
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, live.filter(f.test).length])) as Record<Filter, number>, [live])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    const test = FILTERS.find((f) => f.key === filter)!.test
    return live
      .filter((r) => test(r) || state[r.id]?.kind === 'paid')
      .filter((r) => !t || [r.patient, r.requestNo, r.uhid, r.phone, ...r.invoices.map((x) => x.invoiceNo)].some((v) => v?.toLowerCase().includes(t)))
      .sort((a, b) => (sort === 'big' ? b.due - a.due : b.ageDays - a.ageDays))
  }, [live, filter, q, sort, state])

  const paidNow = Object.entries(state).filter(([id, v]) => v.kind === 'paid' && !gone.has(id)).map(([id]) => id)
  const total = useCountUp(live.filter((r) => !paidNow.includes(r.id)).reduce((a, r) => a + r.due, 0))
  const checkable = live.filter((r) => r.invoices.some((x) => x.h360 && x.due > 0))

  /** the row leaves (green, slides out), then the page refreshes when nothing else is running */
  function leave(id: string, how: string, refreshAfter: boolean) {
    setState((s) => ({ ...s, [id]: { kind: 'paid', how } }))
    setTimeout(() => {
      setGone((g) => new Set(g).add(id))
      if (refreshAfter) router.refresh()
    }, LEAVE_MS)
  }

  async function check(r: DueRow, inRun = false): Promise<'paid' | 'ok' | 'stop'> {
    setState((s) => ({ ...s, [r.id]: { kind: 'checking' } }))
    try {
      const res = await api<SyncResult>(`/requests/${r.id}/bills/h360/sync`, { body: {} })
      if (res.status === 'PAID' || res.status === 'WAIVED') {
        leave(r.id, 'Paid in H360', !inRun)
        if (!inRun) toast(`${r.patient} · paid in H360`, 'ok')
        return 'paid'
      }
      const text = res.errors.length ? res.errors.join(' · ') : res.changed ? 'Updated from H360' : 'Still due in H360'
      setState((s) => ({ ...s, [r.id]: res.errors.length && !res.changed ? { kind: 'error', text } : { kind: 'updated', text } }))
      if (!inRun) {
        toast(`${r.patient} · ${text.toLowerCase()}`, res.errors.length ? 'err' : 'ok')
        if (res.changed) router.refresh()
      }
      return 'ok'
    } catch (e: any) {
      const text = e?.message ?? 'Could not check H360'
      setState((s) => ({ ...s, [r.id]: { kind: 'error', text } }))
      // H360 signed out / down / not set up: no point asking again for the next visit
      if (/^H360_(AUTH|DOWN|NOT_CONFIGURED)/.test(e?.code ?? '')) {
        toast(text, 'err')
        return 'stop'
      }
      if (!inRun) toast(text, 'err')
      return 'ok'
    }
  }

  async function checkAll() {
    const list = [...checkable]
    if (!list.length) return
    stop.current = false
    let paid = 0
    setRun({ i: 0, n: list.length, paid: 0 })
    for (let i = 0; i < list.length; i++) {
      if (stop.current) break
      setRun({ i: i + 1, n: list.length, paid })
      const res = await check(list[i], true)
      if (res === 'paid') paid++
      if (res === 'stop') break
      setRun({ i: i + 1, n: list.length, paid })
    }
    toast(paid ? `${paid} visit${paid === 1 ? '' : 's'} now paid in H360` : 'Checked in H360 — nothing new paid', 'ok')
    setTimeout(() => {
      setRun(null)
      router.refresh()
    }, paid ? LEAVE_MS + 100 : 300)
  }

  const pct = summary.month.billed ? Math.round((summary.month.paid / summary.month.billed) * 100) : null
  const R = 30
  const C = 2 * Math.PI * R

  return (
    <div className="flex flex-col gap-3">
      {/* ── the money still to collect ── */}
      <section className="relative overflow-hidden rounded-2xl px-6 py-5 text-white shadow-[0_10px_30px_rgba(10,36,82,.25)]" style={{ background: 'radial-gradient(circle at 92% -20%, rgba(20,172,194,.45), transparent 42%), radial-gradient(circle at 0% 120%, rgba(5,97,210,.55), transparent 45%), linear-gradient(120deg, #071A3D 0%, #0B2A5E 55%, #123A7C 100%)' }}>
        <Wallet aria-hidden className="pointer-events-none absolute -right-6 -bottom-10 size-48 text-white/[0.05]" strokeWidth={1.2} />
        <div className="relative grid items-center gap-6 lg:grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1fr)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-white/70">
              <span className="size-2 rounded-full bg-[#F5B83D] shadow-[0_0_0_4px_rgba(245,184,61,.25)]" /> Still to collect
            </div>
            <div className="mt-1 text-[40px] leading-none font-bold tracking-tight tabular-nums">{taka(total)}</div>
            <div className="mt-2 text-[13px] text-white/70">
              {live.length ? (
                <>
                  across <b className="text-white">{live.length - paidNow.length}</b> visit{live.length - paidNow.length === 1 ? '' : 's'} · oldest <b className="text-white">{ageText(summary.oldestDays)}</b>
                  {summary.stale > 0 && <> · <span className="text-[#FFD58A]">{summary.stale} not checked in H360 today</span></>}
                </>
              ) : (
                'every visit is paid'
              )}
            </div>
          </div>

          {/* collected this month */}
          <div className="flex items-center gap-3.5">
            <div className="relative size-[76px]">
              <svg viewBox="0 0 76 76" className="size-full -rotate-90" aria-hidden>
                <circle cx="38" cy="38" r={R} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="7" />
                <circle cx="38" cy="38" r={R} fill="none" stroke="url(#dueRing)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${((pct ?? 0) / 100) * C} ${C}`} style={{ transition: 'stroke-dasharray .8s ease' }} />
                <defs>
                  <linearGradient id="dueRing" x1="0" x2="1">
                    <stop offset="0" stopColor="#7FD7E4" />
                    <stop offset="1" stopColor="#3AD08F" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex items-center justify-center text-[16px] font-bold tabular-nums">{pct == null ? '—' : `${pct}%`}</div>
            </div>
            <div className="text-[12.5px] leading-[18px] text-white/70">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <PieChart size={14} /> Collected in {summary.month.label}
              </div>
              <div>
                <b className="text-white">{taka(summary.month.paid)}</b> of {taka(summary.month.billed)} billed
              </div>
            </div>
          </div>

          {/* check every bill in H360 */}
          {canPay && (
            <div className="flex flex-col items-start gap-2 lg:items-end">
              {run ? (
                <div className="flex w-full max-w-[340px] items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 ring-1 ring-white/15">
                  <UnicoLoader size={26} label={null} tone="dark" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold">
                      Checking {run.i} of {run.n}
                      {run.paid > 0 && <span className="text-[#7FE3B0]"> · {run.paid} now paid</span>}
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#7FD7E4] to-[#3AD08F] transition-[width] duration-500" style={{ width: `${(run.i / run.n) * 100}%` }} />
                    </div>
                  </div>
                  <button type="button" onClick={() => (stop.current = true)} className="rounded-md px-2 py-1 text-[12px] font-semibold text-white/80 hover:bg-white/10">
                    Stop
                  </button>
                </div>
              ) : (
                <button type="button" onClick={checkAll} disabled={!checkable.length} className="group inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-[14px] font-bold text-[#0B2A5E] shadow-[0_6px_18px_rgba(0,0,0,.18)] transition hover:-translate-y-px hover:shadow-[0_10px_24px_rgba(0,0,0,.22)] disabled:opacity-50">
                  <RefreshCw size={17} className="transition-transform group-hover:rotate-180" /> Check all in H360
                  <span className="rounded-full bg-[#E8F1FC] px-2 py-0.5 text-[12px] text-[#0561D2]">{checkable.length}</span>
                </button>
              )}
              <div className="text-[11.5px] text-white/55">Reads paid / due from H360 for each bill — nothing is changed in H360.</div>
            </div>
          )}
        </div>
      </section>

      {/* ── at a glance ── */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile icon={AlertTriangle} tone="#DC2626" wash="#FEF2F2" label="Fully due" n={counts.due} sub={taka(live.filter(FILTERS[1].test).reduce((a, r) => a + r.due, 0))} active={filter === 'due'} onClick={() => setFilter(filter === 'due' ? 'all' : 'due')} />
        <Tile icon={Hourglass} tone="#D97706" wash="#FFFBEB" label="Part paid" n={counts.partial} sub={`${taka(live.filter(FILTERS[2].test).reduce((a, r) => a + r.due, 0))} left`} active={filter === 'partial'} onClick={() => setFilter(filter === 'partial' ? 'all' : 'partial')} />
        <Tile icon={FileWarning} tone="#6D28D9" wash="#F5F3FF" label="No H360 bill yet" n={counts.nobill} sub="link the bill on the visit" active={filter === 'nobill'} onClick={() => setFilter(filter === 'nobill' ? 'all' : 'nobill')} />
        <Tile icon={CalendarClock} tone="#0B2A5E" wash="#EEF3FA" label="Oldest due" n={summary.oldestDays} unit={summary.oldestDays === 1 ? 'day' : 'days'} sub={`${counts.old} over 7 days`} active={filter === 'old'} onClick={() => setFilter(filter === 'old' ? 'all' : 'old')} />
      </div>

      {/* ── filters ── */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" onClick={() => setFilter(f.key)} className={cx('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition', filter === f.key ? 'bg-[#0B2A5E] text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-[#DDE5F0] hover:text-slate-900')}>
              {f.label}
              <span className={cx('rounded-full px-1.5 text-[11px]', filter === f.key ? 'bg-white/20' : 'bg-slate-100 text-slate-500')}>{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <label className="relative">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Patient, HC no, invoice no…" className="hc-input h-8 w-[240px] pl-8 text-[13px]" />
          </label>
          <div className="flex rounded-lg bg-white p-0.5 ring-1 ring-[#DDE5F0]">
            {(
              [
                ['old', 'Oldest first', Clock3],
                ['big', 'Largest due', ArrowDownWideNarrow],
              ] as const
            ).map(([k, l, I]) => (
              <button key={k} type="button" onClick={() => setSort(k)} className={cx('inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[12px] font-semibold', sort === k ? 'bg-[#EEF3FA] text-[#0B2A5E]' : 'text-slate-500 hover:text-slate-800')}>
                <I size={13} /> {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── the visits ── */}
      {shown.length ? (
        <div className="flex flex-col gap-2">
          {shown.map((r) => (
            <DueCard key={r.id} r={r} st={state[r.id]} canPay={canPay} busy={!!run} onCheck={() => check(r)} onPay={(inv) => setPay({ row: r, inv })} />
          ))}
        </div>
      ) : live.length ? (
        <div className="hc-card2 px-6 py-10 text-center text-[13px] text-slate-500">Nothing in this filter{q ? ` for “${q}”` : ''}.</div>
      ) : (
        <div className="hc-card2 flex flex-col items-center px-6 py-12 text-center">
          <div className="hc-pop flex size-16 items-center justify-center rounded-full bg-[#E7F7EE] text-[#15803D] shadow-[0_0_0_10px_#F2FBF6]">
            <CheckCircle2 size={34} />
          </div>
          <div className="mt-5 text-[18px] font-bold text-[#0C1B3F]">No bills due 🎉</div>
          <div className="mt-1 text-[13px] text-slate-500">Every home care visit is paid. New dues show here as soon as a bill is linked.</div>
        </div>
      )}

      {pay && (
        <PaymentForm
          requestId={pay.row.id}
          inv={pay.inv}
          full
          refresh={false}
          onClose={() => setPay(null)}
          onDone={(res) => {
            if (res.status === 'PAID' || res.status === 'WAIVED') leave(pay.row.id, 'Marked paid', true)
            else router.refresh()
          }}
        />
      )}
    </div>
  )
}

function Tile({ icon: I, tone, wash, label, n, unit, sub, active, onClick }: { icon: any; tone: string; wash: string; label: string; n: number; unit?: string; sub: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cx('hc-card2 group flex items-center gap-3 px-4 py-3 text-left transition hover:-translate-y-px', active && 'ring-2')} style={active ? { boxShadow: `0 0 0 2px ${tone}` } : undefined}>
      <div className="flex size-11 flex-none items-center justify-center rounded-xl transition group-hover:scale-105" style={{ background: wash, color: tone }}>
        <I size={21} />
      </div>
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-[#5B6B86]">{label}</div>
        <div className="flex items-baseline gap-1">
          <span className="text-[22px] leading-tight font-bold tabular-nums" style={{ color: n ? tone : '#0C1B3F' }}>
            {n}
          </span>
          {unit && <span className="text-[12px] font-semibold text-slate-500">{unit}</span>}
        </div>
        <div className="truncate text-[11.5px] text-slate-500">{sub}</div>
      </div>
    </button>
  )
}

function DueCard({ r, st, canPay, busy, onCheck, onPay }: { r: DueRow; st?: RowState; canPay: boolean; busy: boolean; onCheck: () => void; onPay: (inv: PayableInvoice) => void }) {
  const tone = ageTone(r.ageDays)
  const dueInv = r.invoices.filter((x) => x.due > 0)
  const paid = st?.kind === 'paid'
  const checking = st?.kind === 'checking'
  const canCheck = canPay && r.invoices.some((x) => x.h360 && x.due > 0)
  const team = r.team.map((t) => t.name.split(' ').filter((w) => !/^(dr|md|mst|mrs?|ms)\.?$/i.test(w))[0] ?? t.name)
  return (
    <div className={cx('hc-card2 relative flex items-stretch overflow-hidden transition-colors duration-500', paid && 'hc-paid-out bg-[#F0FBF4]')} style={paid ? { boxShadow: '0 0 0 2px #22C55E' } : undefined}>
      <div className="w-[5px] flex-none" style={{ background: paid ? '#22C55E' : tone.bar }} aria-hidden />
      <div className="grid min-w-0 flex-1 items-center gap-4 px-4 py-3 lg:grid-cols-[minmax(0,290px)_minmax(0,1fr)_auto]">
        {/* who and when */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 flex-none items-center justify-center rounded-full text-[13px] font-bold" style={{ background: paid ? '#DCFCE7' : tone.soft, color: paid ? '#15803D' : tone.text }}>
            {paid ? <CheckCircle2 size={20} className="hc-pop" /> : initialsOf(r.patient)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-[14px] font-semibold text-[#0C1B3F]">{r.patient}</span>
              <Link href={`/requests/${r.id}?tab=invoice`} className="flex-none text-[11.5px] font-semibold text-[#0561D2] hover:underline">
                {r.requestNo}
              </Link>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#5B6B86]">
              <span className="truncate">{r.service}</span>
              <span className="text-slate-300">·</span>
              <span className="flex-none">{r.visitAt ? day(r.visitAt) : '—'}</span>
              <span className="flex-none rounded-full px-1.5 py-px text-[11px] font-semibold" style={{ background: tone.soft, color: tone.text }}>
                {ageText(r.ageDays)}
              </span>
            </div>
            {team.length > 0 && <div className="mt-0.5 truncate text-[11.5px] text-slate-400" title={r.team.map((t) => `${t.name}${t.designation ? ` (${t.designation})` : ''}`).join(', ')}>Team: {team.join(', ')}</div>}
          </div>
        </div>

        {/* the bills */}
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {r.noInvoice ? (
            <Link href={`/requests/${r.id}?tab=invoice`} className="inline-flex items-center gap-2 rounded-lg border border-dashed border-[#C4B5FD] bg-[#FAF8FF] px-3 py-1.5 text-[12px] text-[#5B21B6] hover:bg-[#F3EFFF]">
              <FileWarning size={14} /> No H360 bill linked · {taka(r.due)} typed at check-out
              <span className="font-semibold underline">Find bill in H360</span>
            </Link>
          ) : (
            r.invoices.map((x) => (
              <div key={x._id} className={cx('flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] ring-1', x.due > 0 ? 'bg-white ring-[#E3E9F2]' : 'bg-[#F3FBF6] ring-[#CDEBD8]')}>
                <span className="font-bold text-[#0C1B3F]">INV {x.invoiceNo || '—'}</span>
                <span className="text-slate-500">
                  {taka(x.payable)}
                  {x.paid > 0 && <> · paid {taka(x.paid)}</>}
                </span>
                {x.due > 0 ? <span className="font-bold text-[#B45309]">due {taka(x.due)}</span> : <span className="font-semibold text-[#15803D]">paid</span>}
                {x.h360 && (
                  <span className="text-[11px] text-slate-400" title="Last check of this bill in H360">
                    · {x.h360SyncedAt ? `checked ${ago(x.h360SyncedAt)}` : 'never checked'}
                  </span>
                )}
                {x.manualPayment && <span className="rounded bg-slate-100 px-1 text-[10.5px] font-semibold text-slate-600">by hand{x.manualPayment.receiptNo ? ` · MR ${x.manualPayment.receiptNo}` : ''}</span>}
                {x.h360Hint && (
                  <Link href={`/requests/${r.id}?tab=invoice`} className="rounded bg-[#FFF7E6] px-1 text-[10.5px] font-semibold text-[#B45309] hover:underline" title="H360 has a paid bill for this patient made close to this one — most likely the re-bill">
                    re-bill {x.h360Hint.invoiceNo}?
                  </Link>
                )}
                {canPay && dueInv.length > 1 && x.due > 0 && !paid && (
                  <button type="button" onClick={() => onPay(x)} className="ml-0.5 rounded-md bg-[#E7F7EE] px-1.5 py-0.5 text-[11px] font-semibold text-[#15803D] hover:bg-[#D3F1DF]">
                    Mark paid
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* how much, and what to do */}
        <div className="flex items-center gap-4 lg:justify-end">
          <div className="text-right">
            <div className={cx('text-[20px] leading-tight font-bold tabular-nums', paid ? 'text-[#15803D] line-through decoration-2' : '')} style={paid ? undefined : { color: tone.text }}>
              {taka(r.due)}
            </div>
            {paid ? (
              <span className="hc-pop inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11.5px] font-bold text-[#15803D]">
                <Sparkles size={12} /> {st.how}
              </span>
            ) : (
              <span className={cx('inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-semibold', r.status === 'PARTIAL' ? 'bg-[#FFFBEB] text-[#B45309]' : 'bg-[#FEF2F2] text-[#B91C1C]')}>
                {r.status === 'PARTIAL' ? `Part paid · ${taka(r.paid)} in` : 'Due'}
              </span>
            )}
          </div>
          {!paid && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5">
                {canCheck && (
                  <button type="button" onClick={onCheck} disabled={checking || busy} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-2.5 text-[12.5px] font-semibold text-[#0B2A5E] ring-1 ring-[#D3DCEA] hover:bg-[#F4F7FC] disabled:opacity-60" title="Read this visit's paid / due from H360">
                    {checking ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Check H360
                  </button>
                )}
                {canPay && dueInv.length === 1 && (
                  <button type="button" onClick={() => onPay(dueInv[0])} disabled={checking} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#16A34A] px-2.5 text-[12.5px] font-semibold text-white shadow-[0_2px_6px_rgba(22,163,74,.3)] hover:bg-[#15803D] disabled:opacity-60">
                    <CheckCircle2 size={14} /> Mark paid
                  </button>
                )}
                <Link href={`/requests/${r.id}?tab=invoice`} className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 ring-1 ring-[#D3DCEA] hover:bg-[#F4F7FC] hover:text-slate-800" title="Open the visit's Invoice tab">
                  <ExternalLink size={14} />
                </Link>
              </div>
              {st && (st.kind === 'updated' || st.kind === 'error') && (
                <div className={cx('max-w-[300px] truncate text-right text-[11.5px] font-medium', st.kind === 'error' ? 'text-[#B91C1C]' : 'text-[#0561D2]')} title={st.text}>
                  {st.text}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
