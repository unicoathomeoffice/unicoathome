import { route, body } from '@/lib/api'
import { deleteTemplate, saveTemplate } from '@/lib/services/reminders'
import { TemplateInput } from '../_schema'

/** PATCH /api/v1/automation-templates/:id — change a reminder template (audited). */
export const PATCH = route<{ id: string }>(async ({ req, user, params }) => ({ template: await saveTemplate(user, params.id, await body(req, TemplateInput)) }), { perm: 'templates.manage' })

/** DELETE /api/v1/automation-templates/:id — remove it (visits already using it keep their own choices). */
export const DELETE = route<{ id: string }>(async ({ user, params }) => deleteTemplate(user, params.id), { perm: 'templates.manage' })
