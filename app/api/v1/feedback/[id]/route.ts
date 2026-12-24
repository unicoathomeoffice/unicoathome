import { z } from 'zod'
import { publicRoute, body, notFound, conflict, clientMeta } from '@/lib/api'
import { HomecareRequest } from '@/lib/models'
import { audit } from '@/lib/audit'
import { background, notifyRoles } from '@/lib/messaging'
import { FEEDBACK_TAG_KEYS, ratingStars, tagLabel } from '@/lib/feedback'
import { findByFeedbackKey } from '@/lib/services/feedback'

const Input = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
  tags: z.array(z.enum(FEEDBACK_TAG_KEYS)).max(10).optional(),
})

/**
 * POST /api/v1/feedback/:key {rating 1–5, comment?, tags?} — public (link in the "visit completed" message).
 * key = the visit's feedback token (or, for older links, the request id). Only for completed / closed visits, once.
 * Then: a Bangla thank-you to the patient (WhatsApp waits in the Outbox; email if they have one) and a bell
 * notification to the coordinators and admins.
 */
export const POST = publicRoute<{ id: string }>(async ({ req, params }) => {
  const input = await body(req, Input)
  const hit = await findByFeedbackKey(params.id, 'status requestNo feedback patientSnapshot.name')
  if (!hit) throw notFound('Visit')
  const r = hit.r
  if (!['COMPLETED', 'CLOSED'].includes(r.status)) throw conflict('NOT_COMPLETED', 'Feedback opens once the visit is complete')
  if (r.feedback?.rating) throw conflict('ALREADY_SUBMITTED', 'Feedback for this visit was already received — thank you')
  const tags = [...new Set(input.tags ?? [])]
  // atomic "only once": the filter fails if another submission landed first (fields set one by one: the token stays)
  const res = await HomecareRequest.updateOne(
    { _id: r._id, 'feedback.rating': { $in: [null] } },
    { $set: { 'feedback.rating': input.rating, 'feedback.comment': input.comment || undefined, 'feedback.tags': tags, 'feedback.at': new Date() } },
  )
  if (!res.modifiedCount) throw conflict('ALREADY_SUBMITTED', 'Feedback for this visit was already received — thank you')
  await audit(null, 'request.feedback', 'request', r._id, { after: { rating: input.rating, comment: input.comment, tags }, label: r.requestNo }, { ...clientMeta(req, null), client: 'public' })

  background(async () => {
    const full = await HomecareRequest.findById(r._id).lean<any>()
    if (!full) return
    const { whatsappPatient, emailPatient } = await import('@/lib/services/requests')
    const extra = { ratingStars: ratingStars(input.rating) }
    // the patient asked for nothing more, so this is sent as a direct reply: the global auto-send switch does not
    // apply; consent, the template's on/off switch in Settings and the Outbox approval still do
    await whatsappPatient(full, 'patient_feedback_thanks', null, undefined, true, extra)
    await emailPatient(full, 'patient_feedback_thanks', null, undefined, extra)
    const said = input.comment || tags.map((t) => tagLabel(t)).join(' · ')
    await notifyRoles(['HC_ADMIN', 'SUPER_ADMIN'], {
      type: 'FEEDBACK',
      title: `${r.requestNo} · ${input.rating}★ feedback · ${r.patientSnapshot?.name ?? 'Patient'}`,
      body: said ? said.slice(0, 200) : `${'★'.repeat(input.rating)}${'☆'.repeat(5 - input.rating)} — no comment`,
      requestId: r._id,
      url: `/requests/${r._id}`,
      priority: input.rating <= 2 ? 'high' : 'normal',
    })
  })
  return { ok: true }
})
