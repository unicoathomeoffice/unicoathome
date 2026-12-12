import { route } from '@/lib/api'
import { loadRequest } from '@/lib/services/requests'
import { reportPhrases } from '@/lib/services/report'

/** GET /api/v1/requests/:id/report/phrases — "Common here" lines per writing block, learned from finished reports of
 *  the same service (free, no AI). */
export const GET = route<{ id: string }>(async ({ user, params }) => ({ phrases: await reportPhrases(await loadRequest(params.id, user)) }))
