'use client'
// Automation page → Upcoming visits: every visit of the next days with its countdown and reminder state. Tick
// several (or "all of this service") and switch reminders on with a template, or off, in one go.
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BellOff, BellRing, CheckSquare, ChevronDown, ChevronRight, LayoutTemplate, Loader2, MessageCircle, Square, Users, Zap } from 'lucide-react'
import { api } from '@/components/client/api'
import { useToast } from '@/components/client/toast'
import { StatusChip, btnClass } from '@/components/ui'
import { cx, relDay, time as fmtTime } from '@/lib/format'
import type { AutomationTemplateDto } from '@/lib/reminders'
import type { UpcomingVisit } from '@/lib/services/reminders'
import { clockText, useTick } from './shared'

type State = 'all' | 'on' | 'off'

export function UpcomingList({ visits, templates, canManage }: { visits: UpcomingVisit[]; templates: AutomationTemplateDto[]; canManage: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const now = useTick()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [service, setService] = useState('')
  const [state, setState] = useState<State>('all')
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)

  const services = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>()
    for (const v of visits) v.serviceCodes.forEach((c, i) => m.set(c, { name: v.service.split(', ')[i] ?? c, n: (m.get(c)?.n ?? 0) + 1 }))
    return [...m.entries()].map(([code, x]) => ({ code, ...x })).sort((a, b) => b.n - a.n)
  }, [visits])
  const rows = visits.filter((v) => (!service || v.serviceCodes.includes(service)) && (state === 'all' || (state === 'on') === v.on))
  const ids = rows.map((v) => v.id)
  const sel = ids.filter((id) => picked.has(id))
  const allOn = ids.length > 0 && sel.length === ids.length
  const flip = (id: string) =>
    setPicked((cur) => {
      const n = new Set(cur)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })

  async function bulk(on: boolean, tpl?: AutomationTemplateDto | null) {
    if (!sel.length || busy) return
    setBusy(true)
    setMenu(false)
    try {
      const d = await api<{ changed: number }>('/automation/bulk', { body: { ids: sel.slice(0, 100), on, templateId: tpl?.id ?? null } })
      toast(on ? `Reminders on for ${d.changed} visit${d.changed === 1 ? '' : 's'}${tpl ? ` · ${tpl.name}` : ''}` : `Reminders off for ${d.changed} visit${d.changed === 1 ? '' : 's'}`)
      setPicked(new Set())
      router.refresh()
    } catch (e: any) {
      toast(e?.message ?? 'Could not change the visits', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {/* filters */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex rounded-full bg-white p-[3px] shadow-card ring-1 ring-slate-200/70">
          {(['all', 'on', 'off'] as const).map((s) => (
            <button key={s} type="button" onClick={() => setState(s)} aria-pressed={state === s} className={cx('h-8 rounded-full px-3.5 text-[13px] font-semibold transition', state === s ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800')}>
              {s === 'all' ? `All · ${visits.length}` : s === 'on' ? `On · ${visits.filter((v) => v.on).length}` : `Off · ${visits.filter((v) => !v.on).length}`}
            </button>
          ))}
        </span>
        <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          <button type="button" onClick={() => setService('')} className={cx('h-8 flex-none rounded-full px-3 text-[12.5px] font-semibold ring-1 transition', !service ? 'bg-primary text-white ring-primary' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>
            Every service
          </button>
          {services.map((s) => (
            <button key={s.code} type="button" onClick={() => setService(service === s.code ? '' : s.code)} className={cx('h-8 flex-none rounded-full px-3 text-[12.5px] font-semibold ring-1 transition', service === s.code ? 'bg-primary text-white ring-primary' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>
              {s.name} · {s.n}
            </button>
          ))}
        </div>
      </div>

      {/* the list */}
      <div className="overflow-hidden rounded-card bg-white shadow-card ring-1 ring-slate-200/60">
        {canManage && rows.length > 0 && (
          <button type="button" onClick={() => setPicked(allOn ? new Set() : new Set(ids))} className="flex w-full items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-left text-[13px] font-semibold text-slate-600 hover:bg-slate-50">
            {allOn ? <CheckSquare size={18} className="text-primary" /> : <Square size={18} className="text-slate-400" />}
            {allOn ? 'Untick all' : service ? `Tick all ${rows.length} of this service` : `Tick all ${rows.length}`}
          </button>
        )}
        {rows.map((v) => {
          const left = now != null ? new Date(v.visitAt).getTime() - now : null
          const nextLeft = v.next && now != null ? new Date(v.next.at).getTime() - now : null
          const on = picked.has(v.id)
          return (
            <div key={v.id} className={cx('flex items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0', on && 'bg-primary-50/50')}>
              {canManage && (
                <button type="button" onClick={() => flip(v.id)} aria-pressed={on} aria-label={`Tick ${v.requestNo}`} className="flex size-11 flex-none items-center justify-center rounded-lg hover:bg-slate-100">
                  {on ? <CheckSquare size={20} className="text-primary" /> : <Square size={20} className="text-slate-300" />}
                </button>
              )}
              <div className="w-[136px] flex-none">
                <div className="text-[15px] font-extrabold tabular-nums text-slate-900">{left == null ? '—' : left > 0 ? clockText(left) : 'now'}</div>
                <div className="text-[12px] text-slate-500">
                  {relDay(v.visitAt)} · {fmtTime(v.visitAt)}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="truncate text-[14px] font-bold text-slate-900">{v.patient || v.requestNo}</span>
                  <StatusChip status={v.status} sm />
                </div>
                <div className="mt-0.5 truncate text-[12.5px] text-slate-500">
                  {v.service || 'Home visit'}
                  {v.team && (
                    <>
                      {' · '}
                      <Users size={11} className="-mt-0.5 inline" /> {v.team}
                    </>
                  )}
                </div>
              </div>
              <div className="hidden w-[250px] flex-none md:block">
                {v.on ? (
                  <>
                    <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#15803D]">
                      <span className="relative flex size-2.5">
                        <span className="hc-ring absolute inset-0 rounded-full bg-[#22C55E]" />
                        <span className="relative size-2.5 rounded-full bg-[#22C55E]" />
                      </span>
                      On{v.templateName ? ` · ${v.templateName}` : ''}
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-slate-500">
                      {v.status === 'NEW' || v.status === 'VERIFIED' || v.status === 'RESCHEDULED' ? (
                        'starts when the visit is confirmed'
                      ) : v.next ? (
                        <>
                          <Zap size={11} className="-mt-0.5 inline text-[#D97706]" /> {v.next.name} in <b className="tabular-nums text-slate-700">{nextLeft != null ? clockText(nextLeft) : fmtTime(v.next.at)}</b>
                        </>
                      ) : (
                        'no more reminders to come'
                      )}
                      {v.whatsapp > 0 && (
                        <span className={cx('ml-2', v.whatsapp > 20 && 'font-semibold text-[#B45309]')}>
                          <MessageCircle size={11} className="-mt-0.5 inline" /> {v.whatsapp}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-400">
                    <BellOff size={14} /> Off
                  </span>
                )}
              </div>
              <Link href={`/requests/${v.id}?tab=automation`} className={btnClass('o', 'sm', 'flex-none')} title={`Open the reminders of ${v.requestNo}`}>
                <span className="hidden sm:inline">Open</span> <ChevronRight size={15} />
              </Link>
            </div>
          )
        })}
        {!rows.length && (
          <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <BellRing size={22} />
            </span>
            <div className="text-[15px] font-bold text-slate-700">{visits.length ? 'No visit matches these filters' : 'No visits in the next 7 days'}</div>
            <div className="max-w-[420px] text-[13px] text-slate-500">Visits appear here as soon as they are booked. Tick them and switch reminders on with a template.</div>
          </div>
        )}
      </div>

      {/* bulk bar */}
      {canManage && sel.length > 0 && (
        <div className="sticky bottom-3 z-10 mx-auto flex w-full max-w-[720px] flex-wrap items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-[0_16px_40px_rgba(15,23,42,0.35)]">
          <span className="min-w-0 flex-1 text-[13.5px] font-semibold">
            {sel.length} visit{sel.length === 1 ? '' : 's'} ticked{sel.length > 100 ? ' (first 100 at a time)' : ''}
          </span>
          <button type="button" onClick={() => bulk(false)} disabled={busy} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-white/80 hover:bg-white/10">
            <BellOff size={15} /> Switch off
          </button>
          <div className="relative">
            <button type="button" onClick={() => setMenu((m) => !m)} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#22C55E] px-4 text-[13.5px] font-bold hover:bg-[#16A34A] disabled:opacity-60">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <LayoutTemplate size={15} />} Apply template and switch on <ChevronDown size={15} />
            </button>
            {menu && (
              <div className="absolute bottom-full right-0 mb-2 w-[300px] overflow-hidden rounded-xl bg-white py-1 text-slate-900 shadow-[0_12px_32px_rgba(15,23,42,0.3)] ring-1 ring-slate-200">
                {templates.map((t) => (
                  <button key={t.id} type="button" onClick={() => bulk(true, t)} className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{t.name}</span>
                      {t.note && <span className="block truncate text-[12px] text-slate-500">{t.note}</span>}
                    </span>
                    {t.isDefault && <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700">default</span>}
                  </button>
                ))}
                <button type="button" onClick={() => bulk(true, null)} className="flex w-full items-center gap-2 border-t border-slate-100 px-3.5 py-2.5 text-left text-[13px] font-semibold text-slate-600 hover:bg-slate-50">
                  <Zap size={14} /> {templates.length ? 'Keep each visit’s own setup' : 'Standard plan (everyone, 5 times, via Outbox)'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
