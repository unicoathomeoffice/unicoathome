import { route } from '@/lib/api'
import { liveUsage } from '@/lib/ai/usage'

/** GET /api/v1/ai/usage — today / this month / mine (tokens, cost, presses) for the top-bar chip. Reads our ledger only. */
export const GET = route(async ({ user }) => liveUsage(user.id), { perm: 'ai.use' })
