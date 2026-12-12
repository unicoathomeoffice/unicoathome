import { z } from 'zod'
import { route, body, clientMeta } from '@/lib/api'
import { AiMemory, AiWord } from '@/lib/models'
import { audit } from '@/lib/audit'

/** GET /api/v1/ai/learned — learned words and remembered answers (masked) for Settings → AI. */
export const GET = route(async () => {
  const [words, memory, memoryCount] = await Promise.all([
    AiWord.find({}).sort({ n: -1, lastAt: -1 }).limit(300).lean<any[]>(),
    AiMemory.find({ retired: false }).sort({ uses: -1, accepted: -1 }).limit(100).select('context action inMasked outMasked accepted rejected uses lastAt').lean<any[]>(),
    AiMemory.countDocuments({ retired: false }),
  ])
  return { words: words.map((w) => ({ id: String(w._id), wrong: w.wrong, right: w.right, n: w.n })), memory: memory.map((m) => ({ ...m, id: String(m._id), _id: undefined })), memoryCount }
}, { perm: 'settings.manage' })

const Patch = z.discriminatedUnion('op', [
  z.object({ op: z.literal('word'), id: z.string().regex(/^[a-f0-9]{24}$/i), right: z.string().trim().min(1).max(60) }),
  z.object({ op: z.literal('deleteWord'), id: z.string().regex(/^[a-f0-9]{24}$/i) }),
  z.object({ op: z.literal('deleteMemory'), id: z.string().regex(/^[a-f0-9]{24}$/i) }),
  z.object({ op: z.literal('clearAll') }),
])

/** POST /api/v1/ai/learned { op } — correct / delete a learned word or answer, or clear everything learned. */
export const POST = route(async ({ req, user }) => {
  const input = await body(req, Patch)
  if (input.op === 'word') await AiWord.updateOne({ _id: input.id }, { $set: { right: input.right.toLowerCase() } })
  if (input.op === 'deleteWord') await AiWord.deleteOne({ _id: input.id })
  if (input.op === 'deleteMemory') await AiMemory.deleteOne({ _id: input.id })
  if (input.op === 'clearAll') await Promise.all([AiWord.deleteMany({}), AiMemory.deleteMany({})])
  await audit(user, 'settings.ai_learned', 'setting', 'ai', { after: input }, clientMeta(req, user))
  return { ok: true }
}, { perm: 'settings.manage' })
