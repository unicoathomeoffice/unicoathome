import 'server-only'
import { HomecareRequest } from '../models'

// The patient's numbers on their visits not yet done: a new main phone or a different WhatsApp number reaches the
// team's call / WhatsApp buttons and every message at once (messages are sent with waOf: WhatsApp, else phone).

const OPEN = { $nin: ['COMPLETED', 'CLOSED', 'CANCELLED'] }

/** Copy the patient's phone and WhatsApp number into their open visits (only when one of them changed). */
export async function syncOpenVisitContact(p: { _id: unknown; phone?: string | null; whatsapp?: string | null }, before?: { phone?: string | null; whatsapp?: string | null } | null) {
  const phone = p.phone ?? undefined
  const wa = p.whatsapp && p.whatsapp !== p.phone ? p.whatsapp : undefined
  const prevWa = before?.whatsapp && before.whatsapp !== before.phone ? before.whatsapp : undefined
  if (before && before.phone === phone && prevWa === wa) return 0
  const set: Record<string, unknown> = {}
  const unset: Record<string, ''> = {}
  if (phone) set['patientSnapshot.phone'] = phone
  if (wa) set['patientSnapshot.whatsapp'] = wa
  else unset['patientSnapshot.whatsapp'] = ''
  const res = await HomecareRequest.updateMany({ patientId: p._id, deletedAt: null, status: OPEN }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) })
  return res.modifiedCount ?? 0
}
