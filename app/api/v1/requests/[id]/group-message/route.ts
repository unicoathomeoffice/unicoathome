import { route } from '@/lib/api'
import { loadRequest } from '@/lib/services/requests'
import { buildGroupMessage } from '@/lib/services/updates'

/** GET /api/v1/requests/:id/group-message — the ready text for the team's WhatsApp group (copy only, nothing sent). */
export const GET = route<{ id: string }>(async ({ user, params }) => {
  const r = await loadRequest(params.id, user)
  return buildGroupMessage(r._id) // { text, lines: optional ready lines to tick }
})
