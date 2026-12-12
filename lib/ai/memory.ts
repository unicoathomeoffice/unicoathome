import 'server-only'
import { createHash } from 'crypto'
import { AiMemory, AiWord } from '../models'
import { looksPersonal } from './privacy'

// The AI learning layer — makes AI cheaper the more staff use it, without training a model:
//  · memory: an answer a person accepted is kept (patient data already masked) and given again, free, for the same text
//  · dictionary: spelling / Banglish fixes people accepted, used first by "Fix spelling only"
//  · suggestions: the most accepted wordings per box ("Common here" chips)
// Nothing here calls DeepSeek.

/** lower case, no punctuation, single spaces — "the same text" */
export const normText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\[\]_]+/gu, ' ').replace(/\s+/g, ' ').trim()
const hash = (context: string, action: string, text: string, extra = '') => createHash('sha1').update(`${context}|${action}|${extra}|${normText(text)}`).digest('hex')
const grams = (s: string) => {
  const t = ` ${normText(s)} `
  const g = new Set<string>()
  for (let i = 0; i < t.length - 2; i++) g.add(t.slice(i, i + 3))
  return [...g]
}
const similarity = (a: string[], b: string[]) => {
  if (!a.length || !b.length) return 0
  const B = new Set(b)
  let n = 0
  for (const x of a) if (B.has(x)) n++
  return (2 * n) / (a.length + b.length)
}

/** the answer is the text itself: only spaces, line breaks and WhatsApp *bold* differ (a real edit — even one
 *  comma — is not "the same") */
export const sameText = (a: string, b: string) => {
  const n = (s: string) => s.replace(/[*_]/g, '').replace(/\s+/g, ' ').trim()
  return n(a) === n(b)
}

/** a remembered answer for this text: exact first, then a near-identical one (similarity ≥ 0.92) */
export async function recall(context: string, action: string, masked: string, instruction = '') {
  const h = hash(context, action, masked, instruction)
  const exact = await AiMemory.findOne({ inHash: h, retired: false }).lean<any>()
  if (exact && exact.accepted > exact.rejected) return exact
  if (instruction) return null // custom instructions: exact only
  const g = grams(masked)
  const near = await AiMemory.find({ context, action, retired: false }).sort({ lastAt: -1 }).limit(500).select('grams outMasked accepted rejected inMasked').lean<any[]>()
  let best: any = null
  let score = 0
  for (const m of near) {
    if (m.accepted <= m.rejected) continue
    const s = similarity(g, m.grams ?? [])
    if (s > score) {
      score = s
      best = m
    }
  }
  return score >= 0.92 ? best : null
}

/** keep an accepted answer (masked only — never if it still looks like it holds a phone number or email) */
export async function learn(context: string, action: string, inMasked: string, outMasked: string, instruction = '') {
  if (!inMasked.trim() || !outMasked.trim() || looksPersonal(inMasked) || looksPersonal(outMasked)) return null
  if (inMasked.length > 3000 || outMasked.length > 4000) return null
  const inHash = hash(context, action, inMasked, instruction)
  return AiMemory.findOneAndUpdate(
    { inHash },
    { $set: { context, action, inMasked, outMasked, grams: grams(inMasked), lastAt: new Date(), retired: false }, $inc: { accepted: 1 } },
    { upsert: true, new: true },
  ).lean<any>()
}

/** a visit-tool answer staff approved and SENT / copied (edited ones count double): kept, masked, as a house-style
 *  example for that tool — the best two go into the tool's instruction, so answers take the hospital's style */
export async function learnExample(action: string, outMasked: string, edited: boolean) {
  const t = outMasked.trim()
  if (t.length < 40 || t.length > 1500 || looksPersonal(t)) return null
  const inHash = hash('example', action, t)
  return AiMemory.findOneAndUpdate(
    { inHash },
    { $set: { context: 'example', action, inMasked: '', outMasked: t, grams: [], lastAt: new Date(), retired: false }, $inc: { accepted: edited ? 2 : 1 } },
    { upsert: true, new: true },
  ).lean<any>()
}

/** a remembered answer was used / rejected */
export async function memoryUsed(id: unknown) {
  await AiMemory.updateOne({ _id: id }, { $inc: { uses: 1 }, $set: { lastAt: new Date() } })
}
export async function memoryRejected(id: unknown) {
  const m = await AiMemory.findByIdAndUpdate(id, { $inc: { rejected: 1 } }, { new: true }).lean<any>()
  if (m && m.rejected >= 2 && m.rejected >= m.accepted) await AiMemory.updateOne({ _id: id }, { $set: { retired: true } })
}

// ---------------------------------------------------------------- dictionary
const WORD = /[\p{L}][\p{L}'-]*/gu
const words = (s: string) => (s.match(WORD) ?? []).map((w) => w.toLowerCase())

/** after an accepted spelling / Banglish fix: learn the words that changed (same position, one-for-one) */
export async function learnWords(before: string, after: string) {
  const a = words(before)
  const b = words(after)
  if (!a.length || a.length !== b.length || a.length > 120) return 0
  let n = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i] || a[i].length < 3 || b[i].length < 2) continue
    await AiWord.updateOne({ wrong: a[i] }, { $set: { right: b[i], lastAt: new Date() }, $inc: { n: 1 } }, { upsert: true })
    n++
  }
  return n
}

/** "Fix spelling only" without AI: every word is either a known-good word (seen in accepted answers) or has a learned
 *  correction. Returns the fixed text, or null when an unknown word remains (then DeepSeek is asked). */
export async function dictionaryFix(text: string): Promise<string | null> {
  const ws = [...new Set(words(text))]
  if (!ws.length || ws.length > 200) return null
  const fixes = await AiWord.find({ wrong: { $in: ws } }).select('wrong right').lean<any[]>()
  const map = new Map(fixes.map((f) => [f.wrong, f.right as string]))
  const good = await knownGood()
  for (const w of ws) if (!map.has(w) && !good.has(w)) return null
  if (!map.size) return text
  return text.replace(WORD, (w) => {
    const r = map.get(w.toLowerCase())
    if (!r) return w
    return w[0] === w[0].toUpperCase() ? r[0].toUpperCase() + r.slice(1) : r
  })
}

let goodCache: { at: number; set: Set<string> } | null = null
/** words seen in accepted spelling / improve answers, plus the corrected words — the hospital's own vocabulary */
async function knownGood(): Promise<Set<string>> {
  if (goodCache && Date.now() - goodCache.at < 10 * 60_000) return goodCache.set
  const set = new Set<string>()
  const mems = await AiMemory.find({ action: { $in: ['spelling', 'improve', 'bangla_to_en', 'clinical', 'remarks', 'complaint'] }, retired: false }).sort({ lastAt: -1 }).limit(2000).select('outMasked').lean<any[]>()
  for (const m of mems) for (const w of words(m.outMasked ?? '')) set.add(w)
  const fixes = await AiWord.find({}).select('right').limit(5000).lean<any[]>()
  for (const f of fixes) set.add(String(f.right).toLowerCase())
  goodCache = { at: Date.now(), set }
  return set
}

// ---------------------------------------------------------------- suggestions
/** the most accepted short wordings for a box ("Common here") — masked; the caller unmasks */
export async function commonFor(context: string, limit = 8) {
  const rows = await AiMemory.find({ context, retired: false, action: { $in: ['complaint', 'remarks', 'improve', 'spelling', 'clinical', 'bangla_to_en'] } })
    .sort({ accepted: -1, uses: -1, lastAt: -1 })
    .limit(60)
    .select('outMasked accepted uses')
    .lean<any[]>()
  const seen = new Set<string>()
  const out: string[] = []
  for (const r of rows) {
    const t = String(r.outMasked ?? '').trim()
    if (!t || t.length > 160 || seen.has(normText(t))) continue
    seen.add(normText(t))
    out.push(t)
    if (out.length >= limit) break
  }
  return out
}
