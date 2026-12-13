import { route, qp, bad } from '@/lib/api'
import { normaliseFilter } from '@/lib/services/reports'
import { servicesReport, consumablesReport, staffReport } from '@/lib/services/reports-more'

export const maxDuration = 60

/**
 * GET /api/v1/reports/more?type=services|consumables|staff&from&to&service&zone — the Reports page's extra tabs as
 * JSON (the web builds them in the page; the app reads them here). Same filter as GET /reports.
 */
export const GET = route(
  async ({ req }) => {
    const p = qp(req)
    const f = normaliseFilter({ from: p.get('from'), to: p.get('to'), service: p.get('service'), zone: p.get('zone') })
    switch (p.get('type')) {
      case 'services':
        return servicesReport(f)
      case 'consumables':
        return consumablesReport(f)
      case 'staff':
        return staffReport(f)
      default:
        throw bad('type must be services, consumables or staff')
    }
  },
  { perm: 'reports.view' },
)
