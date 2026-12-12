import 'server-only'
import { IntegrationSecret } from '../models'
import { decryptIntegration, encryptIntegration } from '../integration-secrets'

// DeepSeek chat completions (OpenAI-compatible). Only lib/ai/service.ts calls this — and only when a person pressed an
// AI button (POST /api/v1/ai/write, or the Settings → AI "Test" button). Key: env DEEPSEEK_API_KEY.

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }
export type ChatResult = { text: string; finish?: string; usage: { prompt: number; completion: number; cacheHit: number } }

// The key: env DEEPSEEK_API_KEY (Vercel), or the one an admin saved in Settings → AI — kept encrypted in
// integration_secrets and never sent back to anyone (only its last 4 characters are shown).
const SECRET_ID = 'deepseek'
const AAD = 'deepseek:v1'
let cached: { at: number; key: string | null } | null = null

async function savedKey(): Promise<string | null> {
  if (cached && Date.now() - cached.at < 60_000) return cached.key
  const row = await IntegrationSecret.findById(SECRET_ID).select('+encrypted').lean<any>()
  const key = row?.encrypted ? decryptIntegration<{ key: string }>(row.encrypted, AAD).key : null
  cached = { at: Date.now(), key }
  return key
}

async function aiKey(): Promise<string | null> {
  return process.env.DEEPSEEK_API_KEY || (await savedKey().catch(() => null))
}

export async function aiKeySet() {
  return !!(await aiKey())
}

/** where the key comes from, its last 4 characters and when it was saved — never the key itself */
export async function aiKeyInfo(): Promise<{ source: 'env' | 'saved' | null; last4: string | null; savedAt: string | null; error?: string }> {
  if (process.env.DEEPSEEK_API_KEY) return { source: 'env', last4: process.env.DEEPSEEK_API_KEY.slice(-4), savedAt: null }
  const row = await IntegrationSecret.findById(SECRET_ID).select('+encrypted updatedAt').lean<any>()
  if (!row) return { source: null, last4: null, savedAt: null }
  try {
    const k = decryptIntegration<{ key: string }>(row.encrypted, AAD).key
    return { source: 'saved', last4: k.slice(-4), savedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null }
  } catch (e: any) {
    return { source: null, last4: null, savedAt: null, error: e?.message }
  }
}

/** save (or replace) the key — encrypted; null removes it */
export async function saveAiKey(key: string | null, userId: string) {
  if (key == null) await IntegrationSecret.deleteOne({ _id: SECRET_ID })
  else await IntegrationSecret.updateOne({ _id: SECRET_ID }, { encrypted: encryptIntegration({ key }, AAD), updatedBy: userId }, { upsert: true })
  cached = null
}

export async function chat(messages: ChatMessage[], opts: { model?: string; maxTokens: number; temperature?: number; timeoutMs?: number }): Promise<ChatResult> {
  const key = await aiKey()
  if (!key) throw new Error('AI is not set up — add the DeepSeek API key in Settings → AI writing help')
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
    // finish 'length' = the answer hit max_tokens and is cut short
    const finish = String(j?.choices?.[0]?.finish_reason ?? '')
    return { text, finish, usage: { prompt: Number(u.prompt_tokens) || 0, completion: Number(u.completion_tokens) || 0, cacheHit: Number(u.prompt_cache_hit_tokens) || 0 } }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('The AI took too long — try again')
    throw e
  } finally {
    clearTimeout(t)
  }
}
