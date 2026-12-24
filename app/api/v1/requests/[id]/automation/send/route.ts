import { z } from 'zod'
import { route, body } from '@/lib/api'
import { sendNow } from '@/lib/services/reminders'

const Input = z.object({ key: z.string().min(1).max(60), text: z.string().trim().max(1500).optional() })

/** POST /api/v1/requests/:id/automation/send {key, text?} — one message now to one person on the visit (their
 *  reminder text or `text`); waits in the Outbox unless that person is on "send directly". Audited. */
export const POST = route<{ id: string }>(
  async ({ req, user, params }) => {
    const input = await body(req, Input)
    return sendNow(user, params.id, input.key, input.text)
  },
  { perm: 'requests.manage' },
)
