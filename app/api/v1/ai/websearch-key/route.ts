import { z } from 'zod'
import { route, body, bad, clientMeta } from '@/lib/api'
import { audit } from '@/lib/audit'
import { saveWebKey, webKeyInfo, webSearchesThisMonth } from '@/lib/websearch'

/** GET /api/v1/ai/websearch-key — whether the Brave Search key is set (last 4 only) and this month's searches. */
export const GET = route(async () => ({ ...(await webKeyInfo()), month: await webSearchesThisMonth() }), { perm: 'settings.manage' })

const Input = z.object({ key: z.string().trim().max(200).nullable() })

/** PUT /api/v1/ai/websearch-key { key } — save or replace (encrypted, never readable again); null removes it. */
export const PUT = route(
  async ({ req, user }) => {
    const { key } = await body(req, Input)
    if (key != null && !/^[A-Za-z0-9_-]{20,}$/.test(key)) throw bad('That does not look like a Brave Search API key')
    const before = await webKeyInfo()
    await saveWebKey(key, user.id)
    await audit(user, key ? 'settings.websearch_key_set' : 'settings.websearch_key_removed', 'setting', 'websearch', { before: { last4: before.last4 }, after: { last4: key ? key.slice(-4) : null } }, clientMeta(req, user))
    return { ...(await webKeyInfo()), month: await webSearchesThisMonth() }
  },
  { perm: 'settings.manage' },
)
