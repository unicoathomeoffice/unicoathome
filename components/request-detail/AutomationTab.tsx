'use client'
// Request page → Automation: reminders for everyone on the visit. A countdown to the visit, then one card per person
// (patient, care team, driver, supervisors, coordinators, people added by hand) with their own times, App / WhatsApp,
// Outbox or direct, message and delivery status. Templates and "same as last visit" fill the cards in one click.
// Data and rules: lib/services/reminders.ts.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BellRing, CalendarClock, ChevronDown, History, LayoutTemplate, Loader2, MessageCircle, Phone, Plus, RefreshCw, Save, Send, Settings2, Sparkles, Trash2, UserPlus, Zap } from 'lucide-react'
import { api } from '@/components/client/api'
import { Drawer, Toggle } from '@/components/client'
import { useToast } from '@/components/client/toast'
import { Avatar, btnClass } from '@/components/ui'
import { cx, date as fmtDate, time as fmtTime } from '@/lib/format'
import { builtInSetup, dueAt, KIND_LABEL, nextDue, ROLE_KINDS, sortTimes, timeShort, type AutomationTemplateDto, type PersonKind, type Plan, type PlanPerson, type RoleKind, type RoleSetup } from '@/lib/reminders'
import { AutomationTemplates, type TemplateDraft } from '@/components/automation/AutomationTemplates'
import { clockText, Delivery, KIND_TONE, Ring, SetupEditor, useTick, type Setup } from '@/components/automation/shared'

type Last = { requestNo: string; date: string; roles: Partial<Record<PersonKind, RoleSetup>>; extra: { name: string; phone: string; role: string }[] } | null
type Activity = { id: string; to: string; status: string; at: string; text: string; error?: string }[]
type Extra = { name: string; phone: string; role: string }

const setupOf = (p: PlanPerson): Setup => ({ on: p.on, times: p.times, app: p.app, wa: p.wa, direct: p.direct, body: p.body })

export function AutomationTab({
  requestId,
  plan,
  templates: tpls0,
  suggestedId,
  last,
  activity,
  canManage,
  canApprove,
  canTemplates,
  waReady,
  services,
  bodies,
}: {
  requestId: string
  plan: Plan
  templates: AutomationTemplateDto[]
  /** the template for this visit's service, else the default one */
  suggestedId?: string
  last: Last
  activity: Activity
  canManage: boolean
  canApprove: boolean
  canTemplates: boolean
  waReady: boolean
  services: { code: string; name: string }[]
  bodies: Record<RoleKind, string>
}) {
  const router = useRouter()
  const toast = useToast()
  const now = useTick()
  const readOnly = !canManage || plan.stage === 'DONE' || plan.stage === 'NONE'

  const initial = useMemo(
    () => ({
      on: plan.on,
      templateId: plan.templateId ?? null,
      people: Object.fromEntries(plan.people.map((p) => [p.key, setupOf(p)])) as Record<string, Setup>,
      extra: plan.people.filter((p) => p.kind === 'CUSTOM').map((p) => ({ name: p.name, phone: p.phone ?? '', role: p.role })) as Extra[],
    }),
    [plan],
  )
  const [on, setOn] = useState(initial.on)
  const [templateId, setTemplateId] = useState<string | null>(initial.templateId)
  const [people, setPeople] = useState(initial.people)
  const [extra, setExtra] = useState<Extra[]>(initial.extra)
  const [templates, setTemplates] = useState(tpls0)
  useEffect(() => {
    setOn(initial.on)
    setTemplateId(initial.templateId)
    setPeople(initial.people)
    setExtra(initial.extra)
  }, [initial])
  const [busy, setBusy] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const [adding, setAdding] = useState(false)
  const [np, setNp] = useState<Extra>({ name: '', phone: '', role: '' })
  const [moreCoords, setMoreCoords] = useState(false)
  const [menu, setMenu] = useState(false)

  const dirty = on !== initial.on || templateId !== initial.templateId || JSON.stringify(people) !== JSON.stringify(initial.people) || JSON.stringify(extra) !== JSON.stringify(initial.extra)
  const val = (p: PlanPerson) => people[p.key] ?? setupOf(p)
  const patch = (key: string, v: Setup) => setPeople((cur) => ({ ...cur, [key]: v }))

  // ---- fill the cards from a template / the last visit (nothing is saved until Save)
  function applyRoles(roles: Partial<Record<PersonKind, RoleSetup>>, opts: { fill: boolean; keepText?: boolean }) {
    const next = { ...people }
    let lostDirect = false
    for (const p of plan.people) {
      const s = roles[p.kind] ?? (opts.fill && p.kind !== 'CUSTOM' ? builtInSetup(p.kind) : null)
      if (!s) continue
      if (s.direct && !canApprove) lostDirect = true
      next[p.key] = {
        on: p.kind === 'COORDINATOR' ? s.on && !!p.primary : s.on,
        times: sortTimes(s.times),
        app: s.app && !!p.userId,
        wa: s.wa,
        direct: s.direct && canApprove,
        body: s.text || (p.kind === 'CUSTOM' ? p.baseBody : bodies[p.kind as RoleKind] ?? p.baseBody),
      }
    }
    setPeople(next)
    return lostDirect
  }
  function applyTemplate(t: AutomationTemplateDto) {
    const lost = applyRoles(t.roles, { fill: true })
    setTemplateId(t.id)
    setOn(true)
    setDrawer(false)
    setMenu(false)
    toast(lost ? `“${t.name}” applied — “Send directly” needs a person who may approve WhatsApp, so those wait in the Outbox` : `“${t.name}” applied — press Save to start`, lost ? 'info' : 'ok')
  }
  function applyLast() {
    if (!last) return
    const lost = applyRoles(last.roles, { fill: false })
    const have = new Set(extra.map((e) => e.phone.replace(/\D/g, '')))
    setExtra([...extra, ...last.extra.filter((e) => !have.has(e.phone.replace(/\D/g, '')))])
    setOn(true)
    toast(lost ? `Same as the visit of ${last.date} — direct sending left on Outbox` : `Same as the visit of ${last.date} — press Save to start`, lost ? 'info' : 'ok')
  }
  function switchOn(v: boolean) {
    setOn(v)
    // first time for this visit: start from the suggested template
    if (v && !plan.on && !plan.templateId && !templateId && !plan.people.some((p) => p.sent.length)) {
      const t = templates.find((x) => x.id === suggestedId)
      if (t) applyTemplate(t)
    }
  }

  async function save() {
    setBusy('save')
    try {
      await api(`/requests/${requestId}/automation`, {
        method: 'PUT',
        body: {
          on,
          templateId,
          people: plan.people.filter((p) => p.kind !== 'CUSTOM' || extra.some((e) => e.phone === p.phone)).map((p) => ({ key: p.key, on: val(p).on, direct: val(p).direct, app: val(p).app, wa: val(p).wa, text: val(p).body, times: val(p).times })),
          extra,
        },
      })
      toast(on ? 'Reminders saved and running' : 'Saved — reminders are off for this visit')
      router.refresh()
    } catch (e: any) {
      toast(e?.message ?? 'Could not save', 'err')
    } finally {
      setBusy('')
    }
  }
  async function sendNow(p: PlanPerson) {
    setBusy(`send:${p.key}`)
    try {
      const d = await api<{ state: string; note?: string }>(`/requests/${requestId}/automation/send`, { body: { key: p.key, text: val(p).body } })
      if (d.state === 'OUTBOX') toast(`Message for ${p.name} is waiting in the Outbox for approval`)
      else if (d.state === 'SENT') toast(`Sent to ${p.name}`)
      else if (d.state === 'APP') toast(`App notification sent to ${p.name}${d.note ? ` · WhatsApp: ${d.note}` : ''}`, 'info')
      else toast(d.note ?? 'Nothing was sent', 'err')
      router.refresh()
    } catch (e: any) {
      toast(e?.message ?? 'Could not send', 'err')
    } finally {
      setBusy('')
    }
  }

  // ---- the open tab sends a reminder the moment it is due (one timer, no polling)
  const ticking = useRef(false)
  useEffect(() => {
    if (!plan.on || plan.stage !== 'PRE' || dirty) return
    const t0 = Date.now()
    const next = plan.people.map((p) => nextDue(p, t0)?.at.getTime()).filter((x): x is number => !!x).sort((a, b) => a - b)[0]
    if (!next || next - t0 > 12 * 3600_000) return
    const id = setTimeout(async () => {
      if (ticking.current) return
      ticking.current = true
      try {
        await api(`/requests/${requestId}/automation/tick`, { method: 'POST', body: {} })
      } catch {}
      ticking.current = false
      router.refresh()
    }, next - t0 + 1500)
    return () => clearTimeout(id)
  }, [plan, dirty, requestId, router])

  // ---- numbers for the hero
  const visitMs = plan.visitAt ? new Date(plan.visitAt).getTime() : null
  const left = visitMs != null && now != null ? visitMs - now : null
  const active = plan.people.filter((p) => val(p).on)
  const rail = plan.visitAt ? sortTimes(active.flatMap((p) => val(p).times)).map((t) => ({ t, at: dueAt(plan.visitAt!, t).getTime() })) : []
  const nextIdx = now != null ? rail.findIndex((x) => x.at > now) : -1
  const upcoming =
    now != null
      ? active
          .map((p) => ({ p, nd: nextDue({ on: true, times: val(p).times, anchor: p.anchor, sent: p.sent }, now) }))
          .filter((x) => x.nd)
          .sort((a, b) => a.nd!.at.getTime() - b.nd!.at.getTime())[0]
      : undefined
  const waCount = now != null ? active.reduce((n, p) => n + (val(p).wa && !p.blocked ? val(p).times.filter((t) => dueAt(p.anchor, t).getTime() > now).length : 0), 0) : 0
  const tiles = left != null && left > 0 ? [Math.floor(left / 86400_000), Math.floor((left % 86400_000) / 3600_000), Math.floor((left % 3600_000) / 60_000), Math.floor((left % 60_000) / 1000)] : null
  const tpl = templates.find((t) => t.id === templateId)
  const coordsOff = plan.people.filter((p) => p.kind === 'COORDINATOR' && !val(p).on && !p.primary)
  const shown = plan.people.filter((p) => moreCoords || !coordsOff.includes(p))
  const previewVars = Object.fromEntries(ROLE_KINDS.map((k) => [k, plan.people.find((p) => p.kind === k)?.vars]).filter((x) => x[1])) as Partial<Record<RoleKind, Record<string, string>>>

  return (
    <div className="flex flex-col gap-4">
      {/* ------------------------------------------------------------ hero: countdown to the visit */}
      <section className="relative overflow-hidden rounded-card bg-gradient-to-br from-navy via-[#1B4F8F] to-primary p-5 text-white shadow-card sm:p-6">
        <span className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-white/10" aria-hidden />
        <span className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-teal/20 blur-2xl" aria-hidden />
        <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[.12em] text-white/70">
              <CalendarClock size={15} /> {plan.stage === 'DONE' ? 'Visit' : 'Visit starts in'}
            </div>
            {plan.stage === 'NONE' ? (
              <div className="mt-2 text-[22px] font-extrabold">No visit time yet</div>
            ) : plan.stage === 'DONE' ? (
              <div className="mt-2 text-[22px] font-extrabold">Visit started — reminders finished</div>
            ) : tiles ? (
              <div className="mt-2 flex items-end gap-2" role="timer" aria-label={`Visit in ${clockText(left!)}`}>
                {(['days', 'hours', 'min', 'sec'] as const).map((label, i) =>
                  i === 0 && !tiles[0] ? null : (
                    <div key={label} className="flex flex-col items-center">
                      <span className="flex h-[58px] min-w-[58px] items-center justify-center rounded-2xl bg-white/15 px-2 text-[30px] font-extrabold tabular-nums ring-1 ring-white/25 backdrop-blur-sm">{String(tiles[i]).padStart(2, '0')}</span>
                      <span className="mt-1 text-[10.5px] font-semibold uppercase tracking-[.1em] text-white/65">{label}</span>
                    </div>
                  ),
                )}
              </div>
            ) : (
              <div className="mt-2 text-[22px] font-extrabold tabular-nums">{now == null ? '— — : — —' : 'Visit time has come'}</div>
            )}
            {plan.visitAt && (
              <div className="mt-2 text-[13.5px] text-white/85">
                {fmtDate(plan.visitAt)} · {fmtTime(plan.visitAt)}
                {plan.pickupAt && <> · car pick-up {fmtTime(plan.pickupAt)}</>}
              </div>
            )}
          </div>

          <div className="ml-auto flex min-w-[250px] flex-1 flex-col gap-2 sm:max-w-[360px]">
            <div className={cx('flex items-center gap-3 rounded-2xl px-4 py-3 ring-1 backdrop-blur-sm', on ? 'bg-white/20 ring-white/40' : 'bg-white/10 ring-white/20')}>
              <span className={cx('relative flex size-10 flex-none items-center justify-center rounded-full', on ? 'bg-[#22C55E]' : 'bg-white/15')}>
                {on && plan.stage === 'PRE' && <span className="hc-ring absolute inset-0 rounded-full bg-[#22C55E]" />}
                <BellRing size={19} className="relative" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-bold leading-tight">{on ? 'Reminders on' : 'Reminders off'}</div>
                <div className="truncate text-[12px] text-white/75">{on ? `${active.length} ${active.length === 1 ? 'person' : 'people'}${tpl ? ` · ${tpl.name}` : ''}` : 'Nothing is sent for this visit'}</div>
              </div>
              <Toggle on={on} onChange={switchOn} disabled={readOnly} label="Reminders for this visit" />
            </div>
            {on && plan.stage !== 'DONE' && (
              <div className="rounded-2xl bg-white/10 px-4 py-2.5 text-[13px] ring-1 ring-white/15">
                {plan.stage === 'WAIT' ? (
                  'Reminders start once the visit is confirmed.'
                ) : upcoming ? (
                  <span className="flex items-center gap-2">
                    <Zap size={14} className="flex-none text-[#FDE68A]" />
                    <span className="min-w-0 flex-1 truncate">
                      Next: <b>{upcoming.p.name}</b> · {timeShort(upcoming.nd!.t)}
                    </span>
                    <b className="tabular-nums">{now != null ? clockText(upcoming.nd!.at.getTime() - now) : ''}</b>
                  </span>
                ) : (
                  'No more reminders to come.'
                )}
              </div>
            )}
          </div>
        </div>

        {/* the reminder times as a rail up to the visit */}
        {on && rail.length > 0 && plan.stage !== 'DONE' && (
          <div className="relative mt-5 flex items-start overflow-x-auto pb-1 no-scrollbar">
            {rail.map((x, i) => {
              const done = now != null && x.at <= now
              const isNext = i === nextIdx
              return (
                <div key={x.t} className="flex min-w-[78px] flex-1 flex-col items-center">
                  <div className="flex w-full items-center">
                    <span className={cx('h-[3px] flex-1 rounded-full', i === 0 ? 'bg-transparent' : done || isNext ? 'bg-white/70' : 'bg-white/20')} />
                    <span className={cx('relative flex size-4 flex-none items-center justify-center rounded-full ring-2', done ? 'bg-white ring-white' : isNext ? 'bg-[#FDE68A] ring-[#FDE68A]' : 'bg-transparent ring-white/45')}>{isNext && <span className="hc-ring absolute inset-0 rounded-full bg-[#FDE68A]" />}</span>
                    <span className={cx('h-[3px] flex-1 rounded-full', done ? 'bg-white/70' : 'bg-white/20')} />
                  </div>
                  <span className={cx('mt-1.5 text-[12px] font-bold', done ? 'text-white/60' : 'text-white')}>{timeShort(x.t)}</span>
                  <span className="text-[10.5px] text-white/60">{fmtTime(new Date(x.at))}</span>
                </div>
              )
            })}
            <div className="flex min-w-[78px] flex-1 flex-col items-center">
              <div className="flex w-full items-center">
                <span className="h-[3px] flex-1 rounded-full bg-white/20" />
                <span className="flex size-4 flex-none rounded-full bg-[#22C55E] ring-2 ring-white" />
                <span className="h-[3px] flex-1 bg-transparent" />
              </div>
              <span className="mt-1.5 text-[12px] font-bold">Visit</span>
              <span className="text-[10.5px] text-white/60">{plan.visitAt ? fmtTime(plan.visitAt) : ''}</span>
            </div>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------ quick start */}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button type="button" onClick={() => setMenu((v) => !v)} className={btnClass('p', 'md')}>
              <LayoutTemplate size={16} /> {tpl ? tpl.name : 'Apply template'} <ChevronDown size={15} />
            </button>
            {menu && (
              <div className="absolute left-0 top-full z-20 mt-1 w-[300px] overflow-hidden rounded-xl bg-white py-1 shadow-[0_12px_32px_rgba(15,23,42,0.18)] ring-1 ring-slate-200">
                {templates.map((t) => (
                  <button key={t.id} type="button" onClick={() => applyTemplate(t)} className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-slate-900">{t.name}</span>
                      {t.note && <span className="block truncate text-[12px] text-slate-500">{t.note}</span>}
                    </span>
                    {t.id === suggestedId && <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700">{t.isDefault ? 'default' : 'for this service'}</span>}
                  </button>
                ))}
                {!templates.length && <div className="px-3.5 py-3 text-[13px] text-slate-500">No templates yet — make one in “Templates”.</div>}
                <button type="button" onClick={() => (applyRoles({}, { fill: true }), setTemplateId(null), setOn(true), setMenu(false))} className="flex w-full items-center gap-2 border-t border-slate-100 px-3.5 py-2.5 text-left text-[13px] font-semibold text-slate-600 hover:bg-slate-50">
                  <Sparkles size={14} /> Standard plan (everyone, 5 times, via Outbox)
                </button>
              </div>
            )}
          </div>
          <button type="button" onClick={applyLast} disabled={!last} title={last ? `Copies the reminder setup of ${last.requestNo}` : 'This patient has no earlier visit with reminders'} className={btnClass('o', 'md')}>
            <History size={16} /> {last ? `Same as last visit · ${last.date}` : 'Same as last visit'}
          </button>
          {canTemplates && (
            <button
              type="button"
              onClick={() => {
                const roles: Partial<Record<RoleKind, RoleSetup>> = {}
                for (const k of ROLE_KINDS) {
                  const p = plan.people.find((x) => x.kind === k && val(x).on) ?? plan.people.find((x) => x.kind === k)
                  if (p) roles[k] = { on: val(p).on, times: val(p).times, app: val(p).app, wa: val(p).wa, direct: val(p).direct, text: val(p).body.trim() === bodies[k].trim() ? undefined : val(p).body }
                }
                setDraft({ name: '', roles })
                setDrawer(true)
              }}
              className={btnClass('o', 'md')}
            >
              <Save size={16} /> Save as template
            </button>
          )}
          <button type="button" onClick={() => (setDraft(null), setDrawer(true))} className={btnClass('ghost', 'md')}>
            <Settings2 size={16} /> Templates
          </button>
          {on && waCount > 0 && (
            <span className={cx('ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold', waCount > 20 ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-slate-100 text-slate-600')} title="WhatsApp messages still to go for this visit. The hospital number has hourly limits — fewer times or App-only for staff keeps it safe.">
              <MessageCircle size={14} /> {waCount} WhatsApp to go{waCount > 20 ? ' — many' : ''}
            </span>
          )}
        </div>
      )}
      {!waReady && <div className="rounded-xl bg-[#FFFBEB] px-4 py-2.5 text-[13px] font-medium text-[#B45309] ring-1 ring-[#FDE68A]">The hospital WhatsApp is not connected (Settings → WhatsApp). Until it is, only app notifications go out.</div>}

      {/* ------------------------------------------------------------ one card per person */}
      <div className={cx('grid gap-4 xl:grid-cols-2', !on && 'opacity-70')}>
        {shown.map((p) => {
          const v = val(p)
          const tone = KIND_TONE[p.kind]
          const nd = now != null ? nextDue({ on: v.on, times: v.times, anchor: p.anchor, sent: p.sent }, now) : null
          const leftMs = nd && now != null ? nd.at.getTime() - now : null
          // the ring empties from the person's previous reminder time to the next one
          const prev = nd ? Math.max(0, ...v.times.map((t) => dueAt(p.anchor, t).getTime()).filter((x) => x < nd.at.getTime())) : 0
          const spanMs = nd ? (prev ? nd.at.getTime() - prev : Math.max(leftMs ?? 0, 3600_000)) : 1
          const lastMark = [...p.sent].filter((s) => s.forAt === p.anchor && s.state !== 'MISSED').sort((a, b) => b.at.localeCompare(a.at))[0]
          const isExtra = p.kind === 'CUSTOM'
          return (
            <article key={p.key} className={cx('relative overflow-hidden rounded-card bg-white shadow-card ring-1 transition', v.on && on ? tone.ring : 'ring-slate-200/60')}>
              <span className={cx('absolute inset-y-0 left-0 w-1.5', v.on ? tone.bar : 'bg-slate-200')} aria-hidden />
              <div className="flex items-center gap-3 py-3.5 pl-5 pr-4">
                <Avatar name={p.name} photo={p.photoUrl} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[15px] font-bold text-slate-900">{p.name}</span>
                    <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold', tone.soft)}>{KIND_LABEL[p.kind]}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-slate-500">
                    {p.role !== KIND_LABEL[p.kind] && <span className="truncate">{p.role}</span>}
                    {p.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={11} /> {p.phone}
                      </span>
                    )}
                  </div>
                </div>
                {v.on && on && plan.stage !== 'DONE' && (
                  <Ring leftMs={leftMs} spanMs={spanMs} color={tone.stroke}>
                    <span className="text-center leading-none">
                      <span className={cx('block text-[10.5px] font-extrabold tabular-nums', tone.text)}>{leftMs != null ? (leftMs > 3600_000 ? `${Math.floor(leftMs / 3600_000)}h${String(Math.floor((leftMs % 3600_000) / 60_000)).padStart(2, '0')}` : clockText(leftMs)) : '✓'}</span>
                    </span>
                  </Ring>
                )}
                <Toggle on={v.on} onChange={(x) => patch(p.key, { ...v, on: x })} disabled={readOnly} label={`Reminders for ${p.name}`} />
              </div>
              <div className="border-t border-slate-100 py-3.5 pl-5 pr-4">
                <SetupEditor kind={p.kind} value={v} onChange={(nv) => patch(p.key, nv)} baseBody={p.baseBody} vars={p.vars} canApprove={canApprove} disabled={readOnly} anchor={p.anchor} marks={p.sent} hasApp={!!p.userId} waNote={p.blocked} now={now} gender={p.gender} />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {lastMark ? (
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
                      Last: {timeShort(lastMark.t)} · <Delivery s={lastMark} /> · {fmtTime(lastMark.at)}
                      {lastMark.note && lastMark.state !== 'SENT' && <span className="text-slate-400">({lastMark.note})</span>}
                    </span>
                  ) : (
                    <span className="text-[12px] text-slate-400">{v.on ? (nd ? `Next ${fmtTime(nd.at)}` : 'No reminder to come') : 'Switched off'}</span>
                  )}
                  <span className="flex-1" />
                  {isExtra && !readOnly && (
                    <button type="button" onClick={() => setExtra(extra.filter((e) => e.phone !== p.phone))} className={btnClass('ghost', 'sm', 'px-2 text-[#B91C1C]')} title="Remove this person" aria-label="Remove this person">
                      <Trash2 size={14} />
                    </button>
                  )}
                  {canManage && plan.stage === 'PRE' && (
                    <button type="button" onClick={() => sendNow(p)} disabled={busy === `send:${p.key}` || (!p.phone && !p.userId)} className={btnClass('o', 'sm')} title={v.direct ? 'Sends this message now' : 'Puts this message in the Outbox now'}>
                      {busy === `send:${p.key}` ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send now
                    </button>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
      {coordsOff.length > 0 && (
        <button type="button" onClick={() => setMoreCoords((v) => !v)} className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-slate-600 shadow-card ring-1 ring-slate-200/70 hover:bg-slate-50">
          <ChevronDown size={15} className={cx('transition', moreCoords && 'rotate-180')} /> {moreCoords ? 'Hide' : 'Show'} {coordsOff.length} other coordinator{coordsOff.length === 1 ? '' : 's'} (switched off)
        </button>
      )}

      {/* ------------------------------------------------------------ add a person by hand */}
      {!readOnly &&
        (adding ? (
          <div className="rounded-card bg-white p-4 shadow-card ring-1 ring-slate-200/60">
            <div className="mb-2 flex items-center gap-2 text-[14px] font-bold">
              <UserPlus size={16} className="text-primary" /> Add a person to remind
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <input value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} placeholder="Name" maxLength={80} className="hc-input" autoFocus />
              <input value={np.phone} onChange={(e) => setNp({ ...np, phone: e.target.value })} placeholder="WhatsApp number" inputMode="tel" maxLength={24} className="hc-input" />
              <input value={np.role} onChange={(e) => setNp({ ...np, role: e.target.value })} placeholder="Who they are (e.g. Son, Ward in-charge)" maxLength={60} className="hc-input" />
              <div className="flex gap-2">
                <button
                  type="button"
                  className={btnClass('p', 'md')}
                  onClick={() => {
                    if (!np.name.trim() || np.phone.replace(/\D/g, '').length < 10) return toast('Write the name and a full WhatsApp number', 'err')
                    setExtra([...extra, { name: np.name.trim(), phone: np.phone.trim(), role: np.role.trim() || 'Added person' }])
                    setNp({ name: '', phone: '', role: '' })
                    setAdding(false)
                    toast('Added — press Save, then set their times', 'info')
                  }}
                >
                  Add
                </button>
                <button type="button" onClick={() => setAdding(false)} className={btnClass('o', 'md')}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="flex items-center justify-center gap-2 rounded-card border-[1.5px] border-dashed border-slate-300 py-3.5 text-[13.5px] font-semibold text-slate-500 hover:bg-white">
            <Plus size={16} /> Add a person (family member, anyone with WhatsApp)
          </button>
        ))}
      {extra.filter((e) => !plan.people.some((p) => p.phone === e.phone)).length > 0 && (
        <div className="rounded-xl bg-primary-50 px-4 py-2.5 text-[13px] text-primary-700">
          New: {extra.filter((e) => !plan.people.some((p) => p.phone === e.phone)).map((e) => `${e.name} (${e.phone})`).join(', ')} — press Save to add their card.
        </div>
      )}

      {/* ------------------------------------------------------------ what went out */}
      <section className="rounded-card bg-white shadow-card ring-1 ring-slate-200/60">
        <div className="flex items-center gap-2 px-5 pt-4">
          <div className="text-[15px] font-bold">Sent reminders</div>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px] font-semibold text-slate-600">{activity.length}</span>
          <span className="flex-1" />
          <button type="button" onClick={() => router.refresh()} className={btnClass('ghost', 'sm')} title="Check the delivery status again">
            <RefreshCw size={14} /> Refresh status
          </button>
        </div>
        {activity.length ? (
          <ul className="divide-y divide-slate-100 px-5 pb-3 pt-2">
            {activity.map((m) => (
              <li key={m.id} className="flex items-start gap-3 py-2.5">
                <span className="mt-0.5 flex size-8 flex-none items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D]">
                  <MessageCircle size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
                    <span className="font-semibold text-slate-900">{m.to}</span>
                    <Delivery s={{ state: 'SENT', delivery: m.status }} className="text-[12px]" />
                    <span className="ml-auto text-[12px] text-slate-500">
                      {fmtDate(m.at)} · {fmtTime(m.at)}
                    </span>
                  </div>
                  <div className="mt-0.5 line-clamp-2 whitespace-pre-line text-[12.5px] leading-[18px] text-slate-500">{m.text}</div>
                  {m.error && <div className="mt-0.5 text-[12px] font-medium text-[#B91C1C]">{m.error}</div>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-5 pb-5 pt-2 text-[13px] text-slate-400">Nothing sent yet. WhatsApp reminders appear here with their delivery status (sent ✓, delivered ✓✓, read).</div>
        )}
      </section>
      <div className="text-[12px] leading-[18px] text-slate-500">Reminders go out by themselves, normally within about 5 minutes of their time (at once while this tab is open). “Ask in Outbox” messages wait for approval in WhatsApp → Outbox; “Send directly” ones go without it. A reminder that could not go in time is not sent late.</div>

      {/* ------------------------------------------------------------ save bar */}
      {dirty && !readOnly && (
        <div className="sticky bottom-3 z-10 mx-auto flex w-full max-w-[560px] items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-[0_16px_40px_rgba(15,23,42,0.35)]">
          <span className="min-w-0 flex-1 text-[13.5px] font-semibold">{on ? 'Changes not saved yet' : 'Reminders will be switched off'}</span>
          <button
            type="button"
            onClick={() => {
              setOn(initial.on)
              setTemplateId(initial.templateId)
              setPeople(initial.people)
              setExtra(initial.extra)
            }}
            className="h-9 rounded-lg px-3 text-[13px] font-semibold text-white/75 hover:bg-white/10"
          >
            Undo
          </button>
          <button type="button" onClick={save} disabled={busy === 'save'} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#22C55E] px-4 text-[13.5px] font-bold text-white hover:bg-[#16A34A] disabled:opacity-60">
            {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {on ? 'Save & start' : 'Save'}
          </button>
        </div>
      )}

      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Automation templates" sub="Reminder setups you can apply to any visit in one click" width={640}>
        <AutomationTemplates templates={templates} services={services} bodies={bodies} vars={previewVars} canEdit={canTemplates} canApprove={canApprove} onApply={readOnly ? undefined : applyTemplate} draft={draft} onChanged={setTemplates} />
      </Drawer>
    </div>
  )
}
