import { route } from '@/lib/api'
import { memo, forget } from '@/lib/memo'
import { loadRequest } from '@/lib/services/requests'
import { liveBill } from '@/lib/services/live-bill'

export const maxDuration = 30

/** GET /api/v1/requests/:id/live-bill — this visit priced as H360 bills it for the patient's UHID (corporate discounts
 *  per item, home care charges at full price), and the H360 bill already on the visit to compare. Read-only.
 *  The answer is kept 10 minutes per saved state of the visit (H360 prices are cached that long anyway), so opening the
 *  Invoice tab again costs nothing; `?fresh=1` (the Refresh button) prices it again. */
export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const r = await loadRequest(params.id, user)
  const key = `livebill:${r._id}:${new Date(r.updatedAt ?? 0).getTime()}`
  if (req.nextUrl.searchParams.get('fresh') === '1') forget(key)
  return memo(key, 10 * 60_000, () => liveBill(r))
})
