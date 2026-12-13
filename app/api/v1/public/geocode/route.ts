import { publicRoute, qp, bad, clientMeta, ApiError } from '@/lib/api'
import { geocodeReverse, geocodeSearch } from '@/lib/geocode'

// per-IP guard: 60 lookups an hour (a booking needs one or two)
const hits = new Map<string, number[]>()

/**
 * The address forms' backup lookup, for when the browser's own map service does not answer (lib/geocode.ts).
 * GET /api/v1/public/geocode?lat=&lng= → { place: { road, area, landmark, full } | null } · ?q= → { items }
 */
export const GET = publicRoute(async ({ req }) => {
  const { ip } = clientMeta(req)
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000)
  if (recent.length >= 60) throw new ApiError(429, 'TOO_MANY', 'Too many address lookups — type the address instead')
  if (hits.size > 5000) hits.clear()
  hits.set(ip, [...recent, now])

  const q = (qp(req).get('q') ?? '').trim().slice(0, 160)
  if (q) return { items: q.length < 3 ? [] : await geocodeSearch(q, 5) }
  const lat = Number(qp(req).get('lat') ?? NaN)
  const lng = Number(qp(req).get('lng') ?? NaN)
  if (!(lat > 20 && lat < 27 && lng > 88 && lng < 93)) throw bad('A position in Bangladesh is needed')
  return { place: await geocodeReverse(lat, lng) }
})
