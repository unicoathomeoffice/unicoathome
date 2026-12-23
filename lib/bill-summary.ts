// The patient's bill as plain message text (template variable {billSummary}, template "patient_bill_details"):
// each billed test / service with its price (and what it was before the discount), Total · Discount · Payable,
// Paid · Due, and a bKash line when something is due. Before the hospital bill exists, the visit's tests with their
// catalogue prices and an estimated total. Pure — used by templateVars() and the WhatsApp send route.
import { date as fmtDate, taka } from './format'

/** Unico Hospitals PLC bKash merchant number (lib/services/billing.ts uses it for the QR card too). */
export const BKASH_NUMBER = '01805 955 105'

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export type BillSummary = { text: string; due: number; files: { attachmentId: string; fileName: string; invoiceNo: string }[] }

/** A bill line: "• TSH — ৳ 900 (was ৳ 1,500)" — the same maths as the request page's billed list. */
function line(it: any) {
  const qty = n(it.qty) || 1
  const gross = it.rate != null ? n(it.rate) * qty : null
  const net = it.amount != null ? n(it.amount) : gross != null ? gross - n(it.discount) : null
  const name = `${it.name ?? 'Item'}${qty > 1 ? ` × ${qty}` : ''}`
  if (net == null) return `• ${name}`
  return `• ${name} — ${taka(net)}${n(it.discount) > 0 && gross != null && gross > net ? ` (was ${taka(gross)})` : ''}`
}

export function billSummary(r: any): BillSummary {
  const bills: any[] = (r?.billing?.invoices ?? []).filter((b: any) => !b.replacedBy)
  const files = bills.filter((b) => b.attachmentId).map((b) => ({ attachmentId: String(b.attachmentId), fileName: `Unico-Bill-${b.invoiceNo || 'visit'}.pdf`, invoiceNo: String(b.invoiceNo ?? '') }))

  if (bills.length) {
    const out: string[] = []
    let total = 0
    let discount = 0
    let payable = 0
    let paid = 0
    let due = 0
    for (const b of bills) {
      const items: any[] = b.items ?? []
      const lineGross = items.reduce((a, it) => a + (it.rate != null ? n(it.rate) * (n(it.qty) || 1) : n(it.amount)), 0)
      const lineDisc = items.reduce((a, it) => a + n(it.discount), 0)
      const bTotal = b.total != null ? n(b.total) : lineGross
      const bPayable = b.payable != null ? n(b.payable) : bTotal - (b.discount != null ? n(b.discount) : lineDisc)
      const bDisc = b.discount != null ? n(b.discount) : Math.max(0, bTotal - bPayable)
      const bPaid = n(b.paid)
      const bDue = b.due != null ? n(b.due) : Math.max(0, bPayable - bPaid)
      total += bTotal
      discount += bDisc
      payable += bPayable
      paid += bPaid
      due += bDue
      out.push([`Bill ${b.invoiceNo || ''}`.trim(), b.date && fmtDate(b.date)].filter(Boolean).join(' · '))
      for (const it of items) out.push(line(it))
      // the lines read from the bill can miss one: show the rest so the message adds up to the hospital's total
      const lineNet = lineGross - lineDisc
      if (items.length && bPayable - lineNet > 0.5) {
        const restGross = bTotal - lineGross
        const restNet = bPayable - lineNet
        out.push(`• Other charges — ${taka(restNet)}${restGross - restNet > 0.5 ? ` (was ${taka(restGross)})` : ''}`)
      }
      if (bills.length > 1) out.push(`Payable ${taka(bPayable)} · Paid ${taka(bPaid)} · Due ${taka(bDue)}`)
    }
    if (bills.length > 1) out.push('All bills:')
    out.push([`Total ${taka(total)}`, discount > 0 && `Discount ${taka(discount)}`, `Payable ${taka(payable)}`].filter(Boolean).join(' · '))
    out.push(due > 0 ? `Paid ${taka(paid)} · Due ${taka(due)}` : `Paid ${taka(paid)} · Nothing due, thank you`)
    if (due > 0) {
      const ref = bills.filter((b) => n(b.due) > 0 || b.due == null).map((b) => b.invoiceNo).filter(Boolean).join(', ')
      out.push(`Pay with bKash: Make Payment to merchant ${BKASH_NUMBER} (Unico Hospitals PLC)${ref ? `, reference ${ref}` : ''}. Then send the TrxID on this WhatsApp.`)
    }
    return { text: out.join('\n'), due, files }
  }

  // no hospital bill yet: the visit's tests with their catalogue prices
  const priced: any[] = (r?.testItems ?? []).filter((t: any) => t?.name)
  const est = priced.reduce((a, t) => a + n(t.price), 0)
  const typed = n(r?.billing?.billAmount) || n(r?.billing?.estimatedFee)
  if (priced.length && est > 0) {
    const out = priced.map((t) => `• ${t.name}${t.price != null ? ` — ${taka(n(t.price))}` : ''}`)
    out.push(`Estimated total ${taka(typed || est)} (the final bill comes from the hospital)`)
    return { text: out.join('\n'), due: 0, files }
  }
  if (typed > 0) return { text: `Bill amount ${taka(typed)} (the final bill comes from the hospital)`, due: 0, files }
  return { text: 'The bill is being prepared — we will send it to you soon.', due: 0, files }
}
