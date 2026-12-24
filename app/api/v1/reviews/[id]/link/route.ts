import { route, bad, notFound } from '@/lib/api'
import { HomecareRequest, isOid } from '@/lib/models'
import { feedbackLinkFor } from '@/lib/services/feedback'

/** GET /api/v1/reviews/:id/link — this visit's own feedback link (made on demand, so a long list makes no tokens). */
export const GET = route<{ id: string }>(
  async ({ params }) => {
    if (!isOid(params.id)) throw bad('Unknown visit')
    const r = await HomecareRequest.findOne({ _id: params.id, deletedAt: null, status: { $in: ['COMPLETED', 'CLOSED'] } }).select('_id').lean<any>()
    if (!r) throw notFound('Completed visit')
    return { link: await feedbackLinkFor(r._id) }
  },
  { perm: 'reviews.manage' },
)
