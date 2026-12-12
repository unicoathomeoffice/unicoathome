import { route, qp } from '@/lib/api'
import { memo } from '@/lib/memo'

/**
 * GET /api/v1/address/geocode?q= — places in Bangladesh for a typed address, from OpenStreetMap's Nominatim, asked by
 * our server (a browser's own map search can be blocked or thin). Finds districts, upazilas, towns, unions and many
 * Dhaka places; small villages are often missing (the smart fill then offers the upazila to move the pin from).
 * Staff only; answers cached an hour; Nominatim's fair-use limit is kept with a short pause between calls.
 */
let lastCall = 0
export const GET = route(
  async ({ req }) => {
    const q = (qp(req).get('q') ?? '').trim().slice(0, 160)
    if (q.length < 3) return { items: [] }
    const items = await memo(`geo:${q.toLowerCase()}`, 3600_000, async () => {
      const wait = lastCall + 1100 - Date.now()
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      lastCall = Date.now()
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&countrycodes=bd&format=json&limit=3&accept-language=en&addressdetails=0`
      const ctrl = new AbortController()
      const t = setTimeout(() => ctrl.abort(), 8000)
      try {
        const res = await fetch(url, { headers: { 'user-agent': 'UnicoHomeCare/1.0 (home-care address lookup)' }, signal: ctrl.signal })
        if (!res.ok) return []
        const rows = (await res.json()) as any[]
        return rows.map((x) => ({ lat: Number(x.lat), lng: Number(x.lon), full: String(x.display_name ?? ''), type: String(x.type ?? ''), main: String(x.display_name ?? '').split(',')[0] }))
      } catch {
        return []
      } finally {
        clearTimeout(t)
      }
    })
    return { items }
  },
  { perm: 'requests.create' },
)
