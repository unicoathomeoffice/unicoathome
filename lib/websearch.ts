import 'server-only'
// Web search for the AI (Brave Search API — 2,000 free searches a month): the address finder looks up a place the
// way DeepSeek's website does (search the web, then read the results). Only on a person's press. Key: env
// BRAVE_SEARCH_API_KEY, or the one an admin saved in Settings → AI (encrypted, never shown back — last 4 only).
// A monthly counter keeps use inside the free allowance (Settings → AI: web searches a month, default 1,900).
import { IntegrationSecret, Setting } from './models'
import { decryptIntegration, encryptIntegration } from './integration-secrets'

const SECRET_ID = 'brave-search'
const AAD = 'brave-search:v1'
let cached: { at: number; key: string | null } | null = null

async function savedKey(): Promise<string | null> {
  if (cached && Date.now() - cached.at < 60_000) return cached.key
  const row = await IntegrationSecret.findById(SECRET_ID).select('+encrypted').lean<any>()
  const key = row?.encrypted ? decryptIntegration<{ key: string }>(row.encrypted, AAD).key : null
  cached = { at: Date.now(), key }
  return key
}
async function searchKey() {
  return process.env.BRAVE_SEARCH_API_KEY || (await savedKey().catch(() => null))
}

export async function webKeyInfo(): Promise<{ source: 'env' | 'saved' | null; last4: string | null; savedAt: string | null; error?: string }> {
  if (process.env.BRAVE_SEARCH_API_KEY) return { source: 'env', last4: process.env.BRAVE_SEARCH_API_KEY.slice(-4), savedAt: null }
  const row = await IntegrationSecret.findById(SECRET_ID).select('+encrypted updatedAt').lean<any>()
  if (!row) return { source: null, last4: null, savedAt: null }
  try {
    const k = decryptIntegration<{ key: string }>(row.encrypted, AAD).key
    return { source: 'saved', last4: k.slice(-4), savedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null }
  } catch (e: any) {
    return { source: null, last4: null, savedAt: null, error: e?.message }
  }
}

export async function saveWebKey(key: string | null, userId: string) {
  if (key == null) await IntegrationSecret.deleteOne({ _id: SECRET_ID })
  else await IntegrationSecret.updateOne({ _id: SECRET_ID }, { encrypted: encryptIntegration({ key }, AAD), updatedBy: userId }, { upsert: true })
  cached = null
}

// counted per month (Brave's free plan is monthly) and per day (so one busy day cannot use up the month), Dhaka time
const dhaka = () => new Date(Date.now() + 6 * 3600_000).toISOString()
const monthKey = () => `websearch:${dhaka().slice(0, 7)}`
const dayKey = () => `websearch:${dhaka().slice(0, 10)}`
/** searches used this month (the free allowance is counted here) */
export async function webSearchesThisMonth(): Promise<number> {
  const row = await Setting.findOne({ key: monthKey() }).lean<any>()
  return Number(row?.value?.n ?? 0)
}
export async function webSearchesToday(): Promise<number> {
  const row = await Setting.findOne({ key: dayKey() }).lean<any>()
  return Number(row?.value?.n ?? 0)
}
/** the limits set in Settings → AI (defaults: 1,900 a month, 80 a day) and what is used */
export async function webSearchUsage() {
  const { getSettings } = await import('./settings')
  const ai: any = (await getSettings()).ai
  return { month: await webSearchesThisMonth(), today: await webSearchesToday(), monthlyCap: Number(ai.webSearchMonthly ?? 1900), dailyCap: Number(ai.webSearchDaily ?? 80) }
}

export class WebSearchError extends Error {
  constructor(
    public code: 'NOT_SET' | 'LIMIT' | 'REFUSED' | 'DOWN',
    message: string,
  ) {
    super(message)
  }
}

export type WebResult = { title: string; url: string; snippet: string }

/** Brave web search, Bangladesh first. Throws WebSearchError (not set up / monthly limit / refused / down). */
export async function webSearch(q: string, opts: { count?: number; monthlyCap?: number } = {}): Promise<WebResult[]> {
  const key = await searchKey()
  if (!key) throw new WebSearchError('NOT_SET', 'Web search is not set up — add the Brave Search API key in Settings → AI writing help')
  const u = await webSearchUsage()
  const cap = opts.monthlyCap ?? u.monthlyCap
  if (cap <= 0 || u.month >= cap) throw new WebSearchError('LIMIT', `This month's web searches are used up (${u.month} of ${cap}, Settings → AI) — they start again next month`)
  if (u.dailyCap > 0 && u.today >= u.dailyCap) throw new WebSearchError('LIMIT', `Today's web searches are used up (${u.today} of ${u.dailyCap}, Settings → AI) — more tomorrow`)
  // plain query only: Brave refuses (422) a country it does not list — Bangladesh is not on its list; the query says "Bangladesh"
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q.slice(0, 300))}&count=${Math.min(opts.count ?? 8, 20)}`
  let res: Response
  try {
    res = await fetch(url, { headers: { accept: 'application/json', 'x-subscription-token': key }, signal: AbortSignal.timeout(9000) })
  } catch {
    throw new WebSearchError('DOWN', 'The web search did not answer — try again')
  }
  if (res.status === 401 || res.status === 403) throw new WebSearchError('REFUSED', 'Brave refused the key — check it in Settings → AI writing help')
  if (res.status === 429) throw new WebSearchError('LIMIT', 'Brave says the free searches are used up for now')
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    const msg = (() => {
      try {
        const j = JSON.parse(detail)
        return String(j?.error?.detail ?? j?.error?.code ?? '').slice(0, 160)
      } catch {
        return ''
      }
    })()
    throw new WebSearchError('DOWN', `The web search answered ${res.status}${msg ? ` — ${msg}` : ''}`)
  }
  // counted only when Brave answered (a refused search is not one of the free ones)
  await Promise.all([Setting.updateOne({ key: monthKey() }, { $inc: { 'value.n': 1 } }, { upsert: true }), Setting.updateOne({ key: dayKey() }, { $inc: { 'value.n': 1 } }, { upsert: true })]).catch(() => {})
  const j: any = await res.json().catch(() => ({}))
  const strip = (s: string) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  return ((j?.web?.results ?? []) as any[]).map((r) => ({ title: strip(r.title), url: String(r.url ?? ''), snippet: strip([r.description, ...(r.extra_snippets ?? [])].join(' ')).slice(0, 500) }))
}
