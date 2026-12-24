import { z } from 'zod'
import { route, body, bad } from '@/lib/api'
import { isOid } from '@/lib/models'
import { FOLLOW_UP, setFollowUp, setPublic } from '@/lib/services/reviews'

const Input = z.object({
  followUp: z.object({ status: z.enum(FOLLOW_UP), note: z.string().trim().max(1000).optional() }).optional(),
  public: z.boolean().optional(),
})

/**
 * PATCH /api/v1/reviews/:id — the Reviews page: {followUp: {status, note?}} (New / Contacted / Resolved) or
 * {public: boolean} (show a 4–5 ★ review with a comment on the booking page, first name only). Audited.
 */
export const PATCH = route<{ id: string }>(
  async ({ req, user, params }) => {
    if (!isOid(params.id)) throw bad('Unknown visit')
    const input = await body(req, Input)
    if (input.followUp) await setFollowUp(user, params.id, input.followUp)
    if (input.public !== undefined) await setPublic(user, params.id, input.public)
    return { ok: true }
  },
  { perm: 'reviews.manage' },
)
