// The readable parts of a map answer (OpenStreetMap's Nominatim). Plain functions: used by the server and the browser.
export type AddressParts = { road: string; area: string; landmark: string; full: string }

const uniq = (xs: (string | undefined)[]) => xs.filter((x, i): x is string => !!x && xs.findIndex((y) => y?.toLowerCase() === x.toLowerCase()) === i)

/** road = street + estate + neighbourhood + city, area = neighbourhood, landmark = a named building at the point.
 *  No house number: a phone's position is rarely good enough to know the house, so the person types it. */
export function nominatimParts(row: any): AddressParts | null {
  const a = row?.address
  if (!a) return null
  const city = String(a.city ?? a.town ?? a.municipality ?? a.village ?? a.state_district ?? '').replace(/ District$/, '')
  const area = String(a.suburb ?? a.city_district ?? a.quarter ?? a.neighbourhood ?? a.village ?? a.town ?? '')
  const road = uniq([a.road, a.residential ?? a.neighbourhood, a.quarter, area, city]).join(', ')
  const named = row.name && !['highway', 'place', 'boundary', 'landuse'].includes(row.category) ? String(row.name) : ''
  if (!road && !area) return null
  return { road, area, landmark: named, full: uniq([named, road]).join(', ') }
}
