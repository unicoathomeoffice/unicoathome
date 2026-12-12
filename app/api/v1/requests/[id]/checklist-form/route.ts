import { route, body, clientMeta } from '@/lib/api'
import { loadRequest } from '@/lib/services/requests'
import { ChecklistPatchInput, getChecklist, saveChecklist } from '@/lib/services/checklist-answers'

/** GET /api/v1/requests/:id/checklist-form — the visit's checklist forms, the answers so far, progress and who may edit. */
export const GET = route<{ id: string }>(async ({ user, params }) => getChecklist(await loadRequest(params.id, user), user))

/** PATCH /api/v1/requests/:id/checklist-form { answers: { "form.section.item": value }, deviceAt? } — save changed answers. */
export const PATCH = route<{ id: string }>(async ({ req, user, params }) => {
  const r = await loadRequest(params.id, user)
  return saveChecklist(r, await body(req, ChecklistPatchInput), user, clientMeta(req, user))
})
