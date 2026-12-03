import { route, body, clientMeta, qp } from '@/lib/api'
import { quickOptions, sendQuick, SendQuick } from '@/lib/services/quick-messages'

export const maxDuration = 60

/** GET /api/v1/quick-messages?requestId= — the message types this user may send, text filled for the visit, recipients. */
export const GET = route(async ({ req, user }) => quickOptions(user, qp(req).get('requestId')), { perm: 'messages.send' })

/** POST /api/v1/quick-messages { typeId, requestId?, text, to[], extra? } — one WhatsApp per person, each waits in the Outbox. */
export const POST = route(
  async ({ req, user }) => {
    const input = await body(req, SendQuick)
    return sendQuick(user, input, clientMeta(req, user))
  },
  { perm: 'messages.send' },
)
