import 'server-only'
import { z } from 'zod'
import { Attachment, Patient, User } from '../models'
import { can } from '../constants'
import { audit } from '../audit'
import { bad, forbidden, notFound } from '../api'
import { renderTemplate } from '../messaging'
import { canQueue } from '../wa/status'
import { date as fmtDate, taka } from '../format'
import { templateVars } from './requests'
import { BKASH_NUMBER } from '../bill-summary'
import { afterMatch, followBill } from './bill-sync'
import type { SessionUser } from '../auth'

// Invoice tab: the hospital bills of a visit (uploaded here or fetched from H360), its payment status
// (Paid / Partially paid / Due / Waived) and sending the bill PDFs on WhatsApp.

type Meta = { ip?: string; userAgent?: string; client?: string }
const money = z.coerce.number().nonnegative()

const Item = z.object({ name: z.string().trim().min(1).max(160), rate: money, qty: z.coerce.number().positive().max(1000), discount: money.default(0), amount: money })
export const InvoiceInput = z
  .object({
  invoiceNo: z.string().trim().max(40).default(''),
  date: z.string().optional(), // YYYY-MM-DD
  total: money.default(0),
  discount: money.optional(),
  payable: money.optional(),
  paid: money.default(0),
  due: money.optional(),
  attachmentId: z.string().optional(),
  source: z.enum(['UPLOAD', 'H360']).default('UPLOAD'),
  note: z.string().max(300).optional(),
  trxId: z.string().trim().max(40).optional(),
  items: z.array(Item).max(80).optional(),
  /** save the bill file now, fill the invoice no / amounts later */
  needsDetails: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.needsDetails) {
      if (!v.attachmentId) ctx.addIssue({ code: 'custom', path: ['attachmentId'], message: 'Choose the bill file first' })
      return
    }
    if (!v.invoiceNo) ctx.addIssue({ code: 'custom', path: ['invoiceNo'], message: 'Invoice no is required' })
  })
export const InvoicePatch = z.object({
  invoiceNo: z.string().trim().min(1, 'Invoice no is required').max(40).optional(),
  date: z.string().optional(),
  total: money.optional(),
  discount: money.optional(),
  payable: money.optional(),
  paid: money.optional(),
  due: money.optional(),
  attachmentId: z.string().optional(),
  note: z.string().max(300).optional(),
  trxId: z.string().trim().max(40).optional(),
  items: z.array(Item).max(80).optional(),
})
export const BillingStatusInput = z.object({ status: z.enum(['PAID', 'PARTIAL', 'DUE', 'WAIVED']).nullable() })
export const SendInvoicesInput = z.object({ invoiceIds: z.array(z.string()).min(1, 'Pick at least one invoice'), patient: z.boolean().default(true), staffIds: z.array(z.string()).default([]) })

function needBilling(user: SessionUser) {
  if (!can(user, 'billing.invoice')) throw forbidden('Only billing / front desk can change invoices')
}

/** payable = total − discount (unless given); due = payable − paid (unless given) */
export function amounts(i: { total: number; discount?: number; payable?: number; paid?: number; due?: number }) {
  const payable = i.payable ?? Math.max(0, i.total - (i.discount ?? 0))
  const paid = i.paid ?? 0
  const due = i.due ?? Math.max(0, payable - paid)
  return { total: i.total, discount: i.discount ?? 0, payable, paid, due }
}

/** Request totals + status from its invoices; billing.invoiceNo / invoiceAmount stay in step for close-out and reports. */
export function recompute(r: any) {
  const list = (r.billing?.invoices ?? []).filter((x: any) => !x.replacedBy) // a re-billed (replaced) invoice no longer counts
  const payable = list.reduce((a: number, x: any) => a + (x.payable ?? 0), 0)
  const paid = list.reduce((a: number, x: any) => a + (x.paid ?? 0), 0)
  const due = list.reduce((a: number, x: any) => a + (x.due ?? 0), 0)
  r.set('billing.paidAmount', paid)
  r.set('billing.dueAmount', due)
  if (list.length) {
    r.set('billing.invoiceNo', list.map((x: any) => x.invoiceNo).filter(Boolean).join(', '))
    r.set('billing.invoiceAmount', payable)
  }
  const derived = !list.length ? r.billing?.status : due <= 0 ? 'PAID' : paid <= 0 ? 'DUE' : 'PARTIAL'
  r.set('billing.status', r.billing?.statusOverride ?? derived)
}

export async function addInvoice(r: any, input: z.infer<typeof InvoiceInput>, user: SessionUser, meta: Meta) {
  needBilling(user)
  if (input.invoiceNo && (r.billing?.invoices ?? []).some((x: any) => x.invoiceNo === input.invoiceNo)) throw bad(`Invoice ${input.invoiceNo} is already on this request`, { invoiceNo: 'Already added' })
  if (input.attachmentId) {
    const a = await Attachment.findOne({ _id: input.attachmentId, deletedAt: null }).select('requestId kind').lean<any>()
    if (!a || String(a.requestId) !== String(r._id)) throw bad('The invoice file does not belong to this request')
    if (a.kind !== 'INVOICE') await Attachment.updateOne({ _id: a._id }, { kind: 'INVOICE' })
  }
  const now = new Date()
  r.billing.invoices.push({
    invoiceNo: input.invoiceNo,
    date: input.date ? new Date(`${input.date}T12:00:00+06:00`) : now,
    ...amounts(input),
    attachmentId: input.attachmentId,
    source: input.source,
    note: input.note,
    trxId: input.trxId,
    items: input.items,
    needsDetails: input.needsDetails || undefined,
    addedBy: user.id,
    addedAt: now,
  })
  recompute(r)
  const m = await followBill(r, user) // the visit's tests follow the bill's lines
  await r.save()
  await audit(user, 'request.bill_link', 'request', r._id, { after: { invoiceNo: input.invoiceNo || '(details later)', ...amounts(input), source: input.source, items: input.items?.length }, label: r.requestNo }, meta)
  await afterMatch(r, m, user, meta)
}

export async function updateInvoice(r: any, invoiceId: string, patch: z.infer<typeof InvoicePatch>, user: SessionUser, meta: Meta) {
  needBilling(user)
  const inv = r.billing?.invoices?.id(invoiceId)
  if (!inv) throw notFound('Invoice')
  const before = { invoiceNo: inv.invoiceNo, total: inv.total, discount: inv.discount, payable: inv.payable, paid: inv.paid, due: inv.due }
  const next = { total: patch.total ?? inv.total, discount: patch.discount ?? inv.discount, paid: patch.paid ?? inv.paid, payable: patch.payable, due: patch.due }
  // payable / due follow the other numbers unless they were typed in this edit
  Object.assign(inv, amounts({ ...next, payable: patch.payable ?? (patch.total != null || patch.discount != null ? undefined : inv.payable) }))
  if (patch.invoiceNo) inv.invoiceNo = patch.invoiceNo
  if (patch.date) inv.date = new Date(`${patch.date}T12:00:00+06:00`)
  if (patch.note != null) inv.note = patch.note
  if (patch.attachmentId) inv.attachmentId = patch.attachmentId
  if (patch.trxId) inv.trxId = patch.trxId
  if (patch.items) inv.items = patch.items
  if (inv.needsDetails && inv.invoiceNo && (inv.total ?? 0) > 0) inv.needsDetails = undefined
  inv.updatedAt = new Date()
  recompute(r)
  const m = patch.items ? await followBill(r, user) : null
  await r.save()
  await audit(user, 'request.bill_update', 'request', r._id, { before, after: { invoiceNo: inv.invoiceNo, total: inv.total, discount: inv.discount, payable: inv.payable, paid: inv.paid, due: inv.due }, label: r.requestNo }, meta)
  await afterMatch(r, m, user, meta)
}

export async function removeInvoice(r: any, invoiceId: string, user: SessionUser, meta: Meta) {
  needBilling(user)
  const inv = r.billing?.invoices?.id(invoiceId)
  if (!inv) throw notFound('Invoice')
  const before = { invoiceNo: inv.invoiceNo, payable: inv.payable, paid: inv.paid }
  inv.deleteOne()
  recompute(r)
  const m = await followBill(r, user) // the bills that are left; none left = back to the list from before
  await r.save()
  await audit(user, 'request.bill_unlink', 'request', r._id, { before, label: r.requestNo }, meta)
  await afterMatch(r, m, user, meta)
}

/** Paid at the counter, marked by hand: in full (no amount) or a given amount, with the receipt / MR no. */
export const PaymentInput = z.object({
  amount: z.coerce.number().min(0).max(10_000_000).optional(),
  receiptNo: z.string().trim().max(40).optional(),
  note: z.string().trim().max(300).optional(),
})
export async function markInvoicePaid(r: any, invoiceId: string, input: z.infer<typeof PaymentInput>, user: SessionUser, meta: Meta) {
  needBilling(user)
  const inv = r.billing?.invoices?.id(invoiceId)
  if (!inv) throw notFound('Invoice')
  if (inv.replacedBy) throw bad(`Invoice ${inv.invoiceNo} was replaced by ${inv.replacedBy}`)
  const before = { paid: inv.paid, due: inv.due }
  const payable = inv.payable ?? 0
  const paid = Math.min(payable, input.amount ?? payable)
  Object.assign(inv, { paid, due: Math.max(0, payable - paid), updatedAt: new Date() })
  inv.manualPayment = { amount: paid, receiptNo: input.receiptNo || undefined, note: input.note || undefined, by: user.id, at: new Date() }
  inv.h360Hint = undefined
  recompute(r)
  await r.save()
  await audit(user, 'request.bill_paid_manual', 'request', r._id, { before, after: { invoiceNo: inv.invoiceNo, paid, due: inv.due, receiptNo: input.receiptNo, note: input.note }, label: r.requestNo }, meta)
  return { status: r.billing.status }
}

export async function setBillingStatus(r: any, status: 'PAID' | 'PARTIAL' | 'DUE' | 'WAIVED' | null, user: SessionUser, meta: Meta) {
  needBilling(user)
  const before = { status: r.billing?.status, override: r.billing?.statusOverride }
  r.set('billing.statusOverride', status ?? undefined)
  recompute(r)
  await r.save()
  await audit(user, 'request.bill_status', 'request', r._id, { before, after: { status: r.billing.status, override: status }, label: r.requestNo }, meta)
}

/** WhatsApp the chosen bill files to the patient and/or care team (as documents, from the paired number). */
// ---------------------------------------------------------------- bKash QR
const BD_MOBILE = /^(?:\+?88)?0?(1[3-9]\d{8})$/

export const SendBkashInput = z.object({
  /** which invoices the payment is for (empty = every invoice with something due) */
  invoiceIds: z.array(z.string()).default([]),
  /** amount to ask for; empty = what is due on those invoices */
  amount: z.number().positive().max(10_000_000).optional(),
  /** to the patient's own WhatsApp / phone */
  patient: z.boolean().default(true),
  /** another number (a relative, or the patient's WhatsApp when it differs from the phone on file) */
  other: z.object({ phone: z.string().trim().min(10).max(20), name: z.string().trim().max(80).optional() }).optional(),
  /** keep the other number as the patient's WhatsApp number from now on */
  saveAsWhatsApp: z.boolean().optional(),
})

/** The bKash QR card (picture) and the amount to pay, on WhatsApp to the patient and / or another number. Like every
 *  WhatsApp it waits in the Outbox for approval. */
export async function sendBkashQr(r: any, input: z.infer<typeof SendBkashInput>, user: SessionUser, meta: Meta) {
  if (!can(user, 'billing.invoice') || !can(user, 'messages.send')) throw forbidden()
  if (!(await canQueue())) throw bad('WhatsApp is not paired — pair it in Settings → WhatsApp to send the QR picture')
  const live = (r.billing?.invoices ?? []).filter((x: any) => !x.replacedBy)
  const list = input.invoiceIds.length ? live.filter((x: any) => input.invoiceIds.includes(String(x._id))) : live.filter((x: any) => (x.due ?? 0) > 0)
  const due = input.amount ?? list.reduce((a: number, x: any) => a + (x.due ?? 0), 0)
  if (!(due > 0)) throw bad('Nothing is due on these invoices — enter the amount to pay', { amount: 'Required' })
  let other: { phone: string; name?: string } | null = null
  if (input.other) {
    const m = input.other.phone.replace(/[\s()-]/g, '').match(BD_MOBILE)
    if (!m) throw bad('Enter a Bangladesh mobile number (01XXXXXXXXX)', { otherPhone: 'Not a mobile number' })
    other = { phone: `+880${m[1]}`, name: input.other.name || undefined }
  }
  const patient = await Patient.findById(r.patientId).select('name phone whatsapp consent').lean<any>()
  const patientTo = input.patient ? patient?.whatsapp || patient?.phone : null
  if (input.patient && !patientTo) throw bad('The patient has no phone number — send it to another number')
  if (input.patient && patient?.consent?.whatsapp === false) throw bad('The patient opted out of WhatsApp — send it to another number')
  if (!patientTo && !other) throw bad('Pick who gets the QR', { otherPhone: 'Required' })

  // the card is stored once per visit and re-used for every send
  let card = await Attachment.findOne({ requestId: r._id, kind: 'OTHER', filename: 'Unico-bKash-QR.jpg', deletedAt: null }).select('_id').lean<any>()
  if (!card) {
    const [{ storeFile }, { BKASH_CARD_JPG_BASE64 }] = await Promise.all([import('../files'), import('../pay/bkash-card')])
    card = await storeFile({ data: Buffer.from(BKASH_CARD_JPG_BASE64, 'base64'), mime: 'image/jpeg', filename: 'Unico-bKash-QR.jpg', kind: 'OTHER', requestId: r._id, uploadedBy: user.id, caption: 'bKash payment QR' })
  }
  const vars = {
    ...(await templateVars(r)),
    invoiceNo: list.map((x: any) => x.invoiceNo).filter(Boolean).join(', ') || 'home care visit',
    total: taka(list.reduce((a: number, x: any) => a + (x.payable ?? 0), 0)),
    paid: taka(list.reduce((a: number, x: any) => a + (x.paid ?? 0), 0)),
    due: taka(due),
    bkashNumber: BKASH_NUMBER,
  }
  const { queueWhatsApp } = await import('../wa/service')
  const { text } = await renderTemplate('patient_bkash', vars)
  const to = [...(patientTo ? [{ phone: patientTo, name: patient?.name }] : []), ...(other && other.phone.slice(-10) !== String(patientTo ?? '').replace(/\D/g, '').slice(-10) ? [{ phone: other.phone, name: other.name ?? `${patient?.name ?? 'Patient'} (family)` }] : [])]
  for (const t of to) await queueWhatsApp({ to: t.phone, toName: t.name, text, templateKey: 'patient_bkash', requestId: r._id, patientId: r.patientId, initiatedBy: user.id, attachmentId: card._id, fileName: 'Unico-bKash-QR.jpg' })
  if (other && input.saveAsWhatsApp && patient && other.phone !== patient.whatsapp) {
    await Patient.updateOne({ _id: patient._id }, { $set: { whatsapp: other.phone } })
    await (await import('./patient-contact')).syncOpenVisitContact({ _id: patient._id, phone: patient.phone, whatsapp: other.phone }, patient)
    await audit(user, 'patient.update', 'patient', patient._id, { before: { whatsapp: patient.whatsapp ?? null }, after: { whatsapp: other.phone }, label: patient.name }, meta)
  }
  await audit(user, 'message.whatsapp_send', 'request', r._id, { after: { bkashQr: true, amount: due, invoices: list.map((x: any) => x.invoiceNo), to: to.map((t) => t.phone) }, label: r.requestNo }, meta)
  return { sent: to.length }
}

export async function sendInvoices(r: any, input: z.infer<typeof SendInvoicesInput>, user: SessionUser, meta: Meta) {
  if (!can(user, 'billing.invoice') || !can(user, 'messages.send')) throw forbidden()
  if (!(await canQueue())) throw bad('WhatsApp is not paired — pair it in Settings → WhatsApp to send files')
  const list = (r.billing?.invoices ?? []).filter((x: any) => input.invoiceIds.includes(String(x._id)))
  if (!list.length) throw bad('Pick at least one invoice')
  const noFile = list.filter((x: any) => !x.attachmentId)
  if (noFile.length) throw bad(`Upload the bill file for ${noFile.map((x: any) => x.invoiceNo).join(', ')} first`)
  const team = [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? []), r.transport?.driverId].filter(Boolean).map(String)
  const staffIds = input.staffIds.filter((id) => team.includes(id))
  const [patient, staff, base] = await Promise.all([
    input.patient ? Patient.findById(r.patientId).select('name phone whatsapp consent').lean<any>() : null,
    staffIds.length ? User.find({ _id: { $in: staffIds } }).select('name phone whatsapp').lean<any[]>() : [],
    templateVars(r),
  ])
  if (input.patient && patient?.consent?.whatsapp === false) throw bad('The patient opted out of WhatsApp')
  const { queueWhatsApp } = await import('../wa/service')
  const b = r.billing ?? {}
  let sent = 0
  for (const inv of list) {
    const vars = { ...base, invoiceNo: inv.invoiceNo, total: taka(inv.payable), paid: taka(inv.paid), due: taka(inv.due), date: fmtDate(inv.date) }
    const fileName = `Unico-Bill-${inv.invoiceNo}.pdf`
    if (input.patient && patient && (patient.whatsapp || patient.phone)) {
      const { text } = await renderTemplate('patient_bill', vars)
      await queueWhatsApp({ to: patient.whatsapp || patient.phone, toName: patient.name, text, templateKey: 'patient_bill', requestId: r._id, patientId: r.patientId, initiatedBy: user.id, attachmentId: inv.attachmentId, fileName })
      sent++
    }
    for (const s of staff) {
      if (!(s.whatsapp || s.phone)) continue
      const { text } = await renderTemplate('staff_bill', { ...vars, staffName: s.name })
      await queueWhatsApp({ to: s.whatsapp || s.phone, toName: s.name, text, templateKey: 'staff_bill', requestId: r._id, initiatedBy: user.id, attachmentId: inv.attachmentId, fileName })
      sent++
    }
  }
  await audit(user, 'message.whatsapp_send', 'request', r._id, { after: { invoices: list.map((x: any) => x.invoiceNo), patient: input.patient, staff: staffIds.length, sent, status: b.status }, label: r.requestNo }, meta)
  return { sent }
}
