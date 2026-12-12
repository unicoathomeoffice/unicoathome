import { z } from 'zod'
import { route, body, clientMeta, ApiError, forbidden } from '@/lib/api'
import { can } from '@/lib/constants'
import { aiWrite } from '@/lib/ai/service'
import { webSearch, WebSearchError } from '@/lib/websearch'

const Input = z.object({
  /** the address as written (only the place — no patient name or phone is sent) */
  text: z.string().trim().min(3).max(400),
  /** the AI's corrected search line (e.g. "Chhota Manika, Burhanuddin, Bhola") */
  query: z.string().trim().max(200).optional(),
})

/**
 * POST /api/v1/address/web-find — find a hard address the way DeepSeek's website does: search the web (Brave), then
 * the AI reads the results and names the village, union, upazila, district and landmarks, with map searches to try.
 * Only on a person's press; one web search + one AI call (budgets apply).
 */
export const POST = route(async ({ req, user }) => {
  if (!can(user, 'ai.use')) throw forbidden('AI help is not on for your role')
  const { text, query } = await body(req, Input)
  let results
  try {
    results = await webSearch(`${query || text} Bangladesh`, { count: 8 })
  } catch (e) {
    if (e instanceof WebSearchError) throw new ApiError(e.code === 'NOT_SET' ? 412 : e.code === 'LIMIT' ? 429 : 502, `WEB_${e.code}`, e.message)
    throw e
  }
  if (!results.length) return { found: false, note: 'The web search found nothing for this address', sources: [] }
  const digest = results.map((r, i) => `[${i + 1}] ${r.title}\n${r.snippet}`).join('\n\n').slice(0, 3300)
  const ai = await aiWrite(user, { action: 'address_web', text: `Address: ${text}${query ? `\nCorrected: ${query}` : ''}\n\nWeb search results:\n${digest}`, context: 'general', fresh: true } as any, clientMeta(req, user))
  let parsed: any = null
  try {
    parsed = JSON.parse(String(ai.text).match(/\{[\s\S]*\}/)?.[0] ?? 'null')
  } catch {
    parsed = null
  }
  const str = (x: unknown) => String(x ?? '').trim().slice(0, 120)
  const arr = (x: unknown) => (Array.isArray(x) ? x.map(str).filter(Boolean).slice(0, 4) : [])
  return {
    found: !!parsed && !!(str(parsed.upazila) || str(parsed.place) || arr(parsed.landmarks).length),
    place: str(parsed?.place),
    union: str(parsed?.union),
    upazila: str(parsed?.upazila),
    district: str(parsed?.district),
    landmarks: arr(parsed?.landmarks),
    queries: arr(parsed?.queries),
    note: str(parsed?.note) || (parsed ? '' : 'The AI could not read the results'),
    sources: results.slice(0, 4).map((r) => ({ title: r.title.slice(0, 90), url: r.url })),
    costUsd: (ai as any).costUsd ?? 0,
  }
})
