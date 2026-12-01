import { z } from 'zod'
import { route, body, clientMeta, bad, conflict, forbidden } from '@/lib/api'
import { can } from '@/lib/constants'
import { audit } from '@/lib/audit'
import { HomecareRequest } from '@/lib/models'
import { loadRequest } from '@/lib/services/requests'
import { sendTransportDocs } from '@/lib/services/transport-docs'

export const maxDuration = 60

/** Sent before the team is assigned: Section A names the sender, as they chose (e.g. "Home Care Coordinator"). */
const Input = z.object({
  asName: z.string().trim().min(2, 'Enter the name').max(80).optional(),
  asDesignation: z.string().trim().min(2, 'Enter the designation').max(80).optional(),
})

/** POST /api/v1/requests/:id/transport-docs — rebuild and resend the car requisition (+ gate pass once a car is allotted). */
export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  if (!can(user, 'requests.manage') && !can(user, 'transport.manage') && !can(user, 'papers.update')) throw forbidden()
  const input = await body(req, Input)
  const r = await loadRequest(params.id, user)
  if (!r.transport?.needed) throw bad('This visit does not need a Unico car')
  // an official form never says "time to be confirmed": the pick-up time is chosen first
  if (!r.transport?.timesSetAt) throw bad("Set the car's pick-up time first — the requisition needs it")
  // the automatic requisition (made in the background right after Assign) is still being made: a second press here
  // would make a duplicate PDF and a second WhatsApp
  const claimedAt = r.transport?.requisitionSentAt ? new Date(r.transport.requisitionSentAt).getTime() : 0
  if (claimedAt && !r.transport?.requisitionId && Date.now() - claimedAt < 2 * 60_000) throw conflict('IN_PROGRESS', 'The requisition is being made right now — it will appear in a moment')
  // before the team is assigned the sender is the requester (their own action, so their e-signature is stamped);
  // assigning the team later sends an UPDATED form naming who travels
  let as: { name: string; designation: string } | null = null
  if (!r.assignment?.primaryStaffId) {
    as = { name: input.asName || user.name, designation: input.asDesignation || '' }
    await HomecareRequest.updateOne({ _id: r._id }, { $set: { 'transport.requestedBy': user.id, 'transport.requestedAs': as } })
  }
  const out = await sendTransportDocs(r._id, r.transport.vehicleId ? 'allotted' : 'requested', user.id)
  await audit(user, 'transport.docs_send', 'request', r._id, { after: { ...out, ...(as && { as }) }, label: r.requestNo }, clientMeta(req, user))
  return out
})
