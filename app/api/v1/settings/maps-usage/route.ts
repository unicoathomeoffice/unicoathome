import { route, forbidden } from '@/lib/api'
import { canOpenSettings } from '@/lib/constants'
import { getSettings } from '@/lib/settings'
import { usageReport, suggestedDailyCap, googleBudget, KIND_LABEL } from '@/lib/maps-usage'

/** GET /api/v1/settings/maps-usage — the Maps & API usage page's figures (budget today, per day, per kind) for the app. */
export const GET = route(async ({ user }) => {
  if (!canOpenSettings(user)) throw forbidden()
  const s = await getSettings()
  const [budget, usage] = await Promise.all([googleBudget(s.maps), usageReport(14)])
  return { maps: s.maps, suggestedDailyCap: suggestedDailyCap(s.maps), budget, usage, labels: KIND_LABEL }
})
