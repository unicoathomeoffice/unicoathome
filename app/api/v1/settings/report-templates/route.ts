import { z } from 'zod'
import { route, body, clientMeta } from '@/lib/api'
import { audit } from '@/lib/audit'
import { getSettings, saveSetting } from '@/lib/settings'
import { TemplateInput } from '@/lib/report-blocks'

/** GET /api/v1/settings/report-templates — visit report layouts per service. */
export const GET = route(async () => ({ items: (await getSettings()).reportTemplates ?? [] }), { perm: 'requests.manage' })

/** PUT /api/v1/settings/report-templates { items } — replace the list. */
export const PUT = route(
  async ({ req, user }) => {
    const { items } = await body(req, z.object({ items: z.array(TemplateInput).max(30) }))
    const before = (await getSettings()).reportTemplates ?? []
    await saveSetting('reportTemplates', items, user.id)
    await audit(user, 'settings.report_templates', 'setting', 'reportTemplates', { before: { count: before.length }, after: { count: items.length, names: items.map((t) => t.name) } }, clientMeta(req, user))
    return { items }
  },
  { perm: 'requests.manage' },
)
