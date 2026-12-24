import 'server-only'
import { randomBytes } from 'node:crypto'
import { HomecareRequest, isOid } from '../models'
import { shortLink } from '../links'
import { isFeedbackToken } from '../feedback'

const ALPHABET = '23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ' // no 0/O, 1/l/I look-alikes
const newToken = () => Array.from(randomBytes(16), (b) => ALPHABET[b % ALPHABET.length]).join('')

/** The visit's own feedback key (made once, then reused). Not an ObjectId, so the page can show the patient's name. */
export async function feedbackToken(requestId: unknown): Promise<string> {
  const cur = await HomecareRequest.findById(requestId).select('feedback.token').lean<any>()
  if (cur?.feedback?.token) return cur.feedback.token
  const token = newToken()
  // only when none is set yet (two renders at once keep the first); no updatedAt bump — nothing a person changed
  await HomecareRequest.updateOne({ _id: requestId, 'feedback.token': { $in: [null] } }, { $set: { 'feedback.token': token } }, { timestamps: false })
  const again = await HomecareRequest.findById(requestId).select('feedback.token').lean<any>()
  return again?.feedback?.token ?? token
}

/** Short public link (/s/…) to this visit's feedback page — the {feedbackLink} in messages and the staff copy button. */
export async function feedbackLinkFor(requestId: unknown): Promise<string> {
  const token = await feedbackToken(requestId)
  return shortLink(`/feedback/${token}`, { kind: 'FEEDBACK', requestId, ttlDays: 120 })
}

/**
 * The visit behind a feedback link: the new token (`named` — the page may greet the patient by name) or, for links sent
 * before tokens, the request id (still works, but shows no name: an id can be guessed).
 */
export async function findByFeedbackKey(key: string, select: string): Promise<{ r: any; named: boolean } | null> {
  if (isFeedbackToken(key)) {
    const r = await HomecareRequest.findOne({ 'feedback.token': key, deletedAt: null }).select(select).lean<any>()
    return r ? { r, named: true } : null
  }
  if (isOid(key)) {
    const r = await HomecareRequest.findOne({ _id: key, deletedAt: null }).select(select).lean<any>()
    return r ? { r, named: false } : null
  }
  return null
}
