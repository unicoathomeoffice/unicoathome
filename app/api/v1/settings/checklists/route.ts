import { z } from 'zod'
import { route, body, clientMeta, bad } from '@/lib/api'
import { audit } from '@/lib/audit'
import { getSettings, saveSetting } from '@/lib/settings'
import { BUILTIN_FORMS, CkFormInput, mergeForms, type CkForm } from '@/lib/checklist-forms'

/** GET /api/v1/settings/checklists — the printable visit checklists (built-ins with any edits, plus added forms). */
export const GET = route(async () => ({ items: mergeForms((await getSettings()).checklistForms) }), { perm: 'requests.manage' })

/** PUT /api/v1/settings/checklists { items } — save the whole list. A built-in left as it was is not stored, so later
 *  improvements to it still arrive; a built-in can be switched off but never removed. */
export const PUT = route(
  async ({ req, user }) => {
    const { items } = await body(req, z.object({ items: z.array(CkFormInput).max(60) }))
    const ids = new Set<string>()
    for (const f of items) {
      if (ids.has(f.id)) throw bad(`Two checklists share the id "${f.id}"`)
      ids.add(f.id)
    }
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
    const keep = (items as CkForm[]).filter((f) => {
      const b = BUILTIN_FORMS.find((x) => x.id === f.id)
      return !b || !same(norm(b), norm(f))
    })
    const before = mergeForms((await getSettings()).checklistForms)
    await saveSetting('checklistForms', keep, user.id)
    const after = mergeForms(keep)
    await audit(user, 'settings.checklists', 'setting', 'checklistForms', { before: { count: before.length, names: before.map((f) => f.name) }, after: { count: after.length, names: after.map((f) => f.name), edited: keep.map((f) => f.name) } }, clientMeta(req, user))
    return { items: after }
  },
  { perm: 'requests.manage' },
)

/** Same shape for comparing (optional fields left out when empty). */
function norm(f: CkForm) {
  return {
    ...f,
    rx: f.rx || undefined,
    sections: f.sections.map((s) => ({ id: s.id, title: s.title, who: s.who && s.who !== 'both' ? s.who : undefined, items: s.items.map((i) => ({ id: i.id, label: i.label, kind: i.kind, unit: i.unit || undefined, hint: i.hint || undefined, critical: i.critical || undefined, options: i.options?.length ? i.options : undefined, cols: i.cols?.length ? i.cols : undefined, rows: i.kind === 'table' ? (i.rows ?? 3) : undefined, required: i.required || undefined, showWhen: i.showWhen?.item ? i.showWhen : undefined, default: i.default || undefined })) })),
  }
}
