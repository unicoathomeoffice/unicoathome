import { z } from 'zod'
import { route, body } from '@/lib/api'
import { bulkSet } from '@/lib/services/reminders'

const Input = z.object({ ids: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(100), on: z.boolean(), templateId: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional() })

/** POST /api/v1/automation/bulk {ids, on, templateId?} — switch reminders on (with a template) or off for several
 *  visits at once (the Automation page). Audited per visit. */
export const POST = route(
  async ({ req, user }) => {
    const input = await body(req, Input)
    return bulkSet(user, input.ids, { on: input.on, templateId: input.templateId })
  },
  { perm: 'requests.manage' },
)
