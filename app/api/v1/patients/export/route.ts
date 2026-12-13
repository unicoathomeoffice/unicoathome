import { route, qp, clientMeta, forbidden } from '@/lib/api'
import { can } from '@/lib/constants'
import { audit } from '@/lib/audit'
import { loadPatientBoard } from '@/components/people/patient-board'
import { date, time } from '@/lib/format'

/**
 * GET /api/v1/patients/export?q&zone&status&priority&staff&service — the patient board as CSV, for the app (the web's
 * /patients/export needs the web's cookie). Same columns and rules as the web.
 */
export const GET = route(async ({ req, user }) => {
  if (!can(user, 'requests.readAll') || user.role === 'VIEWER') throw forbidden('You do not have permission to export patients')
  const p = qp(req)
  const get = (k: string) => p.get(k) ?? undefined
  const rows = await loadPatientBoard({ q: get('q'), zone: get('zone'), status: get('status'), priority: get('priority'), staff: get('staff'), service: get('service') })
  const cell = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const head = ['Patient', 'Age', 'Gender', 'Phone', 'UHID', 'Zone', 'Visits', 'Latest request', 'Status', 'Priority', 'Service', 'Next visit', 'Staff']
  const lines = rows.map((r) => {
    const c = r.current
    return [r.name, r.ageYears, r.gender, r.phone, r.uhid, r.zone, r.visits, c?.requestNo, c?.status, c?.priority, c?.service, c?.scheduledAt ? `${date(c.scheduledAt)} ${time(c.scheduledAt)}` : '', c?.staffName].map(cell).join(',')
  })
  await audit(user, 'patient.export', 'patient', null, { after: { rows: rows.length, filters: Object.fromEntries(p) }, label: 'Patient board CSV' }, clientMeta(req, user))
  return new Response('﻿' + [head.join(','), ...lines].join('\r\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="patients-${new Date().toISOString().slice(0, 10)}.csv"` },
  })
})
