'use client'
import Link from 'next/link'
import { HoverPrefetchLink } from '@/components/client/HoverPrefetchLink'
import { useRouter } from 'next/navigation'
import { useState, type DragEvent, type ReactNode } from 'react'
import { Clock, GripVertical, Home, Link2, Loader2, Plus } from 'lucide-react'
import { Avatar, PriorityBadge, SlaPill, StatusChip } from '@/components/ui'
import { ServiceBadges } from '@/components/ui/ServiceBadge'
import { api, Elapsed, useToast, VisitCountdown } from '@/components/client'
import { BOARD_COLUMNS, STATUS_COLORS, STATUS_LABEL, type Status } from '@/lib/constants'
import { cx } from '@/lib/format'
import type { BoardRow } from './types'
import { HOUSE_TONES } from './household'

type Col = (typeof BOARD_COLUMNS)[number]

/**
 * W03-a Kanban. Cards can be dragged between columns (HTML5 DnD) by users who can manage requests.
 * A drop runs the matching lifecycle action only when it needs no extra input; otherwise it opens the
 * request detail (confirm needs a date, assign needs staff, close needs the invoice).
 */
export function KanbanBoard({ rows, canManage, canAssign, canCreate }: { rows: BoardRow[]; canManage: boolean; canAssign: boolean; canCreate: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [drag, setDrag] = useState<BoardRow | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // pointing at a household visit lights up every patient of that household on the board
  const [hoverKey, setHoverKey] = useState<string | null>(null)

  async function act(r: BoardRow, action: string, body: unknown, ok: string) {
    setBusy(r.id)
    try {
      await api(`/requests/${r.id}/${action}`, { body })
      toast(ok, 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e?.code === 'INVALID_TRANSITION' ? `${r.short}: ${e.message}` : (e?.message ?? 'Something went wrong'), 'err')
    } finally {
      setBusy(null)
    }
  }

  function go(r: BoardRow, href: string, msg: string) {
    toast(msg, 'info')
    router.push(href)
  }

  async function drop(r: BoardRow, col: Col) {
    const s = r.status as Status
    const from = BOARD_COLUMNS.find((c) => c.statuses.includes(s))
    if (col.key === 'new') {
      if (s === 'NEW') return act(r, 'verify', {}, `${r.short} verified`)
      if (from?.key !== 'new') toast(`${r.short} cannot go back to New`, 'err')
      return
    }
    if (from?.key === col.key) return
    switch (col.key) {
      case 'confirmed':
        if (s === 'NEW' || s === 'VERIFIED') {
          if (r.hasSchedule) return act(r, 'confirm', {}, `${r.short} confirmed`)
          return go(r, `/requests/${r.id}`, `Set the date and time to confirm ${r.short}`)
        }
        return toast(`${r.short} is already ${s.toLowerCase().replace('_', ' ')} — use Reassign or Reschedule on the request`, 'err')
      case 'assigned':
        if (!canAssign) return toast('You do not have permission to assign staff', 'err')
        if (['CONFIRMED', 'RESCHEDULED'].includes(s)) return go(r, `/requests/${r.id}?assign=1`, `Pick the staff to assign ${r.short}`)
        if (s === 'NEW' || s === 'VERIFIED') return go(r, `/requests/${r.id}`, `Confirm ${r.short} (date and time) before assigning`)
        return toast(`${r.short} cannot move back to Assigned`, 'err')
      case 'progress':
      case 'completed':
        return toast(`The care team starts and completes visits from the app — ${r.short} cannot be moved there`, 'err')
      case 'closed':
        if (s === 'COMPLETED') return go(r, `/requests/${r.id}`, `Add the invoice to close ${r.short}`)
        return toast(`Only a completed visit can be closed — ${r.short} is ${s.toLowerCase().replace('_', ' ')}`, 'err')
      case 'cancelled':
        if (s === 'COMPLETED' || s === 'CLOSED') return toast(`${r.short} is ${s === 'CLOSED' ? 'closed' : 'completed'} and cannot be cancelled`, 'err')
        if (s === 'EN_ROUTE' || s === 'IN_PROGRESS') return toast(`${r.short} is ${s === 'EN_ROUTE' ? 'en route' : 'in progress'} and cannot be cancelled`, 'err')
        {
          const reason = window.prompt(`Cancel ${r.requestNo} (${r.patient})?\nReason for cancelling:`)
          if (reason == null) return
          if (reason.trim().length < 2) return toast('A cancel reason is required', 'err')
          return act(r, 'cancel', { reason: reason.trim() }, `${r.short} cancelled`)
        }
    }
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[repeat(7,minmax(170px,1fr))] gap-3 overflow-x-auto pb-1">
      {BOARD_COLUMNS.map((col) => {
        const items = rows.filter((r) => col.statuses.includes(r.status as Status))
        const isOver = over === col.key && drag
        return (
          <section
            key={col.key}
            aria-label={col.label}
            className={cx('flex min-h-0 flex-col gap-2 rounded-card bg-[#E9EEF3] p-2.5 transition', isOver && 'bg-primary-50 ring-2 ring-primary/40')}
            onDragOver={(e: DragEvent) => {
              if (!drag) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              if (over !== col.key) setOver(col.key)
            }}
            onDragLeave={(e: DragEvent) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver((o) => (o === col.key ? null : o))
            }}
            onDrop={(e: DragEvent) => {
              e.preventDefault()
              const r = drag
              setDrag(null)
              setOver(null)
              if (r) drop(r, col)
            }}
          >
            <div className="flex items-center justify-between gap-2 px-1 pb-1.5 pt-0.5">
              <div className="text-[12px] font-bold uppercase tracking-[.04em] text-slate-700">{col.label}</div>
              <div className="rounded-full bg-white px-2 py-px text-[12px] font-bold text-slate-500">{items.length}</div>
            </div>
            <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 pb-1">
              {cluster(items).map((it) => {
                const card = (r: BoardRow, grouped = false) => (
                  <KanbanCard
                    key={r.id}
                    r={r}
                    col={col}
                    grouped={grouped}
                    lit={!!r.household && hoverKey === r.household.key}
                    onHover={setHoverKey}
                    draggable={canManage}
                    busy={busy === r.id}
                    dragging={drag?.id === r.id}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', r.id)
                      setDrag(r)
                    }}
                    onDragEnd={() => {
                      setDrag(null)
                      setOver(null)
                    }}
                  />
                )
                return Array.isArray(it) ? (
                  <HouseholdGroup key={`h-${it[0].household!.key}`} rows={it}>
                    {it.map((r) => card(r, true))}
                  </HouseholdGroup>
                ) : (
                  card(it)
                )
              })}
              {!items.length && <div className="rounded-[10px] border-[1.5px] border-dashed border-slate-300 px-2 py-5 text-center text-[12px] text-slate-400">{col.key === 'closed' || col.key === 'cancelled' ? 'Nothing in the last 3 days' : 'No requests'}</div>}
              {col.key === 'new' && canCreate && (
                <Link href="/requests/new" className="flex h-10 flex-none items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-dashed border-slate-300 text-[12px] font-semibold text-slate-500 hover:border-primary hover:text-primary-700">
                  <Plus size={14} /> New request
                </Link>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/**
 * A column's cards with the patients of one household (same address, one trip) pulled together at the place of the
 * first of them, so they can be drawn as one linked group. Everything else keeps its order.
 */
function cluster(items: BoardRow[]): (BoardRow | BoardRow[])[] {
  const out: (BoardRow | BoardRow[])[] = []
  const seen = new Set<string>()
  for (const r of items) {
    const k = r.household?.key
    if (!k) {
      out.push(r)
      continue
    }
    if (seen.has(k)) continue
    seen.add(k)
    const g = items.filter((x) => x.household?.key === k)
    out.push(g.length > 1 ? g : r)
  }
  return out
}

const GAP = 10 // px between the cards of a household group (the rail spans it)

/** A household's cards in one tinted frame, joined by a rail with a knot on each card and a link between them. */
function HouseholdGroup({ rows, children }: { rows: BoardRow[]; children: ReactNode[] }) {
  const h = rows[0].household!
  const t = HOUSE_TONES[h.tone] ?? HOUSE_TONES[0]
  return (
    <div className="relative -mx-1 flex-none rounded-[14px] py-1.5 pl-4 pr-1" style={{ background: t.bg, boxShadow: `inset 0 0 0 1.5px ${t.ring}` }} title={`Household visit · ${h.size} patients at one address, one trip`}>
      <div className="mb-1.5 flex items-center gap-1 whitespace-nowrap text-[11px] font-bold uppercase tracking-[.04em]" style={{ color: t.text }}>
        <Home size={12} strokeWidth={2.6} className="flex-none" /> Household · {h.size}
      </div>
      <div className="flex flex-col" style={{ gap: GAP }}>
        {children.map((c, i) => (
          <div key={i} className="relative">
            {/* the rail from this card's knot down to the next card's knot */}
            {i < children.length - 1 && (
              <>
                <span aria-hidden className="absolute -left-[10px] z-10 w-[3px] rounded-full" style={{ top: 20, bottom: -(GAP + 20), background: t.rail }} />
                <span aria-hidden className="absolute -left-[15px] z-20 grid size-[13px] place-items-center rounded-full bg-white" style={{ bottom: -(GAP / 2) - 6.5, boxShadow: `0 0 0 2px ${t.rail}`, color: t.rail }}>
                  <Link2 size={9} strokeWidth={3} />
                </span>
              </>
            )}
            {/* the knot, overlapping the card's edge */}
            <span aria-hidden className="absolute -left-[14px] top-[15px] z-20 size-[11px] rounded-full border-2 border-white" style={{ background: t.rail }} />
            <span aria-hidden className="absolute -left-[7px] top-[19px] z-20 h-[3px] w-[11px] rounded-full" style={{ background: t.rail }} />
            {c}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Statuses whose card shows the live countdown (which then carries the visit time, so the SLA time pill is dropped). */
const COUNTDOWN_STATUSES = ['NEW', 'VERIFIED', 'CONFIRMED', 'RESCHEDULED', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE']

function KanbanCard({
  r,
  col,
  grouped,
  lit,
  onHover,
  draggable,
  busy,
  dragging,
  onDragStart,
  onDragEnd,
}: {
  r: BoardRow
  col: Col
  /** drawn inside its household's linked group */
  grouped: boolean
  /** another patient of this household is pointed at */
  lit: boolean
  onHover: (key: string | null) => void
  draggable: boolean
  busy: boolean
  dragging: boolean
  onDragStart: (e: DragEvent) => void
  onDragEnd: () => void
}) {
  const live = r.status === 'IN_PROGRESS' || r.status === 'EN_ROUTE'
  const showChip = r.status !== col.statuses[0] || col.key === 'progress' || col.key === 'completed'
  const h = r.household
  const ht = h ? (HOUSE_TONES[h.tone] ?? HOUSE_TONES[0]) : null
  const houseTip = h ? `Household visit · same address, one trip\nAlso: ${h.others.map((o) => `${o.short} ${o.name} (${STATUS_LABEL[o.status as Status] ?? o.status})`).join(', ')}` : undefined
  return (
    <HoverPrefetchLink
      href={`/requests/${r.id}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onMouseEnter={h ? () => onHover(h.key) : undefined}
      onMouseLeave={h ? () => onHover(null) : undefined}
      className={cx('relative isolate block flex-none overflow-hidden rounded-xl bg-white p-3 pl-3.5 shadow-card ring-1 ring-slate-200/70 transition hover:-translate-y-0.5 hover:shadow-md', live && 'border-[1.5px]', dragging && 'opacity-40', busy && 'pointer-events-none opacity-60')}
      style={{ ...(live && { borderColor: STATUS_COLORS[r.status as Status][2] }), ...(lit && ht && { boxShadow: `0 0 0 2.5px ${ht.rail}, 0 10px 22px -10px ${ht.rail}` }) }}
    >
      {/* status colour bar + a large see-through status watermark */}
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: STATUS_COLORS[r.status as Status]?.[2] ?? '#94A3B8' }} />
      <span
        aria-hidden
        className="pointer-events-none absolute -right-2 -bottom-1 -z-10 -rotate-[8deg] select-none whitespace-nowrap text-[30px] font-black uppercase leading-none tracking-tight"
        style={{ color: STATUS_COLORS[r.status as Status]?.[2] ?? "#94A3B8", opacity: 0.09 }}
      >
        {STATUS_LABEL[r.status as Status] ?? r.status}
      </span>
      <div className="relative flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          {/* (inside a household frame the grip is left out for room — the whole card still drags) */}
          {draggable && !grouped && <GripVertical size={12} className="-ml-0.5 cursor-grab text-slate-300" aria-hidden />}
          <span className="rounded-md bg-navy px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-white">{r.short}</span>
        </div>
        <PriorityBadge priority={r.priority} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">
            {r.patient} {r.ageGender && <span className="text-[12px] font-normal text-slate-500">{r.ageGender}</span>}
          </div>
          <div className="mt-px truncate text-[12px] text-slate-500">{[r.services, r.area].filter(Boolean).join(' · ')}</div>
        </div>
        {/* the kind of visit at a glance (doctor, nursing, physio…) */}
        <ServiceBadges services={r.serviceList} size="md" />
      </div>
      {/* the rest of the household is in another column: name them, so the link is not lost */}
      {h && ht && !grouped && (
        <div className="mt-2 flex max-w-full items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-bold" style={{ background: ht.chip, color: ht.text, boxShadow: `inset 3px 0 0 ${ht.rail}` }} title={houseTip}>
          <Home size={12} strokeWidth={2.6} className="flex-none" />
          <span className="truncate">With {h.others.map((o) => `${o.short} ${o.name.split(' ')[0]}`).join(', ')}</span>
        </div>
      )}
      <div className="mt-2.5 flex flex-col items-start gap-1.5">
        <div className="flex min-w-0 max-w-full items-center gap-1.5 text-[12px] text-slate-700">
          {r.staff ? (
            <>
              <Avatar name={r.staff.name} photo={r.staff.photoUrl} size={22} />
              <span className="truncate" title={r.staff.name}>
                {r.schedule}
              </span>
            </>
          ) : (
            <span className="truncate text-slate-400">{r.schedule}</span>
          )}
        </div>
        {r.checkInAt ? (
          <span className={cx('inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-bold', r.sla?.tone === 'r' ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#FEF3C7] text-[#B45309]')}>
            <Clock size={12} strokeWidth={2.5} />
            Elapsed <Elapsed from={r.checkInAt} />
          </span>
        ) : (
          <>
            {r.scheduledAt && COUNTDOWN_STATUSES.includes(r.status) && <VisitCountdown at={r.scheduledAt} status={r.status} size="card" />}
            {r.sla && !(r.scheduledAt && COUNTDOWN_STATUSES.includes(r.status) && /^(At |Starts in |Due \d+ min ago)/.test(r.sla.label ?? '')) && (
              <div className="flex max-w-full overflow-hidden rounded-full" title={r.sla.label}>
                <SlaPill tone={r.sla.tone} label={r.sla.label} />
              </div>
            )}
          </>
        )}
      </div>
      {showChip && (
        <div className="mt-2">
          <StatusChip status={r.status} sm />
        </div>
      )}
      {busy && <Loader2 size={16} className="absolute right-3 top-3 animate-spin text-primary" />}
    </HoverPrefetchLink>
  )
}
