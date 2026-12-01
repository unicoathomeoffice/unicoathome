import { z } from 'zod'
import { route, body, clientMeta, forbidden, bad } from '@/lib/api'
import { can } from '@/lib/constants'
import { loadRequest } from '@/lib/services/requests'
import { applyBillMatch, billMatch, BillMatchInput } from '@/lib/services/bill-match'
import { afterMatch, matchToBill, restoreBeforeMatch } from '@/lib/services/bill-sync'

export const maxDuration = 30

/** GET /api/v1/requests/:id/bills/match — invoice lines the request does not have, and tests nobody billed. */
export const GET = route<{ id: string }>(async ({ user, params }) => {
  const r = await loadRequest(params.id, user)
  return billMatch(r)
})

const Input = BillMatchInput.extend({ mode: z.enum(['replace', 'undo']).optional() })

/**
 * POST /api/v1/requests/:id/bills/match — make the request match the bill (waiting WhatsApp messages for it are
 * rewritten with the new tests):
 *  · { mode: 'replace' } the visit's tests become the bill's lines; typed "other service" text goes
 *  · { mode: 'undo' }    back to the list from before, and the automatic match stops for this visit
 *  · { add, remove }     line by line
 */
export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  if (!can(user, 'billing.invoice') && !can(user, 'requests.manage')) throw forbidden()
  const r = await loadRequest(params.id, user)
  const input = await body(req, Input)
  const meta = clientMeta(req, user)
  if (!input.mode) return applyBillMatch(r, input, user, meta)
  const m = input.mode === 'undo' ? restoreBeforeMatch(r, true) : await matchToBill(r, { by: user, auto: false })
  if (!m) throw bad(input.mode === 'undo' ? 'Nothing to undo on this visit' : 'No bill lines to follow yet — add the bill (with its items) first')
  if (r.isModified()) await r.save() // also keeps the H360 codes found for the bill lines
  const refreshed = await afterMatch(r, m, user, meta, input.mode === 'undo' ? 'request.bill_match_undo' : 'request.bill_match')
  return { ok: true, changed: m.changed, added: m.added, removed: m.removed, refreshed, match: billMatch(r) }
})
