import { route } from '@/lib/api'
import { aiSuggestions } from '@/lib/ai/service'

/** GET /api/v1/ai/suggest?context=&requestId= — "Common here" wordings for a box (learned; no AI call). */
export const GET = route(async ({ req, user }) => {
  const u = new URL(req.url)
  const rid = u.searchParams.get('requestId') ?? undefined
  return aiSuggestions(user, (u.searchParams.get('context') ?? 'general').slice(0, 30), rid && /^[a-f0-9]{24}$/i.test(rid) ? rid : undefined)
}, { perm: 'ai.use' })
