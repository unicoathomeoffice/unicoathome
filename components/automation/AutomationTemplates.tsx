'use client'
// The template maker: named reminder setups per role (patient, care team, driver, car supervisor, security
// supervisor, coordinators) — who gets reminders, when, App / WhatsApp, Outbox or direct, and the message. A template
// can be tied to services; with Auto-start, new visits of those services start reminders by themselves.
// Used in a Drawer on the visit's Automation tab and in full on the Automation page.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ChevronDown, Copy, Loader2, Pencil, Plus, Sparkles, Star, Trash2, Zap } from 'lucide-react'
import { api } from '@/components/client/api'
import { Toggle } from '@/components/client'
import { useToast } from '@/components/client/toast'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import { builtInSetup, KIND_LABEL, ROLE_KINDS, sampleVars, timeShort, type AutomationTemplateDto, type RoleKind, type RoleSetups } from '@/lib/reminders'
import { KIND_TONE, SetupEditor, type Setup } from './shared'

export type TemplateDraft = { name: string; roles: RoleSetups }
type Editing = { id: string | null; name: string; note: string; services: string[]; autoStart: boolean; isDefault: boolean; roles: Record<RoleKind, Setup> }

export function AutomationTemplates({
  templates,
  services,
  bodies,
  vars = {},
  canEdit,
  canApprove,
  onApply,
  draft,
  onChanged,
}: {
  templates: AutomationTemplateDto[]
  services: { code: string; name: string }[]
  /** the standard message of each role (Settings → Templates) */
  bodies: Record<RoleKind, string>
  /** values for the previews (the open visit's), else samples */
  vars?: Partial<Record<RoleKind, Record<string, string>>>
  canEdit: boolean
  canApprove: boolean
  onApply?: (t: AutomationTemplateDto) => void
  /** start with a new template filled from a visit ("Save as template") */
  draft?: TemplateDraft | null
  onChanged?: (list: AutomationTemplateDto[]) => void
}) {
  const router = useRouter()
  const toast = useToast()
  const [list, setList] = useState(templates)
  const [edit, setEdit] = useState<Editing | null>(null)
  const [openRole, setOpenRole] = useState<RoleKind | null>('PATIENT')
  const [busy, setBusy] = useState('')

  const toEditing = (t: { id: string | null; name: string; note?: string; services?: string[]; autoStart?: boolean; isDefault?: boolean; roles: RoleSetups }): Editing => ({
    id: t.id,
    name: t.name,
    note: t.note ?? '',
    services: t.services ?? [],
    autoStart: !!t.autoStart,
    isDefault: !!t.isDefault,
    roles: Object.fromEntries(
      ROLE_KINDS.map((k) => {
        const s = t.roles[k] ?? builtInSetup(k)
        return [k, { on: s.on, times: s.times, app: s.app, wa: s.wa, direct: s.direct && canApprove ? true : s.direct, body: s.text || bodies[k] }]
      }),
    ) as Record<RoleKind, Setup>,
  })
  useEffect(() => {
    if (draft) setEdit(toEditing({ id: null, name: draft.name, roles: draft.roles }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  const update = (next: AutomationTemplateDto[]) => {
    const sorted = [...next].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))
    setList(sorted)
    onChanged?.(sorted)
    router.refresh()
  }

  async function save() {
    if (!edit) return
    if (!edit.name.trim()) return toast('Give the template a name', 'err')
    setBusy('save')
    try {
      const body = {
        name: edit.name,
        note: edit.note || undefined,
        services: edit.services,
        autoStart: edit.autoStart && edit.services.length > 0,
        isDefault: edit.isDefault,
        roles: Object.fromEntries(ROLE_KINDS.map((k) => [k, { on: edit.roles[k].on, times: edit.roles[k].times, app: edit.roles[k].app, wa: edit.roles[k].wa, direct: edit.roles[k].direct, text: edit.roles[k].body.trim() === bodies[k].trim() ? '' : edit.roles[k].body }])),
      }
      const { template } = edit.id ? await api<{ template: AutomationTemplateDto }>(`/automation-templates/${edit.id}`, { method: 'PATCH', body }) : await api<{ template: AutomationTemplateDto }>('/automation-templates', { body })
      update([...list.filter((t) => t.id !== template.id).map((t) => (template.isDefault ? { ...t, isDefault: false } : t)), template])
      toast(edit.id ? 'Template saved' : 'Template made')
      setEdit(null)
    } catch (e: any) {
      toast(e?.message ?? 'Could not save the template', 'err')
    } finally {
      setBusy('')
    }
  }
  async function remove(t: AutomationTemplateDto) {
    if (!window.confirm(`Delete the template “${t.name}”? Visits already using it keep their own choices.`)) return
    setBusy(t.id)
    try {
      await api(`/automation-templates/${t.id}`, { method: 'DELETE' })
      update(list.filter((x) => x.id !== t.id))
      toast('Template deleted')
    } catch (e: any) {
      toast(e?.message ?? 'Could not delete', 'err')
    } finally {
      setBusy('')
    }
  }

  // ------------------------------------------------------------ the editor
  if (edit) {
    const setRole = (k: RoleKind, v: Setup) => setEdit({ ...edit, roles: { ...edit.roles, [k]: v } })
    return (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={() => setEdit(null)} className="inline-flex w-fit items-center gap-1.5 text-[13px] font-semibold text-slate-500 hover:text-slate-800">
          <ArrowLeft size={15} /> All templates
        </button>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="hc-label">Template name</span>
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={80} placeholder="e.g. Sample collection with car" className="hc-input mt-1 w-full" autoFocus />
          </label>
          <label className="block">
            <span className="hc-label">Note (optional)</span>
            <input value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} maxLength={200} placeholder="When to use it" className="hc-input mt-1 w-full" />
          </label>
        </div>

        <div className="rounded-2xl bg-slate-50 p-3.5 ring-1 ring-slate-200/70">
          <div className="hc-label">Services this template is for</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {services.map((s) => {
              const on = edit.services.includes(s.code)
              return (
                <button key={s.code} type="button" aria-pressed={on} onClick={() => setEdit({ ...edit, services: on ? edit.services.filter((x) => x !== s.code) : [...edit.services, s.code], autoStart: on && edit.services.length === 1 ? false : edit.autoStart })} className={cx('h-8 rounded-full px-3 text-[12.5px] font-semibold ring-1 transition', on ? 'bg-primary text-white ring-primary' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>
                  {s.name}
                </button>
              )
            })}
          </div>
          <div className="mt-3 flex items-start gap-3">
            <Toggle on={edit.autoStart && edit.services.length > 0} onChange={(v) => setEdit({ ...edit, autoStart: v })} disabled={!edit.services.length} label="Auto-start" />
            <div className="min-w-0 text-[13px]">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Zap size={14} className="text-[#D97706]" /> Auto-start for these services
              </div>
              <div className="text-[12px] leading-[17px] text-slate-500">{edit.services.length ? 'New visits of the picked services start reminders with this template by themselves, a few minutes after they are confirmed.' : 'Pick at least one service first. Without Auto-start the template is only suggested on those visits.'}</div>
            </div>
          </div>
          <div className="mt-2.5 flex items-center gap-3">
            <Toggle on={edit.isDefault} onChange={(v) => setEdit({ ...edit, isDefault: v })} label="Default template" />
            <div className="text-[13px] font-semibold text-slate-800">
              Default template <span className="font-normal text-slate-500">— used when reminders are switched on for a visit with no other template</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {ROLE_KINDS.map((k) => {
            const v = edit.roles[k]
            const open = openRole === k
            const tone = KIND_TONE[k]
            return (
              <div key={k} className={cx('overflow-hidden rounded-2xl bg-white ring-1', open ? tone.ring : 'ring-slate-200/70')}>
                <div className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className={cx('h-9 w-1.5 flex-none rounded-full', tone.bar)} />
                  <button type="button" onClick={() => setOpenRole(open ? null : k)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-bold text-slate-900">{KIND_LABEL[k]}</span>
                      <span className="block truncate text-[12px] text-slate-500">{v.on ? `${v.times.map(timeShort).join(' · ') || 'no times'} · ${[v.app && 'App', v.wa && (v.direct ? 'WhatsApp directly' : 'WhatsApp via Outbox')].filter(Boolean).join(' + ') || 'nothing'}` : 'No reminders'}</span>
                    </span>
                    <ChevronDown size={16} className={cx('flex-none text-slate-400 transition', open && 'rotate-180')} />
                  </button>
                  <Toggle on={v.on} onChange={(on) => setRole(k, { ...v, on })} label={`${KIND_LABEL[k]} reminders`} />
                </div>
                {open && (
                  <div className="border-t border-slate-100 px-3.5 py-3">
                    <SetupEditor kind={k} value={v} onChange={(nv) => setRole(k, nv)} baseBody={bodies[k]} vars={vars[k] ?? sampleVars(k)} canApprove={canApprove} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {!canApprove && <div className="text-[12px] text-slate-500">“Send directly” can only be switched on by a person who may approve WhatsApp (super admin).</div>}
        <div className="sticky bottom-0 -mx-1 flex gap-2 bg-white/95 px-1 py-2 backdrop-blur">
          <button type="button" onClick={save} disabled={busy === 'save'} className={btnClass('p', 'md', 'flex-1')}>
            {busy === 'save' && <Loader2 size={15} className="animate-spin" />} {edit.id ? 'Save template' : 'Make template'}
          </button>
          <button type="button" onClick={() => setEdit(null)} className={btnClass('o', 'md')}>
            Cancel
          </button>
        </div>
      </div>
    )
  }

  // ------------------------------------------------------------ the list
  const svcName = (c: string) => services.find((s) => s.code === c)?.name ?? c
  return (
    <div className="flex flex-col gap-3">
      {canEdit && (
        <button type="button" onClick={() => (setOpenRole('PATIENT'), setEdit(toEditing({ id: null, name: '', roles: {} })))} className="flex items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-primary/40 bg-primary-50/50 py-3.5 text-[14px] font-bold text-primary-700 transition hover:bg-primary-50">
          <Plus size={17} /> New template
        </button>
      )}
      {!list.length && (
        <div className="rounded-2xl bg-slate-50 px-5 py-8 text-center">
          <Sparkles size={26} className="mx-auto text-primary" />
          <div className="mt-2 text-[15px] font-bold">No templates yet</div>
          <div className="mx-auto mt-1 max-w-[380px] text-[13px] leading-[19px] text-slate-500">A template keeps who gets reminders, when and with which message — so every visit of a service is set up in one click.</div>
        </div>
      )}
      {list.map((t) => {
        const onRoles = ROLE_KINDS.filter((k) => (t.roles[k] ?? builtInSetup(k)).on)
        return (
          <div key={t.id} className="rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-slate-200/60">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[15px] font-bold text-slate-900">{t.name}</span>
                  {t.isDefault && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#B45309]">
                      <Star size={11} className="fill-current" /> Default
                    </span>
                  )}
                  {t.autoStart && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#15803D]">
                      <Zap size={11} className="fill-current" /> Auto-start
                    </span>
                  )}
                </div>
                {t.note && <div className="mt-0.5 text-[12.5px] text-slate-500">{t.note}</div>}
              </div>
              <div className="flex flex-none items-center gap-1">
                {onApply && (
                  <button type="button" onClick={() => onApply(t)} className={btnClass('p', 'sm')}>
                    Apply to this visit
                  </button>
                )}
                {canEdit && (
                  <>
                    <button type="button" onClick={() => (setOpenRole('PATIENT'), setEdit(toEditing(t)))} className={btnClass('o', 'sm')} title="Edit">
                      <Pencil size={14} /> Edit
                    </button>
                    <button type="button" onClick={() => (setOpenRole('PATIENT'), setEdit(toEditing({ ...t, id: null, name: `${t.name} (copy)`, isDefault: false, autoStart: false })))} className={btnClass('ghost', 'sm', 'px-2')} title="Make a copy" aria-label="Make a copy">
                      <Copy size={14} />
                    </button>
                    <button type="button" onClick={() => remove(t)} disabled={busy === t.id} className={btnClass('ghost', 'sm', 'px-2 text-[#B91C1C]')} title="Delete" aria-label="Delete">
                      {busy === t.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {onRoles.map((k) => {
                const s = t.roles[k] ?? builtInSetup(k)
                return (
                  <span key={k} className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold', KIND_TONE[k].soft)} title={`${s.times.map(timeShort).join(' · ')} · ${s.wa ? (s.direct ? 'WhatsApp directly' : 'WhatsApp via Outbox') : 'App only'}`}>
                    {KIND_LABEL[k]} · {s.times.length}
                    {s.direct && s.wa && <Zap size={11} className="fill-current" />}
                  </span>
                )
              })}
              {!onRoles.length && <span className="text-[12.5px] text-slate-400">Nobody is switched on</span>}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
              <span>{t.services.length ? `For: ${t.services.map(svcName).join(', ')}` : 'For any service'}</span>
              {t.updatedBy && <span className="ml-auto">Edited by {t.updatedBy}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
