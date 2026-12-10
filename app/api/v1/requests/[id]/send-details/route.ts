import { route, body, bad, clientMeta } from '@/lib/api'
import { loadRequest } from '@/lib/services/requests'
import { detailsFor, sendDetails, SendDetailsInput } from '@/lib/services/send-details'

/** GET /api/v1/requests/:id/send-details?userId= — the team member, the text of each detail block and the request's files. */
export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const userId = new URL(req.url).searchParams.get('userId') ?? ''
  if (!/^[a-f0-9]{24}$/i.test(userId)) throw bad('Pick a team member')
  return detailsFor(await loadRequest(params.id, user), userId, user)
})

/** POST { userId, text, attachmentIds } — the details (and files) to that team member's WhatsApp, via the Outbox. */
export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  const r = await loadRequest(params.id, user)
  return sendDetails(r, await body(req, SendDetailsInput), user, clientMeta(req, user))
})
