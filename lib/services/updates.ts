import 'server-only'
import { requestTests } from '../visit-details'
import { z } from 'zod'
import { HomecareRequest, Patient } from '../models'
import { TRANSPORT_MODE_LABEL, VITALS } from '../constants'
import { getSettings } from '../settings'
import { getTemplate, renderTemplate, stripRequestNo, waNumber } from '../messaging'
import { renderText } from '../templates'
import { canQueue } from '../wa/status'
import { addressLine, ageGender, clock, waOf, date as fmtDate, phone as fmtPhone, taka, time as fmtTime } from '../format'
import { bad } from '../api'
import { withPeople } from './requests'

// Short visit update, generated from what the team recorded (times, vitals, checklist, meds, bill) — no typing.
// Sent automatically on WhatsApp when the team is back at the hospital (or at completion when there is no return
// trip), and on demand from the request page. Template 'visit_update' wraps the generated {summary}.

const fmtV = (k: string, v: number) => (k === 'tempC' ? `${v}°C` : k === 'spo2' ? `${v}%` : String(v))
const LABEL: Record<string, string> = { bpSys: 'BP', pulse: 'Pulse', tempC: 'Temp', spo2: 'SpO₂', rbs: 'RBS', painScore: 'Pain', weightKg: 'Wt' }

/** Plain-text summary of one visit (WhatsApp-friendly, one fact per line, lines without data left out). */
export async function buildVisitUpdate(requestId: unknown, opts: { forPatient?: boolean } = {}) {
  const r = await HomecareRequest.findById(requestId).lean<any>()
  if (!r) throw bad('Request not found')
  await withPeople([r])
  const t = r.timeline ?? {}
  const v = r.visit ?? {}
  const vit = v.vitals ?? {}
  const lines: string[] = []
  const services = (r.services ?? []).map((s: any) => s.name).join(', ')
  // the patient's version is in Bangla like every patient message; the team's stays English
  const L = (en: string, bn: string) => (opts.forPatient ? bn : en)
  if (opts.forPatient) {
    lines.push('সম্মানিত স্যার/ম্যাডাম, আজকের হোম ভিজিটের সারসংক্ষেপ নিচে দেওয়া হলো।')
  } else {
    lines.push(`${['COMPLETED', 'CLOSED'].includes(r.status) ? '✅' : 'ℹ️'} ${services}`)
    const tests = requestTests(r)
    if (tests.length) lines.push(`Tests: ${tests.join(', ')}`)
    lines.push(`Patient: ${r.patientSnapshot?.name}${r.patientSnapshot?.uhid ? ` · UHID ${r.patientSnapshot.uhid}` : ''}${r.patientSnapshot?.ageYears != null ? ` (${ageGender(r.patientSnapshot.ageYears, r.patientSnapshot.gender)})` : ''}${r.patientSnapshot?.area ? ` · ${r.patientSnapshot.area}` : ''}`)
  }
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean)
  if (team.length) lines.push(`${L('Team', 'দেখেছেন')}: ${team.map((p: any) => `${p.name}${p.designation ? ` (${p.designation})` : ''}`).join(', ')}`)

  if (!opts.forPatient) {
    const times: string[] = []
    if (t.enRouteAt) times.push(`Left ${fmtTime(t.enRouteAt)}`)
    if (t.checkInAt) times.push(`Arrived ${fmtTime(t.checkInAt)}${v.lateMin > 0 ? ` (+${v.lateMin} min late)` : ''}`)
    if (t.checkInAt && t.checkOutAt) times.push(`Visit ${fmtTime(t.checkInAt)}–${fmtTime(t.checkOutAt)} (${v.durationMin ?? 0} min)`)
    if (r.returnTrip?.reachedAt) times.push(`Back ${fmtTime(r.returnTrip.reachedAt)}`)
    if (times.length) lines.push(times.join(' · '))
    if (t.enRouteAt && r.returnTrip?.reachedAt) lines.push(`Total time out: ${Math.round((+new Date(r.returnTrip.reachedAt) - +new Date(t.enRouteAt)) / 60000)} min`)
  } else if (t.checkInAt) {
    lines.push(`তারিখ: ${fmtDate(t.checkInAt)} · ${fmtTime(t.checkInAt)}${t.checkOutAt ? `–${fmtTime(t.checkOutAt)}` : ''}`)
  }

  // vitals: BP as one value, out-of-range values marked
  const vs: string[] = []
  const flag = (k: string, val: number) => {
    const d = VITALS.find((x) => x.key === k)
    return d && (val < d.min || val > d.max) ? ' ⚠' : ''
  }
  if (vit.bpSys != null && vit.bpDia != null) vs.push(`BP ${vit.bpSys}/${vit.bpDia}${flag('bpSys', vit.bpSys) || flag('bpDia', vit.bpDia)}`)
  for (const k of ['pulse', 'spo2', 'tempC', 'rbs', 'painScore'] as const) if (vit[k] != null) vs.push(`${LABEL[k]} ${fmtV(k, vit[k])}${opts.forPatient ? '' : flag(k, vit[k])}`)
  if (vs.length) lines.push(`${L('Vitals', 'ভাইটালস')}: ${vs.join(' · ')}`)

  if (!opts.forPatient) {
    const ck = v.checklist ?? []
    if (ck.length) lines.push(`Checklist ${ck.filter((c: any) => c.done).length}/${ck.length}`)
  }
  const meds = (v.medications ?? []).map((m: any) => [m.drug, m.dose].filter(Boolean).join(' ')).filter(Boolean)
  if (meds.length) lines.push(`${L('Meds given', 'দেওয়া ওষুধ')}: ${meds.join(', ')}`)
  if (r.tests?.length) lines.push(`${L('Tests', 'টেস্ট')}: ${r.tests.join(', ')}`)
  const note = opts.forPatient ? v.remarks : v.notes?.clinical || v.remarks
  if (note) lines.push(`${L('Note', 'পরামর্শ')}: ${String(note).slice(0, 200)}`)

  if (!opts.forPatient) {
    const b = r.billing ?? {}
    // the real bill only (H360 invoice or typed in at the visit); never an estimate
    const amount = b.invoiceAmount ?? b.billAmount
    if (amount != null) lines.push(`Bill: ${taka(amount)}${b.status ? ` · ${b.status === 'PARTIAL' ? 'Partially paid' : b.status[0] + b.status.slice(1).toLowerCase()}` : ''}${b.invoiceNo ? ` (#${b.invoiceNo})` : ''}`)
  }
  // next visit from the same care plan, if one is booked
  const next = await HomecareRequest.findOne({ patientId: r.patientId, _id: { $ne: r._id }, deletedAt: null, status: { $nin: ['CANCELLED', 'COMPLETED', 'CLOSED'] }, scheduledAt: { $gt: new Date() } })
    .sort({ scheduledAt: 1 })
    .select('scheduledAt services')
    .lean<any>()
  if (next) lines.push(`${L('Next', 'পরবর্তী ভিজিট')}: ${(next.services ?? []).map((s: any) => s.name).join(', ')} ${fmtDate(next.scheduledAt)} ${fmtTime(next.scheduledAt)}`)
  return { r, text: lines.join('\n') }
}

const GROUP_HEADLINE: Record<string, string> = {
  NEW: 'New home visit request',
  VERIFIED: 'New home visit request',
  CONFIRMED: 'Visit confirmed',
  ASSIGNED: 'Team assigned',
  ACCEPTED: 'Team assigned',
  EN_ROUTE: 'Team on the way',
  IN_PROGRESS: 'Visit in progress',
  COMPLETED: 'Visit completed',
  CLOSED: 'Visit completed',
  CANCELLED: 'Visit cancelled',
}

/**
 * The "group message": a tidy update about one request for the team's WhatsApp group — copied (or opened in
 * WhatsApp) by a person; never sent automatically. Template 'group_message'; lines without data are left out and
 * the HC number is never in it.
 */
export async function buildGroupMessage(requestId: unknown) {
  const r = await HomecareRequest.findById(requestId).lean<any>()
  if (!r) throw bad('Request not found')
  await withPeople([r])
  const ps = r.patientSnapshot ?? {}
  // filled here (not templateVars): that one also makes short links, which this message does not use
  const pt = r.patientId ? await Patient.findById(r.patientId).select('uhid phone altPhone guardian address').lean<any>() : null
  const uhid = String(ps.uhid || pt?.uhid || '').trim()
  // the patient's mobile (+ the alternate number, if any) — the team calls before leaving
  const phones = [...new Set([ps.phone || pt?.phone, pt?.altPhone].filter(Boolean).map((p: string) => fmtPhone(p)))]
  // guardian / emergency contact from the patient's profile; else the relative who booked this visit
  const rq = r.requester?.type === 'RELATIVE' ? r.requester : null
  const g = pt?.guardian?.phone ? pt.guardian : rq?.phone ? rq : null
  const gName = g && g.name && !/^emergency contact$/i.test(g.name) ? g.name : ''
  const gPhone = g?.phone ? fmtPhone(g.phone) : ''
  const guardian = gPhone && !phones.includes(gPhone) ? [gName && `${gName}${g.relation ? ` (${g.relation})` : ''}`, gPhone].filter(Boolean).join(' · ') : ''
  const base = {
    patientName: ps.name,
    uhid,
    uhidTag: uhid ? ` · UHID ${uhid}` : '',
    tests: requestTests(r).join(', '),
    serviceType: (r.services ?? []).map((x: any) => x.name).join(', '),
    date: r.scheduledAt ? fmtDate(r.scheduledAt) : r.preferred?.date ?? '',
    slot: clock(r.slot ?? r.preferred?.slot) || (r.scheduledAt ? fmtTime(r.scheduledAt) : ''),
    address: addressLine(ps.address, pt?.address),
    priority: r.priority ? r.priority[0] + String(r.priority).slice(1).toLowerCase() : '',
  }
  // each member with designation and mobile, so the group can call them: "Name (Physiotherapist) · +880 1XXX-XXXXXX"
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => [`${p.name}${p.designation ? ` (${p.designation})` : ''}`, p.phone ? fmtPhone(p.phone) : ''].filter(Boolean).join(' · '))
  // the time slot: the slot picked in the form as it is; only a start time → start – end from the planned visit length
  const rawSlot = String(r.slot ?? r.preferred?.slot ?? '')
  const start = r.scheduledAt ? new Date(r.scheduledAt) : null
  const slot = /\d\s*[–-]\s*\d/.test(rawSlot) ? clock(rawSlot) : start ? `${fmtTime(start)} – ${fmtTime(new Date(start.getTime() + (Number(r.expectedDurationMin) || 45) * 60_000))}` : clock(rawSlot)
  const tr = r.transport ?? {}
  const transport =
    tr.mode === 'UNICO_CAR' || (tr.needed && !tr.mode)
      ? ['Unico car', tr.pickupAt && tr.timesSetAt ? `pick-up ${fmtTime(tr.pickupAt)}` : tr.needed && !tr.mode ? 'requested' : '', r.vehicle?.name, r.driver?.name ? `driver ${r.driver.name}` : ''].filter(Boolean).join(' · ')
      : tr.mode
        ? (TRANSPORT_MODE_LABEL as Record<string, string>)[tr.mode] ?? tr.mode
        : 'Own / not needed'
  let headline = GROUP_HEADLINE[r.status] ?? 'Home visit update'
  if (r.status === 'CANCELLED' && r.cancellation?.reason) headline += ` (${r.cancellation.reason})`
  const vars: Record<string, unknown> = {
    ...base,
    headline,
    ageSex: [ps.ageYears != null ? `${ps.ageYears} y` : '', ps.gender ?? ''].filter(Boolean).join(' · '),
    area: ps.area ?? '',
    patientPhone: phones.join(' / '),
    guardian,
    // one member on the Team line; more → one per line below it
    team: team.join('\n') || (['NEW', 'VERIFIED', 'CONFIRMED'].includes(r.status) ? 'Not assigned yet' : ''),
    transport,
    // ROUTINE is the norm — only urgent / emergency get a line
    priority: r.priority && r.priority !== 'ROUTINE' ? base.priority : '',
    notes: r.clinical?.complaint || r.assignment?.instructions || '',
    slot: slot || 'any time',
  }
  // a visit of a repeating schedule: the plan, "Visit 2 of 4" and the next visit; the schedule's own text when it has one
  const series = r.carePlanId ? await (await import('./schedules')).seriesInfo(r.carePlanId, r._id) : null
  if (series) Object.assign(vars, { schedule: series.schedule, visitOf: series.visitOf, nextVisit: series.nextVisit })
  const tplBody = (await getTemplate('group_message')).body
  const body = series?.groupText ? series.groupText : series ? withSeriesLines(tplBody) : tplBody
  const text = renderText(body, vars)
  const out = text
    .split('\n')
    // a placeholder left unfilled, or a "*Label:*" with nothing (or only "—") after it → the line goes
    .filter((line) => !/\{\w+\}/.test(line) && !/^\s*\*?[^*:\n]+:\*?\s*(—)?\s*$/.test(line))
    .join('\n')
  // the status line ("*Status:* Team assigned") — the sender may untick it; only offered when it is its own line
  const statusTpl = body.split('\n').find((l) => l.includes('{headline}') && /status/i.test(l))
  const status = statusTpl ? renderText(statusTpl, vars).trim() : ''
  // optional ready lines the sender can tick under the message (Settings → Message types → Group message)
  const lines = ((await getSettings()).groupMessage?.lines ?? [])
    .filter((l) => l.active !== false && l.text?.trim())
    .map((l) => ({ id: l.id, label: l.label || l.text.slice(0, 24), text: stripRequestNo(renderText(l.text, { ...vars, team: team.join(', ') })) }))
    .filter((l) => l.text && !/\{\w+\}/.test(l.text))
  return { text: stripRequestNo(out), status: status && out.includes(status) ? status : '', lines }
}

/** The standard group message with the schedule lines after its date line (unless it already names {schedule}). */
export const SERIES_LINES = '*Schedule:* {schedule}\n*Visit:* {visitOf}\n*Next visit:* {nextVisit}'
export function withSeriesLines(body: string) {
  if (body.includes('{schedule}')) return body
  const lines = body.split('\n')
  const i = lines.findIndex((l) => l.includes('{date}'))
  if (i < 0) return `${body.trimEnd()}\n\n${SERIES_LINES}`
  lines.splice(i + 1, 0, SERIES_LINES)
  return lines.join('\n')
}

type Recipient = { name: string; phone: string; kind: 'hod' | 'extra' | 'staff' | 'patient' }

/** Who gets the automatic update: HODs of the visit's service categories + the extra numbers (+ the patient). */
async function defaultRecipients(r: any): Promise<Recipient[]> {
  const s = await getSettings()
  const cfg = s.visitUpdates
  const out: Recipient[] = []
  if (cfg.toHods) {
    const { hodRecipients } = await import('./hod')
    for (const c of await hodRecipients(r)) out.push({ name: `${c.name} (${c.designation})`, phone: c.phone, kind: 'hod' })
  }
  for (const e of cfg.extra ?? []) out.push({ name: e.name, phone: e.phone, kind: 'extra' })
  return out
}

/**
 * Send the update. 'auto' (back at hospital / completion): once per visit, to the configured recipients.
 * 'manual' (request page): to the chosen recipients, any number of times.
 */
export async function sendVisitUpdate(requestId: unknown, mode: 'auto' | 'manual', pick?: { hods?: boolean; extra?: boolean; staff?: boolean; patient?: boolean }, initiatedBy?: string) {
  const s = await getSettings()
  if (mode === 'auto') {
    if (!s.visitUpdates.enabled) return { sent: 0 }
    // claim the one automatic send atomically (two triggers can race: geofence ping + button)
    const claimed = await HomecareRequest.updateOne({ _id: requestId, 'visit.updateSentAt': null }, { $set: { 'visit.updateSentAt': new Date() } })
    if (!claimed.modifiedCount) return { sent: 0 }
  }
  if (!(await canQueue())) {
    if (mode === 'manual') throw bad('WhatsApp is not paired — pair it in Settings → WhatsApp first')
    return { sent: 0 }
  }
  const { r, text: summary } = await buildVisitUpdate(requestId)
  const all = await defaultRecipients(r)
  const to: Recipient[] =
    mode === 'auto'
      ? all
      : [
          ...(pick?.hods ? all.filter((x) => x.kind === 'hod') : []),
          ...(pick?.extra ? all.filter((x) => x.kind === 'extra') : []),
          ...(pick?.staff ? [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter((p: any) => waOf(p)).map((p: any) => ({ name: p.name, phone: waOf(p)!, kind: 'staff' as const })) : []),
        ]
  const { queueWhatsApp } = await import('../wa/service')
  const seen = new Set<string>()
  let sent = 0
  const vars = { requestNo: r.requestNo, patientName: r.patientSnapshot?.name, summary }
  for (const x of to) {
    const n = waNumber(x.phone)
    if (!n || seen.has(n)) continue
    seen.add(n)
    const { text } = await renderTemplate('visit_update', vars)
    await queueWhatsApp({ to: x.phone, toName: x.name, text, templateKey: 'visit_update', requestId: r._id, initiatedBy })
    sent++
  }
  const toPatient = mode === 'auto' ? s.visitUpdates.toPatient : !!pick?.patient
  if (toPatient) {
    const p = await Patient.findById(r.patientId).select('name phone whatsapp consent').lean<any>()
    if (p && p.consent?.whatsapp !== false && (p.whatsapp || p.phone)) {
      const { text: patientSummary } = await buildVisitUpdate(requestId, { forPatient: true })
      const { text } = await renderTemplate('patient_visit_summary', { ...vars, summary: patientSummary, hospitalPhone: s.general.hospitalPhone })
      await queueWhatsApp({ to: p.whatsapp || p.phone, toName: p.name, text, templateKey: 'patient_visit_summary', requestId: r._id, patientId: r.patientId, initiatedBy })
      sent++
    }
  }
  return { sent }
}

export const SendUpdateInput = z.object({ hods: z.boolean().optional(), extra: z.boolean().optional(), staff: z.boolean().optional(), patient: z.boolean().optional() })
