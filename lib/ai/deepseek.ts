import 'server-only'

// DeepSeek chat completions (OpenAI-compatible). Only lib/ai/service.ts calls this — and only when a person pressed an
// AI button (POST /api/v1/ai/write, or the Settings → AI "Test" button). Key: env DEEPSEEK_API_KEY.

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }
export type ChatResult = { text: string; usage: { prompt: number; completion: number; cacheHit: number } }

export const aiKeySet = () => !!process.env.DEEPSEEK_API_KEY

export async function chat(messages: ChatMessage[], opts: { model?: string; maxTokens: number; temperature?: number; timeoutMs?: number }): Promise<ChatResult> {
  const key = process.env.DEEPSEEK_API_KEY
  if (!key) throw new Error('AI is not set up — add DEEPSEEK_API_KEY')
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 25_000)
  try {
    const res = await fetch(`${process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: opts.model || 'deepseek-chat', messages, max_tokens: opts.maxTokens, temperature: opts.temperature ?? 0.3, stream: false }),
      signal: ctrl.signal,
    })
    const j: any = await res.json().catch(() => ({}))
    if (!res.ok) {
      const msg = j?.error?.message || `DeepSeek answered ${res.status}`
      throw new Error(res.status === 401 ? 'The DeepSeek key was refused — check DEEPSEEK_API_KEY' : res.status === 402 ? 'The DeepSeek account has no balance — top it up' : res.status === 429 ? 'DeepSeek is busy — try again in a moment' : msg)
    }
    const text = String(j?.choices?.[0]?.message?.content ?? '').trim()
    const u = j?.usage ?? {}
    return { text, usage: { prompt: Number(u.prompt_tokens) || 0, completion: Number(u.completion_tokens) || 0, cacheHit: Number(u.prompt_cache_hit_tokens) || 0 } }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('The AI took too long — try again')
    throw e
  } finally {
    clearTimeout(t)
  }
}
