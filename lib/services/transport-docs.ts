import 'server-only'
import { Department, Designation, HomecareRequest, Patient, User, Vehicle } from '../models'
import { getSettings } from '../settings'
import { picked, queueEmail, waNumber, type NotifyOnly } from '../messaging'
import { canQueue } from '../wa/status'
import { readFile, storeFile } from '../files'
import { fillRequisition } from '../forms/requisition'
import { makeGatePass } from '../forms/gatepass'
import { date as fmtDate, dateTime, isoDay, phone as fmtPhone, time as fmtTime, waOf } from '../format'
import { withPeople } from './requests'

// Unico car paperwork. Once the care team is assigned (so Section A names who travels) the hospital's Vehicle
// Requisition Form (Annex-3) is filled and sent on WhatsApp to the on-call security supervisor. When the transport
// section allots a car, Section B is added. A gate pass is made and sent to the supervisor only when it is switched on
// (transportDocs.gatePass, off by default). The driver never gets
// a gate pass — only the trip details as text (patient, phone, address). `only`: the people ticked in "Notify on
// WhatsApp" (unset = everyone the settings name).
// E-signatures are stamped only for the person who did that step (and the approver only if they allowed it).

type Sign = { data: Buffer; mime: string } | null

async function signatureOf(userId: unknown): Promise<Sign> {
  if (!userId) return null
  const u = await User.findById(userId).select('signatureId').lean<any>()
  if (!u?.signatureId) return null
  const f = await readFile(u.signatureId)
  return f ? { data: f.data, mime: f.mime } : null
}

async function person(userId: unknown) {
  if (!userId) return null
  const u = await User.findById(userId).select('name employeeId designationId departmentId phone whatsapp').lean<any>()
  if (!u) return null
  const [d, dep] = await Promise.all([
    u.designationId ? Designation.findById(u.designationId).select('title departmentId').lean<any>() : null,
    u.departmentId ? Department.findById(u.departmentId).select('name').lean<any>() : null,
  ])
  const dept = dep ?? (d?.departmentId ? await Department.findById(d.departmentId).select('name').lean<any>() : null)
  return { id: String(u._id), name: u.name as string, employeeId: u.employeeId as string, designation: d?.title as string | undefined, department: dept?.name as string | undefined, phone: (u.whatsapp || u.phone) as string | undefined }
}

const hm = (d?: Date | null) => (d ? fmtTime(d) : '')
const inShift = (from: string, to: string, at: Date) => {
  if (!from || !to) return true
  const t = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).format(at)
  return from <= to ? t >= from && t < to : t >= from || t < to // night shift crosses midnight
}

/**
 * The driver's trip message (text only — the gate pass file is for security, never the driver): where to go and whom to call — patient, age, phone, address (with the map pin when
 * the address has one) and the care team travelling. No request number (WhatsApp rule); empty lines are left out.
 */
export async function driverTripText(r: any, o: { when: string; plate?: string; address: string; patient: any; team: any[] }) {
  const ps = r.patientSnapshot ?? {}
  const a = o.patient?.address ?? {}
  const who = (x: any) => [x?.ageYears != null ? `${x.ageYears} y` : '', x?.gender ?? ''].filter(Boolean).join(' · ')
  const tel = (x?: string | null) => (x ? fmtPhone(x) : '')
  // one car for a household: the other patients of the trip, each with a number to call
  const others = r.household?.key
    ? await HomecareRequest.find({ 'household.key': r.household.key, _id: { $ne: r._id }, deletedAt: null, status: { $ne: 'CANCELLED' } }).select('patientSnapshot').sort({ createdAt: 1 }).lean<any[]>()
    : []
  // house / flat / road / area, each part once (the saved address often repeats the house or the area)
  const place: string[] = []
  for (const part of `${o.address},${ps.area ?? ''}`.split(',').map((x) => x.trim()).filter(Boolean)) if (!place.some((x) => x.toLowerCase() === part.toLowerCase())) place.push(part)
  const lines = [
    '*Unico @ Home trip*',
    `*Trip:* ${o.when}`,
    o.plate ? `*Vehicle:* ${o.plate}` : '',
    '',
    `*Patient:* ${ps.name ?? ''}`,
    who(ps) ? `*Age / Sex:* ${who(ps)}` : '',
    tel(ps.phone || o.patient?.phone) ? `*Phone:* ${tel(ps.phone || o.patient?.phone)}` : '',
    place.length ? `*Address:* ${place.join(', ')}` : '',
    a.landmark && !place.some((x) => x.toLowerCase() === String(a.landmark).trim().toLowerCase()) ? `*Landmark:* ${a.landmark}` : '',
    a.lat != null && a.lng != null ? `*Map:* https://www.google.com/maps?q=${a.lat},${a.lng}` : '',
    ...others.map((m) => `*Also on this trip:* ${[m.patientSnapshot?.name, who(m.patientSnapshot), tel(m.patientSnapshot?.phone)].filter(Boolean).join(' · ')}`),
    '',
    o.team.length ? `*Team:* ${o.team.map((p: any) => [`${p.name}${p.designation ? ` (${p.designation})` : ''}`, tel(p.phone)].filter(Boolean).join(' · ')).join(' ; ')}` : '',
  ]
  // no two empty lines in a row, none at the ends
  return lines.filter((l, i) => l || (i > 0 && lines[i - 1])).join('\n').trim()
}

/** The security supervisors on call right now (all active ones when nobody's shift matches). */
export async function onCallSupervisors(at = new Date()) {
  const list = (await getSettings()).transportDocs.supervisors.filter((s) => s.active && waNumber(s.phone))
  const now = list.filter((s) => inShift(s.from, s.to, at))
  return now.length ? now : list
}

/** Build the requisition (and gate pass once a car is allotted), store them on the request and send them. */
export async function sendTransportDocs(requestId: unknown, stage: 'requested' | 'updated' | 'allotted', initiatedBy?: string, only?: NotifyOnly) {
  const s = await getSettings()
  const cfg = s.transportDocs
  const r = await HomecareRequest.findById(requestId).lean<any>()
  if (!r || !r.transport?.needed || r.status === 'CANCELLED') return { sent: 0 }
  if (r.transport.mode && r.transport.mode !== 'UNICO_CAR') return { sent: 0 } // own transport: no car paperwork
  // Sent by hand before the team is assigned, Section A names whoever asked for the car; assigning the team sends an
  // UPDATED form naming them. (The automatic send still waits for the assignment and for admin-set times, in carRequested.)
  // household: one car for the whole trip — only one visit (the lead) makes the requisition, naming every patient
  const hh = await import('./household')
  if (!(await hh.carriesCar(r))) return { sent: 0, skipped: 'household: the car goes with the lead visit' }
  const hhPurpose = await hh.householdPurpose(r)
  await withPeople([r])
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean)
  const [requester, allotter, patient, vehicle] = await Promise.all([
    person(r.transport.requestedBy ?? r.createdBy),
    person(r.transport.assignedBy),
    Patient.findById(r.patientId).select('address phone').lean<any>(),
    r.transport.vehicleId ? Vehicle.findById(r.transport.vehicleId).lean<any>() : null,
  ])
  const approver = cfg.approverId ? await User.findById(cfg.approverId).select('autoSignApprover').lean<any>() : null
  // Section A names the primary assigned staff (who travels); before assignment, the person who sent it by hand (with
  // the designation they chose, e.g. Home Care Coordinator), else whoever asked for the car.
  // Their e-signature is only stamped when they asked for the car themselves (signatures are for own actions).
  const as = !r.primaryStaff && r.transport.requestedAs?.name ? r.transport.requestedAs : null
  const lead = r.primaryStaff ?? (as && requester ? { ...requester, name: as.name, designation: as.designation || requester.designation, department: as.designation ? 'Home Care' : requester.department } : requester)
  const [requesterSign, headSign, allotterSign] = await Promise.all([
    lead && requester && lead.id === requester.id ? signatureOf(lead.id) : null,
    approver?.autoSignApprover ? signatureOf(cfg.approverId) : null,
    signatureOf(allotter?.id),
  ])
  const visit = r.scheduledAt ? new Date(r.scheduledAt) : null
  const pickup = r.transport.pickupAt ? new Date(r.transport.pickupAt) : null // set by an admin (guarded above)
  const back = r.transport.returnAt ? new Date(r.transport.returnAt) : null
  const hours = pickup && back ? Math.max(1, Math.round(((back.getTime() - pickup.getTime()) / 3600_000) * 2) / 2) : null
  const address = [patient?.address?.house && `House ${patient.address.house}`, patient?.address?.flat && `Flat ${patient.address.flat}`, r.patientSnapshot?.address].filter(Boolean).join(', ')
  const allotted = stage === 'allotted' && !!vehicle
  const now = new Date()

  const pdf = await fillRequisition({
    requester: lead ? `${lead.name} · ID ${lead.employeeId}` : 'Unico @ Home coordinator',
    designation: [lead?.designation, (lead as any)?.department ?? 'Home Care'].filter(Boolean).join(' · '),
    requestDate: fmtDate(now),
    tripDate: visit ? fmtDate(visit) : 'To be confirmed',
    reporting: `${pickup ? hm(pickup) : 'Time to be confirmed'} · ${s.general.hospitalName}, ${s.general.address}`,
    destination: address || r.patientSnapshot?.area || '',
    purpose: hhPurpose ?? `Home care visit · ${(r.services ?? []).map((x: any) => x.name).join(', ')} · Patient ${r.patientSnapshot?.name ?? ''}`,
    passengers: team.length ? `${team.length} (${team.map((p: any) => p.name).join(', ')})` : '1',
    duration: hours ? `About ${hours} h · return by ${hm(back)}` : '',
    vehicleType: cfg.vehicleType ?? 'Car',
    requesterSign,
    headSign,
    office: allotted ? { available: true, vehicleNo: [vehicle.plate, vehicle.name ?? vehicle.model].filter(Boolean).join(' · '), driver: [r.driver?.name, r.driver?.phone].filter(Boolean).join(' · '), allottedBy: allotter ? `${allotter.name} · ID ${allotter.employeeId}` : '', headSign: allotterSign } : null,
    footer: `${r.requestNo} · generated by Unico HomeCare · ${dateTime(now)}`,
    updated: stage === 'updated',
  })
  const reqFile = await storeFile({ data: pdf, mime: 'application/pdf', filename: `Vehicle-Requisition-${r.requestNo}.pdf`, kind: 'REQUISITION', requestId: r._id, uploadedBy: initiatedBy, caption: `Vehicle requisition (${stage})` })
  const set: Record<string, unknown> = { 'transport.requisitionId': reqFile._id, 'transport.requisitionSentAt': now }

  // the gate pass is off unless switched on in Settings → Fleet & drivers: then no PDF is made and nothing is sent
  let gate: any = null
  if (allotted && cfg.gatePass === true) {
    const gp = await makeGatePass({
      no: `GP-${r.requestNo}`,
      date: visit ? fmtDate(visit) : fmtDate(now),
      vehicle: [vehicle.plate, vehicle.name ?? vehicle.model].filter(Boolean).join(' · '),
      driver: r.driver?.name ?? '',
      staff: team.map((p: any) => `${p.name}${p.designation ? ` (${p.designation})` : ''}`),
      outTime: hm(pickup),
      returnTime: hm(back),
      destination: address || r.patientSnapshot?.area || '',
      purpose: hhPurpose ?? `Home care visit · ${(r.services ?? []).map((x: any) => x.name).join(', ')}`,
      issuedBy: allotter ? `${allotter.name}${allotter.designation ? ` · ${allotter.designation}` : ''}` : 'Transport section',
      issuedSign: allotterSign,
      hospital: { name: s.general.hospitalName, address: s.general.address, phone: s.general.hospitalPhone },
      footer: `${r.requestNo} · generated by Unico HomeCare · ${dateTime(now)}`,
    })
    gate = await storeFile({ data: gp, mime: 'application/pdf', filename: `Gate-Pass-${r.requestNo}.pdf`, kind: 'GATE_PASS', requestId: r._id, uploadedBy: initiatedBy, caption: 'Vehicle gate pass' })
    set['transport.gatePassId'] = gate._id
  }
  await HomecareRequest.updateOne({ _id: r._id }, { $set: set })

  // ---- send
  const wantReq = cfg.sendRequisition !== false
  const wantGate = !!gate
  let sent = 0
  const when = visit ? `${fmtDate(visit)} · pickup ${hm(pickup)}` : 'date to be confirmed'
  const who = r.patientSnapshot?.name ?? 'home visit'
  // WhatsApp shows no request number: file names carry the patient and the visit day instead
  const tag = [who, visit ? isoDay(visit) : ''].filter(Boolean).join('-').replace(/[^\w]+/g, '-')
  // who rides in the car: name · employee ID · phone, one per line (security checks them at the gate)
  const riders = team.map((p: any, i: number) => `${i + 1}. ${p.name}${p.designation ? ` (${p.designation})` : ''}${p.employeeId ? ` · ID ${p.employeeId}` : ''}${p.phone ? ` · ${fmtPhone(p.phone)}` : ''}`)
  const passengers = riders.length ? `\nPassengers (${riders.length}):\n${riders.join('\n')}` : '\nPassengers: team not assigned yet'
  const caption =
    stage === 'allotted'
      ? `Unico @ Home car allotted · ${who}\n${when}\nVehicle ${vehicle?.plate ?? ''} · driver ${r.driver?.name ?? ''}\nTo: ${r.patientSnapshot?.area ?? ''}${passengers}`
      : `${stage === 'updated' ? 'UPDATED · ' : ''}Unico @ Home car requested · ${who}\n${when}\nTo: ${address || r.patientSnapshot?.area || ''}${passengers}\nRequested by ${as ? `${as.name}${as.designation ? ` (${as.designation})` : ''}` : requester?.name ?? 'Home Care'}`
  if ((await canQueue()) && (wantReq || wantGate || stage === 'allotted')) {
    const { queueWhatsApp } = await import('../wa/service')
    // on-call security supervisors + everyone in an alert group that takes the car paperwork (Security / Transport)
    const { groupRecipients } = await import('./hod')
    const docTo = [...(await onCallSupervisors()).map((x) => ({ name: x.name, phone: x.phone, role: 'security supervisor' })), ...(await groupRecipients('CAR_DOCS')).map((x) => ({ name: x.name, phone: x.phone, role: x.group.name }))]
    const seenDoc = new Set<string>()
    for (const sup of docTo.filter((x) => { const n = waNumber(x.phone); return !!n && picked(only, n) && !seenDoc.has(n) && !!seenDoc.add(n) })) {
      if (wantReq) {
        await queueWhatsApp({ to: sup.phone, toName: `${sup.name} (${sup.role})`, text: caption, templateKey: 'vehicle_requisition', requestId: r._id, initiatedBy, attachmentId: reqFile._id, fileName: `Vehicle-Requisition-${tag}.pdf` })
        sent++
      }
      if (wantGate) {
        await queueWhatsApp({ to: sup.phone, toName: `${sup.name} (${sup.role})`, text: `Gate pass · ${who}`, templateKey: 'gate_pass', requestId: r._id, initiatedBy, attachmentId: gate._id, fileName: `Gate-Pass-${tag}.pdf` })
        sent++
      }
    }
    // the driver never gets the gate pass: only the trip details (patient, phone, address) to reach the house
    // the driver's WhatsApp number when it differs (the Notify list keys the driver the same way, lib/services/notify.ts)
    const driverWa = waOf(r.driver)
    if (stage === 'allotted' && driverWa && picked(only, waNumber(driverWa))) {
      await queueWhatsApp({ to: driverWa, toName: `${r.driver.name} (driver)`, text: await driverTripText(r, { when, plate: [vehicle?.name, /^unknown$/i.test(vehicle?.plate ?? '') ? '' : vehicle?.plate].filter(Boolean).join(' · '), address, patient, team }), templateKey: 'driver_trip', requestId: r._id, initiatedBy })
      sent++
    }
  }
  if (cfg.emailCopy && wantReq) {
    await queueEmail({ to: cfg.emailCopy, subject: `Vehicle requisition · ${r.requestNo}${stage === 'updated' ? ' (updated)' : ''}`, text: caption, templateKey: 'vehicle_requisition', requestId: r._id, initiatedBy, attachmentId: reqFile._id, fileName: reqFile.filename })
  }
  return { sent, requisitionId: String(reqFile._id), gatePassId: gate ? String(gate._id) : null }
}

/** Sends the requisition the first time (or "UPDATED"), once the care team is assigned. */
export async function carRequested(requestId: unknown, userId: string, opts: { updated?: boolean; only?: NotifyOnly } = {}): Promise<boolean> {
  const r = await HomecareRequest.findById(requestId).select('transport status assignment.primaryStaffId household').lean<any>()
  if (!r?.transport?.timesSetAt) return false // waits for the admin's pick-up / return time
  if (!(await (await import('./household')).carriesCar(r))) return false // household: one requisition, from the lead
  if (!r?.transport?.needed || r.status === 'CANCELLED') return false
  if (!r.assignment?.primaryStaffId) return false // goes out when the care team is assigned (Section A names them)
  if (r.transport.mode && r.transport.mode !== 'UNICO_CAR') return false
  if (!r.transport.requestedBy) await HomecareRequest.updateOne({ _id: requestId }, { $set: { 'transport.requestedBy': userId } })
  if (!opts.updated) {
    // claim the first requisition atomically: creating and confirming a request in one go both call this at the
    // same moment, and a plain "not sent yet?" check let both through (two identical PDFs, two alerts)
    const claim = await HomecareRequest.updateOne({ _id: requestId, 'transport.requisitionSentAt': null }, { $set: { 'transport.requisitionSentAt': new Date() } })
    if (!claim.modifiedCount) return false
  }
  // a car already allotted before the team was (re)assigned: the new form keeps Section B and a fresh gate pass
  await sendTransportDocs(requestId, r.transport.vehicleId ? 'allotted' : opts.updated ? 'updated' : 'requested', userId, opts.only)
  return true // a new (or updated) car request
}
