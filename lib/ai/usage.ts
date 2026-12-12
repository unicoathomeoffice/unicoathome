import 'server-only'
import { AiCall } from '../models'
import { getSettings } from '../settings'
import { memo, forget } from '../memo'
import { dayRange, isoDay } from '../format'
import { aiKeySet } from './deepseek'
import type { SessionUser } from '../auth'

// AI usage ledger and limits (like lib/maps-usage.ts): one row per AI button press in `ai_calls` — never the text.

export type AiPrices = { input: number; cacheHit: number; output: number }

/** US$ for one call: cache-hit input tokens are billed at the cheaper rate */
export function costOf(u: { prompt: number; completion: number; cacheHit: number }, p: AiPrices) {
  const miss = Math.max(0, u.prompt - u.cacheHit)
  return (miss * p.input + u.cacheHit * p.cacheHit + u.completion * p.output) / 1_000_000
}

const monthStart = () => {
  const d = isoDay()
  return dayRange(`${d.slice(0, 8)}01`).start
}

async function spend(from: Date, userId?: string) {
  const m: any = { at: { $gte: from } }
  if (userId) m.userId = userId
  const [row] = await AiCall.aggregate([{ $match: m }, { $group: { _id: null, usd: { $sum: '$costUsd' }, calls: { $sum: 1 }, aiCalls: { $sum: { $cond: [{ $eq: ['$source', 'ai'] }, 1, 0] } }, tokIn: { $sum: '$promptTokens' }, tokOut: { $sum: '$completionTokens' }, saved: { $sum: '$savedUsd' } } }])
  return { usd: row?.usd ?? 0, calls: row?.calls ?? 0, aiCalls: row?.aiCalls ?? 0, tokIn: row?.tokIn ?? 0, tokOut: row?.tokOut ?? 0, saved: row?.saved ?? 0 }
}

/** today / this month (everyone) and the person's own presses today — the top-bar chip (cached 15 s) */
export async function liveUsage(userId: string) {
  const s = (await getSettings()).ai
  const [today, month, mine] = await Promise.all([
    memo('ai:today', 15_000, () => spend(dayRange(isoDay()).start)),
    memo('ai:month', 15_000, () => spend(monthStart())),
    memo(`ai:mine:${userId}`, 15_000, () => spend(dayRange(isoDay()).start, userId)),
  ])
  const dailyUsd = s.dailyUsd > 0 ? s.dailyUsd : s.monthlyUsd / 15
  const keySet = await aiKeySet()
  const economy = s.economy || (s.monthlyUsd > 0 && month.usd >= (s.monthlyUsd * s.economyAtPct) / 100)
  return { today, month, mine, limits: { monthlyUsd: s.monthlyUsd, dailyUsd, perUserDaily: s.perUserDaily }, economy, enabled: s.enabled && keySet, keySet, bdtPerUsd: s.bdtPerUsd }
}

export class AiLimit extends Error {}

/** before a DeepSeek call: AI on, key set, budgets and caps not reached */
export async function checkLimits(user: SessionUser, action: string) {
  const s = (await getSettings()).ai
  if (!s.enabled) throw new AiLimit('AI writing help is switched off — an admin can switch it on in Settings → AI')
  if (!(await aiKeySet())) throw new AiLimit('AI is not set up — an admin adds the DeepSeek API key in Settings → AI writing help')
  if ((s.off ?? []).includes(action)) throw new AiLimit('This AI action is switched off in Settings → AI')
  const u = await liveUsage(user.id)
  if (s.monthlyUsd > 0 && u.month.usd >= s.monthlyUsd) throw new AiLimit('Monthly AI budget reached — an admin can raise it in Settings → AI')
  if (u.limits.dailyUsd > 0 && u.today.usd >= u.limits.dailyUsd) throw new AiLimit("Today's AI budget is used up — it starts again tomorrow (or an admin can raise it)")
  if (s.perUserDaily > 0 && u.mine.calls >= s.perUserDaily) throw new AiLimit(`You have used your ${s.perUserDaily} AI presses for today`)
  const cap = s.actionCaps?.[action]
  if (cap && cap > 0) {
    const n = await AiCall.countDocuments({ action, at: { $gte: dayRange(isoDay()).start } })
    if (n >= cap) throw new AiLimit('The daily limit for this AI action is reached')
  }
  return u
}

export async function recordCall(row: Record<string, unknown>) {
  const c = await AiCall.create(row)
  forget('ai:')
  return c
}

/** Settings → AI: totals, 30-day series, by person / action / box, the dearest calls, saving from learning */
export async function aiReport(days = 30) {
  const from = dayRange(isoDay(new Date(Date.now() - (days - 1) * 86400_000))).start
  const [today, month, all, series, byUser, byAction, byContext, dear, outcomes] = await Promise.all([
    spend(dayRange(isoDay()).start),
    spend(monthStart()),
    spend(new Date(0)),
    AiCall.aggregate([{ $match: { at: { $gte: from } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: 'Asia/Dhaka' } }, usd: { $sum: '$costUsd' }, calls: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    AiCall.aggregate([{ $match: { at: { $gte: monthStart() } } }, { $group: { _id: '$userName', usd: { $sum: '$costUsd' }, calls: { $sum: 1 }, last: { $max: '$at' } } }, { $sort: { usd: -1 } }, { $limit: 30 }]),
    AiCall.aggregate([{ $match: { at: { $gte: monthStart() } } }, { $group: { _id: '$action', usd: { $sum: '$costUsd' }, calls: { $sum: 1 }, accepted: { $sum: { $cond: [{ $eq: ['$outcome', 'accepted'] }, 1, 0] } }, unchanged: { $sum: { $cond: [{ $eq: ['$outcome', 'unchanged'] }, 1, 0] } }, judged: { $sum: { $cond: [{ $ifNull: ['$outcome', false] }, 1, 0] } }, free: { $sum: { $cond: [{ $ne: ['$source', 'ai'] }, 1, 0] } } } }, { $sort: { calls: -1 } }]),
    AiCall.aggregate([{ $match: { at: { $gte: monthStart() } } }, { $group: { _id: '$context', usd: { $sum: '$costUsd' }, calls: { $sum: 1 } } }, { $sort: { calls: -1 } }]),
    AiCall.find({ at: { $gte: monthStart() }, source: 'ai' }).sort({ costUsd: -1 }).limit(5).select('at userName action context promptTokens completionTokens costUsd').lean<any[]>(),
    AiCall.aggregate([{ $match: { at: { $gte: monthStart() } } }, { $group: { _id: null, errors: { $sum: { $cond: ['$ok', 0, 1] } }, ms: { $avg: '$ms' } } }]),
  ])
  const recent = await AiCall.find({}).sort({ at: -1 }).limit(25).select('at userName action context source costUsd ok error outcome').lean<any[]>()
  return { today, month, all, series, byUser, byAction, byContext, dear, errors: outcomes[0]?.errors ?? 0, avgMs: Math.round(outcomes[0]?.ms ?? 0), recent }
}
