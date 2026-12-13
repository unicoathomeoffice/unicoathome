import { route, qp } from '@/lib/api'
import { geocodeSearch } from '@/lib/geocode'

/**
 * GET /api/v1/address/geocode?q= — places in Bangladesh for a typed address, from OpenStreetMap's Nominatim, asked by
 * our server (a browser's own map search can be blocked or thin). Finds districts, upazilas, towns, unions and many
 * Dhaka places; small villages are often missing (the smart fill then offers the upazila to move the pin from).
 * Staff only (the public page uses /api/v1/public/geocode); answers are kept an hour.
 */
export const GET = route(
  async ({ req }) => {
    const q = (qp(req).get('q') ?? '').trim().slice(0, 160)
    return { items: q.length < 3 ? [] : await geocodeSearch(q) }
  },
  { perm: 'requests.create' },
)
