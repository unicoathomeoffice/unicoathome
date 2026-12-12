import { route, body, clientMeta } from '@/lib/api'
import { aiWrite, AiWriteInput } from '@/lib/ai/service'

export const maxDuration = 30

/** POST /api/v1/ai/write { action, text, instruction?, context, requestId?, patientId?, chat?, fresh? } — one AI press. */
export const POST = route(async ({ req, user }) => aiWrite(user, await body(req, AiWriteInput), clientMeta(req, user)), { perm: 'ai.use' })
