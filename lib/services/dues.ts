import 'server-only'
import { HomecareRequest } from '../models'
import { isoDay } from '../format'
import { withPeople } from './requests'

// Due bills (/dues): every visit that still owes money — from its hospital invoices (H360 / uploaded), or, when no
// invoice is linked yet, the "due" set at check-out. Read only: paying and checking H360 use the visit's own bill
// routes (POST /requests/:id/bills/h360/sync, POST /requests/:id/bills/:invoiceId/payment).

/** the visits on the list (also the sidebar badge, lib/counts.ts) */
export const DUE_MATCH = {
  deletedAt: null,
  status: { $ne: 'CANCELLED' },
  'billing.statusOverride': { $nin: ['WAIVED', 'PAID'] },
  $or: [{ 'billing.dueAmount': { $gt: 0 } }, { 'billing.status': { $in: ['DUE', 'PARTIAL'] }, 'billing.invoices.0': { $exists: false } }],
}

export type DueInvoice = {
  _id: string
  invoiceNo: string
  payable: number
  paid: number
  due: number
  source?: 'UPLOAD' | 'H360'
  h360: boolean
  h360SyncedAt?: string
  manualPayment?: { amount: number; receiptNo?: string; at?: string }
  h360Hint?: { invoiceNo: string; paid: number; due: number }
}

export type DueRow = {
  id: string
  requestNo: string
  patient: string
  uhid?: string
  phone?: string
  service: string
  visitAt?: string
  ageDays: number
  team: { name: string; designation?: string }[]
  invoices: DueInvoice[]
  payable: number
  paid: number
  due: number
  status: 'DUE' | 'PARTIAL'
  noInvoice: boolean
  /** the newest H360 check of its invoices (undefined = never) */
  checkedAt?: string
}

const DAY = 86400_000
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : undefined)

export async function dueList(): Promise<DueRow[]> {
  const rows = await HomecareRequest.find(DUE_MATCH)
    .select('requestNo patientSnapshot services scheduledAt timeline.checkInAt timeline.checkOutAt timeline.completedAt assignment.primaryStaffId assignment.secondaryStaffIds assignment.supportStaffIds billing.status billing.billAmount billing.estimatedFee billing.invoiceAmount billing.paidAmount billing.dueAmount billing.invoices')
    .sort({ scheduledAt: 1 })
    .limit(500)
    .lean<any[]>()
  await withPeople(rows)
  const now = Date.now()
  return rows.map((r) => {
    const list = (r.billing?.invoices ?? []).filter((x: any) => !x.replacedBy)
    const invoices: DueInvoice[] = list.map((x: any) => ({
      _id: String(x._id),
      invoiceNo: x.invoiceNo ?? '',
      payable: x.payable ?? 0,
      paid: x.paid ?? 0,
      due: x.due ?? 0,
      source: x.source,
      h360: /^\d{4,7}$/.test(x.invoiceNo ?? ''), // an H360 invoice no (what "Check H360" can look up)
      h360SyncedAt: iso(x.h360SyncedAt),
      manualPayment: x.manualPayment?.at ? { amount: x.manualPayment.amount ?? 0, receiptNo: x.manualPayment.receiptNo || undefined, at: iso(x.manualPayment.at) } : undefined,
      h360Hint: x.h360Hint?.invoiceNo ? { invoiceNo: x.h360Hint.invoiceNo, paid: x.h360Hint.paid ?? 0, due: x.h360Hint.due ?? 0 } : undefined,
    }))
    const noInvoice = !invoices.length
    const typed = r.billing?.billAmount ?? r.billing?.estimatedFee ?? 0
    const payable = noInvoice ? typed : (r.billing?.invoiceAmount ?? invoices.reduce((a, x) => a + x.payable, 0))
    const paid = noInvoice ? 0 : (r.billing?.paidAmount ?? 0)
    const due = noInvoice ? typed : (r.billing?.dueAmount ?? 0)
    const visit = r.timeline?.checkOutAt ?? r.timeline?.checkInAt ?? r.scheduledAt
    const checks = invoices.map((x) => x.h360SyncedAt).filter(Boolean) as string[]
    return {
      id: String(r._id),
      requestNo: r.requestNo,
      patient: r.patientSnapshot?.name ?? '—',
      uhid: r.patientSnapshot?.uhid || undefined,
      phone: r.patientSnapshot?.phone || undefined,
      service: (r.services ?? []).map((s: any) => s.name).filter(Boolean).join(', ') || 'Home care',
      visitAt: iso(visit),
      ageDays: visit ? Math.max(0, Math.floor((now - new Date(visit).getTime()) / DAY)) : 0,
      team: [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => ({ name: p.name, designation: p.designation })),
      invoices,
      payable,
      paid,
      due,
      status: paid > 0 ? 'PARTIAL' : 'DUE',
      noInvoice,
      checkedAt: checks.length ? checks.sort().at(-1) : undefined,
    }
  })
}

export type DueSummary = {
  total: number
  visits: number
  partial: number
  noInvoice: number
  oldestDays: number
  stale: number
  /** this month (Asia/Dhaka) so far: what was billed and how much of it is paid */
  month: { label: string; billed: number; paid: number }
}

export async function dueSummary(rows: DueRow[]): Promise<DueSummary> {
  const now = Date.now()
  const start = new Date(`${isoDay().slice(0, 7)}-01T00:00:00+06:00`)
  const [m] = await HomecareRequest.aggregate([
    { $match: { deletedAt: null, status: { $ne: 'CANCELLED' }, scheduledAt: { $gte: start } } },
    {
      $project: {
        inv: { $gt: [{ $size: { $filter: { input: { $ifNull: ['$billing.invoices', []] }, cond: { $not: [{ $ifNull: ['$$this.replacedBy', false] }] } } } }, 0] },
        billAmount: { $ifNull: ['$billing.billAmount', 0] },
        invoiceAmount: { $ifNull: ['$billing.invoiceAmount', 0] },
        paidAmount: { $ifNull: ['$billing.paidAmount', 0] },
        status: '$billing.status',
      },
    },
    {
      $group: {
        _id: null,
        billed: { $sum: { $cond: ['$inv', '$invoiceAmount', '$billAmount'] } },
        paid: { $sum: { $cond: ['$inv', '$paidAmount', { $cond: [{ $in: ['$status', ['PAID', 'WAIVED']] }, '$billAmount', 0] }] } },
      },
    },
  ])
  return {
    total: rows.reduce((a, r) => a + r.due, 0),
    visits: rows.length,
    partial: rows.filter((r) => r.status === 'PARTIAL').length,
    noInvoice: rows.filter((r) => r.noInvoice).length,
    oldestDays: rows.reduce((a, r) => Math.max(a, r.ageDays), 0),
    stale: rows.filter((r) => !r.noInvoice && (!r.checkedAt || now - new Date(r.checkedAt).getTime() > DAY)).length,
    month: { label: start.toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', month: 'long' }), billed: m?.billed ?? 0, paid: m?.paid ?? 0 },
  }
}
