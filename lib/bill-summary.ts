// The patient's bill as message text, in Bangla like every patient message (template variable {billSummary}, template
// "patient_bill_details"): each billed test / service with its price and the price before the discount crossed out
// (WhatsApp ~strikethrough~; e-mail shows it as <s>), মোট · ছাড় · প্রদেয়, পরিশোধিত · বাকি, then how to pay — bKash only
// when the sender picks it, otherwise "the staff collects cash at the visit". Before the hospital bill exists, the
// visit's tests with their catalogue prices and an estimated total. Test names stay as the bill writes them; digits
// stay English (matches the printed bill). Pure — used by templateVars() and the send routes.
import { date as fmtDate, taka } from './format'

/** Unico Hospitals PLC bKash merchant number (lib/services/billing.ts uses it for the QR card too). */
export const BKASH_NUMBER = '01805 955 105'

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export type BillSummary = { text: string; due: number; files: { attachmentId: string; fileName: string; invoiceNo: string }[] }

/** A bill line: "• TSH — ৳ 900 ~৳ 1,500~" — the same maths as the request page's billed list. */
function line(it: any) {
  const qty = n(it.qty) || 1
  const gross = it.rate != null ? n(it.rate) * qty : null
  const net = it.amount != null ? n(it.amount) : gross != null ? gross - n(it.discount) : null
  const name = `${it.name ?? 'Item'}${qty > 1 ? ` × ${qty}` : ''}`
  if (net == null) return `• ${name}`
  return `• ${name} — ${taka(net)}${n(it.discount) > 0 && gross != null && gross > net ? ` ${strike(taka(gross))}` : ''}`
}

/** WhatsApp strikethrough: ~text~ (no spaces just inside the tildes, so "৳ 1,400" works). */
const strike = (s: string) => `~${s.trim()}~`

/** `bkash`: add the bKash payment line (merchant number, bill no as reference); otherwise the staff collects cash. */
export function billSummary(r: any, opts: { bkash?: boolean } = {}): BillSummary {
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
      out.push([`বিল নং ${b.invoiceNo || ''}`.trim(), b.date && fmtDate(b.date)].filter(Boolean).join(' · '))
      for (const it of items) out.push(line(it))
      // the lines read from the bill can miss one: show the rest so the message adds up to the hospital's total
      const lineNet = lineGross - lineDisc
      if (items.length && bPayable - lineNet > 0.5) {
        const restGross = bTotal - lineGross
        const restNet = bPayable - lineNet
        out.push(`• অন্যান্য চার্জ — ${taka(restNet)}${restGross - restNet > 0.5 ? ` ${strike(taka(restGross))}` : ''}`)
      }
      if (bills.length > 1) out.push(`প্রদেয় ${taka(bPayable)} · পরিশোধিত ${taka(bPaid)} · বাকি ${taka(bDue)}`)
    }
    if (bills.length > 1) out.push('সব বিল মিলিয়ে:')
    out.push([`মোট ${taka(total)}`, discount > 0 && `ছাড় ${taka(discount)}`, `প্রদেয় ${taka(payable)}`].filter(Boolean).join(' · '))
    out.push(due > 0 ? `পরিশোধিত ${taka(paid)} · বাকি ${taka(due)}` : `পরিশোধিত ${taka(paid)} · কোনো বাকি নেই, ধন্যবাদ`)
    if (due > 0) {
      const ref = bills.filter((b) => n(b.due) > 0 || b.due == null).map((b) => b.invoiceNo).filter(Boolean).join(', ')
      out.push(
        opts.bkash
          ? `বিকাশে পরিশোধ: মার্চেন্ট নম্বর ${BKASH_NUMBER} (Unico Hospitals PLC)-এ Make Payment করুন${ref ? `, রেফারেন্স ${ref}` : ''}। এরপর TrxID এই হোয়াটসঅ্যাপে পাঠান।`
          : 'পরিশোধ: আমাদের স্টাফ ভিজিটের সময় নগদে বিল গ্রহণ করবেন।',
      )
    }
    return { text: out.join('\n'), due, files }
  }

  // no hospital bill yet: the visit's tests with their catalogue prices
  const priced: any[] = (r?.testItems ?? []).filter((t: any) => t?.name)
  const est = priced.reduce((a, t) => a + n(t.price), 0)
  const typed = n(r?.billing?.billAmount) || n(r?.billing?.estimatedFee)
  if (priced.length && est > 0) {
    const out = priced.map((t) => `• ${t.name}${t.price != null ? ` — ${taka(n(t.price))}` : ''}`)
    out.push(`আনুমানিক মোট ${taka(typed || est)} (চূড়ান্ত বিল হাসপাতাল থেকে দেওয়া হবে)`)
    return { text: out.join('\n'), due: 0, files }
  }
  if (typed > 0) return { text: `বিলের পরিমাণ ${taka(typed)} (চূড়ান্ত বিল হাসপাতাল থেকে দেওয়া হবে)`, due: 0, files }
  return { text: 'আপনার বিল তৈরি হচ্ছে — শিগগিরই পাঠানো হবে।', due: 0, files }
}
