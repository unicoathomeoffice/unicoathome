import { route, body } from '@/lib/api'
import { listTemplates, saveTemplate } from '@/lib/services/reminders'
import { TemplateInput } from './_schema'

/** GET /api/v1/automation-templates — reminder templates (per role: on, times, App / WhatsApp, direct, text). */
export const GET = route(async () => ({ templates: await listTemplates() }), { perm: 'requests.manage' })

/** POST /api/v1/automation-templates — make one (perm templates.manage; "send directly" needs messages.approve). */
export const POST = route(async ({ req, user }) => ({ template: await saveTemplate(user, null, await body(req, TemplateInput)) }), { perm: 'templates.manage' })
