import { route, body } from '@/lib/api'
import { aiFeedback, AiFeedbackInput } from '@/lib/ai/service'

/** POST /api/v1/ai/feedback { callId, outcome, input?, output? } — what was done with an answer (learning signal). */
export const POST = route(async ({ req, user }) => aiFeedback(user, await body(req, AiFeedbackInput)), { perm: 'ai.use' })
