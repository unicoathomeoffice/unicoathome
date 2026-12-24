import { z } from 'zod'
import { route, body } from '@/lib/api'
import { MAX_TIMES } from '@/lib/reminders'
import { savePlan } from '@/lib/services/reminders'

const Input = z.object({
  on: z.boolean(),
  templateId: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(),
  people: z
    .array(
      z.object({
        key: z.string().min(1).max(60),
        on: z.boolean(),
        direct: z.boolean(),
        app: z.boolean(),
        wa: z.boolean(),
        text: z.string().max(1500).optional(),
        times: z.array(z.number().int()).max(MAX_TIMES * 2),
      }),
    )
    .max(60),
  extra: z.array(z.object({ name: z.string().trim().max(80), phone: z.string().trim().min(6).max(24), role: z.string().trim().max(60).optional() })).max(10),
})

/**
 * PUT /api/v1/requests/:id/automation — the visit's reminder plan: on / off, the template it follows, and per person
 * on, times (minutes before; -1 = the evening before 8 PM), App / WhatsApp, "send directly" (needs messages.approve,
 * otherwise the WhatsApp waits in the Outbox) and their own text; plus people added by hand. Audited.
 */
export const PUT = route<{ id: string }>(async ({ req, user, params }) => savePlan(user, params.id, await body(req, Input)), { perm: 'requests.manage' })
