import { z } from 'zod'
import { route, body, clientMeta } from '@/lib/api'
import { finaliseReport } from '@/lib/services/report'

/** POST /api/v1/requests/:id/report/final { final: true | false } — finalise (lock) or reopen the report. */
export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  const { final } = await body(req, z.object({ final: z.boolean() }))
  return finaliseReport(params.id, final, user, clientMeta(req, user))
})
