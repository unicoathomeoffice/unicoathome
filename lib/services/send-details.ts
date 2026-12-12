import 'server-only'
import { z } from 'zod'
import { Attachment, HomecareRequest, Patient } from '../models'
import { can, TRANSPORT_MODE_LABEL } from '../constants'
import { audit } from '../audit'
import { bad, forbidden } from '../api'
import { addressLine, ageGender, clock, waOf, date as fmtDate, phone as fmtPhone, taka, time as fmtTime } from '../format'
import { requestTests } from '../visit-details'
import { withPeople } from './requests'
import type { SessionUser } from '../auth'

type Meta = Parameters<typeof audit>[5]

// Request page → Assignment → Staff links → "Send details": one team member gets the visit's details on WhatsApp — the
// blocks the sender ticks (visit, team, transport, bill, their bag & checklist link) plus the request's files they pick
// (H360 bill copy, prescription, report…), each file as its own WhatsApp. Everything waits in the Outbox for approval
// like every other WhatsApp; the request number never goes in (queueWhatsApp strips it).

/** Put in the text where the staff link goes; replaced with the person's link when sent (so opening the panel makes no link). */
export const LINK_TOKEN = '{staffLink}'

export const DETAIL_BLOCKS = [
  { key: 'visit', label: 'Visit & patient', sub: 'Patient, phone, address, map, date & time, service, tests' },
  { key: 'notes', label: 'Clinical notes', sub: 'Instructions, complaint, allergies' },
  { key: 'team', label: 'Staff information', sub: 'Everyone on the team with designation, employee ID and phone' },
  { key: 'transport', label: 'Transport', sub: 'Unico car, pick-up time, vehicle and driver' },
  { key: 'tubes', label: 'Tubes to bring', sub: 'Coloured sample tubes for the tests, in the order of draw' },
  { key: 'bill', label: 'Bill', sub: 'Fee, paid and due, H360 bill number' },
  { key: 'link', label: 'Bag & checklist link', sub: 'Their no-login link for this visit' },
] as const
export type BlockKey = (typeof DETAIL_BLOCKS)[number]['key']

const team = (r: any) => [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].filter(Boolean).map(String)
const join = (lines: (string | false | null | undefined)[]) => lines.filter(Boolean).join('\n')

/** The person, the text of every block, and the files of the request — for the Send details panel. */
export async function detailsFor(r0: any, userId: string, user: SessionUser) {
  if (!can(user, 'requests.manage') && !can(user, 'requests.assign')) throw forbidden()
  if (!team(r0).includes(userId)) throw bad('Only people on the care team')
  const r: any = typeof r0.toObject === 'function' ? r0.toObject() : { ...r0 }
  await withPeople([r])
  const members = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean)
  const to = members.find((m: any) => m.id === userId)
  const [pt, files] = await Promise.all([
    r.patientId ? Patient.findById(r.patientId).select('uhid phone altPhone address allergies guardian').lean<any>() : null,
    Attachment.find({ requestId: r._id, deletedAt: null, pending: null, kind: { $nin: ['AVATAR', 'SIGNATURE'] } })
      .select('kind filename mime size caption createdAt')
      .sort({ createdAt: -1 })
      .limit(40)
      .lean<any[]>(),
  ])
  const ps = r.patientSnapshot ?? {}
  const uhid = String(ps.uhid || pt?.uhid || '').trim()
  const phones = [...new Set([ps.phone || pt?.phone, pt?.altPhone].filter(Boolean).map((p: string) => fmtPhone(p)))]
  const a = pt?.address ?? {}
  const start = r.scheduledAt ? new Date(r.scheduledAt) : null
  const raw = String(r.slot ?? r.preferred?.slot ?? '')
  const slot = /\d\s*[–-]\s*\d/.test(raw) ? clock(raw) : start ? `${fmtTime(start)} – ${fmtTime(new Date(start.getTime() + (Number(r.expectedDurationMin) || 45) * 60_000))}` : clock(raw)
  const tests = requestTests(r).join(', ')
  const allergies = (r.clinical?.allergies?.length ? r.clinical.allergies : pt?.allergies ?? []).join(', ')
  const tr = r.transport ?? {}
  const car = tr.mode === 'UNICO_CAR' || (tr.needed && !tr.mode)
  const b = r.billing ?? {}
  // the hospital bills (Invoice tab) win over the amount typed at check-out — as on the request page
  const bills = ((b.invoices ?? []) as any[]).filter((x) => !x.replacedBy)
  const sum = (k: string) => bills.reduce((s, x) => s + (Number(x[k]) || 0), 0)
  const fee = bills.length ? sum('payable') : b.billAmount ?? b.estimatedFee
  const status = b.status === 'PAID' ? 'paid' : b.status === 'PARTIAL' ? 'partly paid' : b.status === 'WAIVED' ? 'waived' : b.status === 'DUE' ? 'due' : ''

  const tubeInfo = await (await import('./tubes')).tubesForRequest(r).catch(() => null)
  const tubeText = tubeInfo && (tubeInfo.needs.length || tubeInfo.unknown.length) ? `*Tubes to bring:*\n${(await import('../tubes')).tubeLines(tubeInfo.needs, tubeInfo.unknown).join('\n')}` : ''
  const blocks: Record<BlockKey, string> = {
    visit: join([
      '*Home visit details*',
      `*Patient:* ${ps.name ?? ''}${uhid ? ` · UHID ${uhid}` : ''}`,
      ageGender(ps.ageYears, ps.gender) && `*Age / Sex:* ${ageGender(ps.ageYears, ps.gender)}`,
      phones.length && `*Phone:* ${phones.join(' · ')}`,
      `*Address:* ${addressLine(ps.address, a) || ps.area || ''}`,
      a.landmark && `*Landmark:* ${a.landmark}`,
      a.lat != null && a.lng != null && `*Map:* https://www.google.com/maps?q=${a.lat},${a.lng}`,
      `*Date & time:* ${[start ? fmtDate(start) : r.preferred?.date, slot].filter(Boolean).join(' · ')}`,
      `*Service:* ${(r.services ?? []).map((x: any) => x.name).join(', ')}`,
      tests && `*Tests:* ${tests}`,
    ]),
    notes: join([
      r.assignment?.instructions && `*Instructions:* ${r.assignment.instructions}`,
      r.clinical?.complaint && `*Complaint:* ${r.clinical.complaint}`,
      `*Allergies:* ${allergies || 'None known'}`,
    ]),
    team: join([
      '*Team:*',
      ...members.map((m: any, i: number) => `${i + 1}. ${m.name}${m.designation ? ` (${m.designation})` : ''}${m.employeeId ? ` · ID ${m.employeeId}` : ''}${m.phone ? ` · ${fmtPhone(m.phone)}` : ''}`),
    ]),
    transport: car
      ? join([
          `*Transport:* Unico car${tr.status === 'REQUESTED' && !r.vehicle ? ' (requested)' : ''}`,
          tr.pickupAt && `*Pick-up:* ${fmtTime(tr.pickupAt)}${tr.returnAt ? ` · return ${fmtTime(tr.returnAt)}` : ''}`,
          r.vehicle && `*Vehicle:* ${[r.vehicle.name, r.vehicle.plate].filter(Boolean).join(' · ')}`,
          r.driver && `*Driver:* ${r.driver.name}${r.driver.phone ? ` · ${fmtPhone(r.driver.phone)}` : ''}`,
        ])
      : `*Transport:* ${tr.mode ? ((TRANSPORT_MODE_LABEL as Record<string, string>)[tr.mode] ?? tr.mode) : 'Own / not needed'}`,
    bill: join([
      fee != null && `*Fee:* ${taka(fee)}${status ? ` (${status})` : ''}`,
      bills.length > 0 && `*Paid:* ${taka(sum('paid'))} · *Due:* ${taka(sum('due'))}`,
      bills.length > 0 && `*H360 bill no.:* ${bills.map((x: any) => x.invoiceNo).filter(Boolean).join(', ')}`,
    ]) || '*Bill:* not made yet',
    tubes: tubeText,
    link: `*Your bag & checklist (no login):* ${LINK_TOKEN}`,
  }
  return {
    to: to ? { id: to.id, name: to.name, designation: to.designation ?? '', phone: waOf(to) ? fmtPhone(waOf(to)) : '' } : null,
    blocks,
    list: DETAIL_BLOCKS.map((x) => ({ ...x })),
    files: files.map((f) => ({ id: String(f._id), kind: f.kind ?? 'OTHER', name: f.caption || f.filename || 'File', filename: f.filename ?? '', mime: f.mime ?? '', size: f.size ?? 0, at: f.createdAt })),
  }
}

export const SendDetailsInput = z.object({
  userId: z.string().regex(/^[a-f0-9]{24}$/i),
  text: z.string().trim().min(3, 'Write the message').max(3500),
  attachmentIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(10).default([]),
})

export async function sendDetails(r: any, input: z.infer<typeof SendDetailsInput>, user: SessionUser, meta: Meta) {
  if (!can(user, 'requests.manage') && !can(user, 'requests.assign')) throw forbidden()
  if (!team(r).includes(input.userId)) throw bad('Only people on the care team')
  if (['CANCELLED'].includes(r.status)) throw bad('This visit is cancelled')
  const rr: any = typeof r.toObject === 'function' ? r.toObject() : { ...r }
  await withPeople([rr])
  const p = [rr.primaryStaff, ...(rr.secondaryStaff ?? [])].find((m: any) => m?.id === input.userId)
  const waTo = waOf(p) // their WhatsApp number when it differs from the phone
  if (!waTo) throw bad(`${p?.name ?? 'This person'} has no mobile number — add it on their staff profile`)
  const files = input.attachmentIds.length
    ? await Attachment.find({ _id: { $in: input.attachmentIds }, requestId: r._id, deletedAt: null }).select('filename caption kind').lean<any[]>()
    : []
  if (files.length !== input.attachmentIds.length) throw bad('A file was not found on this request')
  let text = input.text
  if (text.includes(LINK_TOKEN)) {
    if (['CLOSED'].includes(r.status)) text = text.replaceAll(LINK_TOKEN, '(visit closed)')
    else {
      const { staffLinkFor } = await import('./staff-links')
      text = text.replaceAll(LINK_TOKEN, await staffLinkFor(r, input.userId, user.id))
    }
  }
  const { queueWhatsApp } = await import('../wa/service')
  const toName = `${p.name}${p.designation ? ` (${p.designation})` : ''}`
  const logs = [await queueWhatsApp({ to: waTo, toName, text, templateKey: 'staff_details', requestId: r._id, initiatedBy: user.id })]
  // each file as its own WhatsApp, after the text
  for (const f of files)
    logs.push(await queueWhatsApp({ to: waTo, toName, text: f.caption || f.filename || 'File', templateKey: 'staff_details_file', requestId: r._id, initiatedBy: user.id, attachmentId: f._id, fileName: f.filename }))
  await audit(user, 'request.send_details', 'request', r._id, { after: { to: toName, files: files.map((f) => f.filename || f.kind), chars: text.length }, label: r.requestNo }, meta)
  const pending = logs.filter((l: any) => l.status === 'PENDING').length
  const skipped = logs.find((l: any) => l.status === 'SKIPPED')
  return { queued: logs.length, pending, skipped: skipped ? (skipped as any).error ?? 'Not sent' : null }
}
