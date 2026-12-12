import 'server-only'
import { z } from 'zod'
import { ServiceType } from '../models'
import { getSettings } from '../settings'
import { can } from '../constants'
import { audit } from '../audit'
import { bad, forbidden } from '../api'
import { checklistEntries, checklistProgress, cleanAnswer, COMMON_ID, formsFor, isAnswered, mergeForms, type CkAnswers, type CkEntry, type CkForm } from '../checklist-forms'
import type { SessionUser } from '../auth'

type Meta = Parameters<typeof audit>[5]

// The visit checklist filled on screen: the same forms as the printed checklist (Settings → Visit checklists),
// answered by the team in the phone app (works offline) or by a coordinator on the web. Editable until the visit is
// closed; after that only an admin (requests.manage) can correct it. Every save is audited.

/** The forms for a visit's services (by code, else category, else the general form) and the shared sections. */
export async function visitForms(r: any): Promise<{ forms: CkForm[]; common: CkForm | null; entries: CkEntry[] }> {
  const codes = (r.services ?? []).map((s: any) => s.code).filter(Boolean)
  const [settings, types] = await Promise.all([getSettings(), codes.length ? ServiceType.find({ code: { $in: codes } }).select('code category').lean<any[]>() : []])
  const all = mergeForms(settings.checklistForms)
  const forms = formsFor(all, (r.services ?? []).map((s: any) => ({ code: s.code, category: types.find((t) => t.code === s.code)?.category ?? (s.code === 'OTHER' ? 'Other' : null) })))
  const common = all.find((f) => f.id === COMMON_ID) ?? null
  return { forms, common, entries: checklistEntries(forms, common) }
}

const onTeam = (r: any, userId: string) => [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].map(String).includes(userId)

/** may this person fill / correct the checklist now? (and why not) */
export function canFill(r: any, user: SessionUser): { ok: boolean; admin: boolean; reason?: string } {
  const admin = can(user, 'requests.manage')
  if (r.status === 'CANCELLED') return { ok: false, admin, reason: 'This visit was cancelled' }
  if (!admin && !onTeam(r, user.id)) return { ok: false, admin, reason: 'Only the care team or a coordinator can fill it' }
  if (r.status === 'CLOSED' && !admin) return { ok: false, admin, reason: 'The visit is closed — an admin can still correct it' }
  return { ok: true, admin }
}

/** Answers with defaults filled in for items never answered. */
function withDefaults(entries: CkEntry[], answers: CkAnswers): CkAnswers {
  const out: CkAnswers = { ...answers }
  for (const e of entries) if (!(e.key in out) && e.item.default) out[e.key] = e.item.default
  return out
}

export async function getChecklist(r: any, user: SessionUser) {
  const { forms, common, entries } = await visitForms(r)
  const ca = r.checklistAnswers ?? {}
  const answers = withDefaults(entries, (ca.answers ?? {}) as CkAnswers)
  // answers to items an admin has since removed from the form: shown under "Removed items"
  const known = new Set(entries.map((e) => e.key))
  const removed = Object.entries((ca.answers ?? {}) as CkAnswers)
    .filter(([k, v]) => !known.has(k) && v != null)
    .map(([k, v]) => ({ key: k, label: (ca.labels?.[k]?.label as string) ?? k, kind: ca.labels?.[k]?.kind ?? 'text', value: v }))
  return {
    forms,
    common: common && forms.some((f) => f.common) ? common : null,
    answers,
    removed,
    progress: checklistProgress(entries, answers),
    savedAt: ca.savedAt ?? null,
    savedBy: ca.savedByName ?? null,
    filledBy: (ca.filledBy ?? []).map((f: any) => ({ name: f.name, at: f.at })),
    version: ca.version ?? 0,
    access: canFill(r, user),
  }
}

export const ChecklistPatchInput = z.object({
  /** item key → value (null clears) */
  answers: z.record(z.string().max(200), z.unknown()).refine((o) => Object.keys(o).length <= 200, 'Too many answers at once'),
  deviceAt: z.string().optional(),
})

/** Merge the changed answers (other items untouched, so two people never overwrite each other). */
export async function saveChecklist(r: any, input: z.infer<typeof ChecklistPatchInput>, user: SessionUser, meta: Meta) {
  const access = canFill(r, user)
  if (!access.ok) throw forbidden(access.reason)
  const { entries } = await visitForms(r)
  const byKey = new Map(entries.map((e) => [e.key, e]))
  const ca = r.checklistAnswers ?? {}
  const answers: CkAnswers = { ...((ca.answers ?? {}) as CkAnswers) }
  const labels: Record<string, unknown> = { ...(ca.labels ?? {}) }
  const changed: { key: string; label: string; before: unknown; after: unknown }[] = []
  const at = input.deviceAt && !isNaN(Date.parse(input.deviceAt)) && Date.parse(input.deviceAt) <= Date.now() + 5 * 60_000 ? new Date(input.deviceAt) : new Date()
  for (const [key, raw] of Object.entries(input.answers)) {
    const e = byKey.get(key)
    if (!e) {
      // an item removed from the form: only clearing it is allowed
      if (raw == null && key in answers) {
        changed.push({ key, label: String((labels[key] as any)?.label ?? key), before: answers[key], after: null })
        delete answers[key]
      }
      continue
    }
    if (e.item.kind === 'info') continue
    if (e.section.who === 'admin' && !access.admin) throw forbidden(`"${e.section.title}" is filled by an admin`)
    if (e.section.who === 'staff' && !onTeam(r, user.id) && !access.admin) throw forbidden(`"${e.section.title}" is filled by the care team`)
    let v
    try {
      v = cleanAnswer(e.item, raw)
    } catch (err: any) {
      throw bad(err.message)
    }
    // a tick carries who and when
    if (e.item.kind === 'tick' && v && typeof v === 'object' && !Array.isArray(v)) v = (v as any).done ? { done: true, at: at.toISOString(), by: user.name } : { done: false }
    const before = answers[key] ?? null
    if (JSON.stringify(before) === JSON.stringify(v)) continue
    if (v == null || (e.item.kind === 'tick' && !isAnswered('tick', v))) delete answers[key]
    else answers[key] = v
    labels[key] = { label: e.item.label, kind: e.item.kind, form: e.form.name, section: e.section.title }
    changed.push({ key, label: e.item.label, before, after: v })
  }
  if (!changed.length) return { ok: true, changed: 0, version: ca.version ?? 0 }
  const filledBy: any[] = (ca.filledBy ?? []).map((f: any) => (typeof f.toObject === 'function' ? f.toObject() : f))
  const mine = filledBy.find((f) => String(f.userId) === user.id)
  if (mine) mine.at = new Date()
  else filledBy.push({ userId: user.id, name: user.name, at: new Date() })
  const version = (ca.version ?? 0) + 1
  r.set('checklistAnswers', { answers, labels, savedBy: user.id, savedByName: user.name, savedAt: new Date(), filledBy, version })
  r.markModified('checklistAnswers')
  await r.save()
  const short = (x: unknown) => (x == null ? null : typeof x === 'string' ? x.slice(0, 80) : Array.isArray(x) ? `${x.length} rows` : (x as any).done ? 'ticked' : 'unticked')
  await audit(
    user,
    'checklist.answer',
    'request',
    r._id,
    { after: { changed: changed.length, items: changed.slice(0, 20).map((c) => ({ item: c.label.slice(0, 60), before: short(c.before), after: short(c.after) })), closed: r.status === 'CLOSED' }, label: r.requestNo },
    meta,
  )
  return { ok: true, changed: changed.length, version }
}

/** Required items not answered yet (check-out waits for them). Empty when the form has none marked required. */
export async function requiredMissing(r: any): Promise<string[]> {
  const { entries } = await visitForms(r)
  if (!entries.some((e) => e.item.required)) return []
  return checklistProgress(entries, withDefaults(entries, (r.checklistAnswers?.answers ?? {}) as CkAnswers)).requiredMissing
}
