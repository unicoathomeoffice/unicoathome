import { route } from '@/lib/api'
import { aiTest } from '@/lib/ai/service'

/** POST /api/v1/ai/test — Settings → AI "Test": one tiny DeepSeek call. */
export const POST = route(async ({ user }) => aiTest(user), { perm: 'settings.manage' })
