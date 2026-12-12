import { z } from 'zod'
import { route, body, bad, clientMeta } from '@/lib/api'
import { audit } from '@/lib/audit'
import { aiKeyInfo, saveAiKey } from '@/lib/ai/deepseek'

/** GET /api/v1/ai/key — whether a DeepSeek key is set, where from, its last 4 characters. Never the key itself. */
export const GET = route(async () => aiKeyInfo(), { perm: 'settings.manage' })

const Input = z.object({ key: z.string().trim().max(200).nullable() })

/** PUT /api/v1/ai/key { key } — save or replace the key (stored encrypted, can never be read back); null removes it. */
export const PUT = route(
  async ({ req, user }) => {
    const { key } = await body(req, Input)
    if (key != null && !/^sk-[A-Za-z0-9_-]{16,}$/.test(key)) throw bad('That does not look like a DeepSeek API key (it starts with "sk-")')
    const before = await aiKeyInfo()
    await saveAiKey(key, user.id)
    await audit(user, key ? 'settings.ai_key_set' : 'settings.ai_key_removed', 'setting', 'ai', { before: { last4: before.last4 }, after: { last4: key ? key.slice(-4) : null } }, clientMeta(req, user))
    return aiKeyInfo()
  },
  { perm: 'settings.manage' },
)
