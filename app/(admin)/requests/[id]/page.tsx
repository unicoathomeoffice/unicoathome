import { notFound } from 'next/navigation'
import { activeServices } from '@/lib/cached'
import { describeSchedule, isMulti } from '@/lib/schedule-dates'
import { householdView } from '@/lib/services/household'
import { listNotes, canWriteVisitNotes } from '@/lib/services/notes'
import { VisitNotes } from '@/components/request-detail/VisitNotes'
import { revertPreview } from '@/lib/services/requests'
import { AdminPage } from '@/components/admin/AdminPage'
import { AutoRefresh, PickupCountdown, VisitCountdown } from '@/components/client'
import { Bell, Bike, Briefcase, Building2, CalendarDays, ClipboardCheck, ClipboardList, History, LayoutGrid, MessageSquarePlus, MessageSquareShare, MessagesSquare, PackageOpen, Paperclip, Receipt, ScrollText, Star, UsersRound, Zap } from 'lucide-react'
import { PriorityBadge, SlaPill, StatusChip, Tabs } from '@/components/ui'
import { requireWebUser } from '@/lib/auth'
import { db, plain } from '@/lib/db'
import { AssignmentLog, Attachment, AuditLog, ChatMessage, HomecareRequest, LabResult, MessageLog, Patient, Prescription, User, Vehicle, isOid, CarePlan } from '@/lib/models'
import { canView, slaInfo, withPeople } from '@/lib/services/requests'
import { getSettings } from '@/lib/settings'
import { initialsOf, isoDay, dayRange, dayNum, time, time24, dur, date } from '@/lib/format'
import { ROLE_LABEL, TRANSPORT_MODE_LABEL, can, canResendMessages, isCoordinator, type Role, type Status, patientCategoryLabel } from '@/lib/constants'
import { ActionBar, EditRequestButton, type ReqLite } from '@/components/request-detail/actions'
import { LivePill } from '@/components/request-detail/widgets'
import { AssignmentTab, AttachmentsTab, AuditTab, MessagesTab, OverviewTab, TimelineTab, VisitTab } from '@/components/request-detail/tabs'
import { ACTIVE_VISIT, GENDER, availableActions, collectUserIds, permsFor, type People } from '@/components/request-detail/lib'
import type { AssignProps } from '@/components/assign/AssignDrawer'
import { isPaired } from '@/lib/wa/status'
import { h360Status } from '@/lib/h360'
import { ConfirmationStatus } from '@/components/request-detail/PatientWhatsApp'
import { LiveTrackingCard } from '@/components/request-detail/LiveTrackingCard'
import { VisitUpdateCard } from '@/components/request-detail/VisitUpdateCard'
import { GroupMessageCard, GroupMessagePopup } from '@/components/request-detail/GroupMessageCard'
import { QuickMessageCard } from '@/components/comms/QuickMessage'
import { InvoiceTab } from '@/components/request-detail/InvoiceTab'
import { billMatch } from '@/lib/services/bill-match'
import { TransportDocsBox } from '@/components/request-detail/TransportDocsBox'
import { AfterReturnCard } from '@/components/request-detail/AfterReturnCard'
import { afterRows } from '@/lib/services/after-checklist'
import { ensureKit, kitRows } from '@/lib/services/kit'
import { KitCard } from '@/components/field/KitCard'
import { ConsumablesEditor } from '@/components/field/consumables'
import { Equipment } from '@/lib/models'
import { NotifiedTab } from '@/components/request-detail/NotifiedTab'
import { notifyTimeline, type NotifyStep } from '@/lib/services/notify-log'
import { RidesCard } from '@/components/request-detail/RidesCard'
import { liveView } from '@/lib/services/tracking'
import { OverridePanel } from '@/components/request-detail/OverridePanel'
import { VisitDesk, type DeskRow } from '@/components/request-detail/VisitDesk'
import { FeedbackRow } from '@/components/request-detail/FeedbackRow'
import { feedbackLinkFor } from '@/lib/services/feedback'
import { RATING_WORD_EN } from '@/lib/feedback'
import { CarNeededButton, type CarNeededProps } from '@/components/request-detail/CarNeeded'
import { H360BillingSheet } from '@/components/request-detail/H360BillingSheet'
import { TimeoutBanner } from '@/components/request-detail/TimeoutBanner'
import { tubesForRequest } from '@/lib/services/tubes'
import { getChecklist } from '@/lib/services/checklist-answers'
import { ChecklistFill } from '@/components/checklist/ChecklistFill'
import { AiVisitTools } from '@/components/request-detail/AiVisitTools'
import { PastEntryCard } from '@/components/request-detail/PastEntryCard'
import { AddTests } from '@/components/request-detail/AddTests'
import { tubeConfig } from '@/lib/services/tubes'
import { visitTests } from '@/lib/tubes'
import { AutomationTab } from '@/components/request-detail/AutomationTab'
import { automationView } from '@/lib/services/reminders'

export const metadata = { title: 'Request detail' }

const TABS = ['overview', 'timeline', 'automation', 'assignment', 'visit', 'checklist', 'invoice', 'messages', 'attachments', 'audit', 'notified'] as const
type Tab = (typeof TABS)[number]
const PHOTO_KINDS = ['WOUND_PHOTO', 'DRESSING_PHOTO', 'SAMPLE_LABEL', 'PHOTO']

export default async function RequestDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireWebUser()
  const { id } = await params
  const sp = await searchParams
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : 'overview'
  await db()
  if (!isOid(id)) notFound()
  const r = await HomecareRequest.findOne({ _id: id, deletedAt: null }).lean<any>()
  if (!r || !canView(user, r)) notFound()
  const perms = permsFor(user)
  const status = r.status as Status
  const acts = availableActions(status)
  const canOverride = can(user, 'requests.override')
  const needAssign = perms.assign && (acts.assign || acts.reassign)
  const canCar = canOverride || can(user, 'transport.manage')
  const carRelevant = canCar && r.transport?.needed // own transport can switch back to a car, so load cars either way
  const supportIds: string[] = (r.assignment?.supportStaffIds ?? []).map(String).filter((x: string) => (r.assignment?.secondaryStaffIds ?? []).map(String).includes(x))
  const assignDay = dayRange(isoDay(r.scheduledAt ?? new Date()))

  // ---- tab data (only what the open tab needs)
  let logs: any[] = []
  let msgs: any[] = []
  let chat: any[] = []
  let atts: any[] = []
  let audits: any[] = []
  let notifySteps: NotifyStep[] = []
  let photos: any[] = []
  let signature: any = null
  let prescriptions: any[] = []
  let labs: any[] = []
  let staffWa: any = null
  let billSent: any[] = []
  let h360On = false
  let auto = null as Awaited<ReturnType<typeof automationView>> | null
  const extraIds: unknown[] = []
  const loadTab = async () => {
    if (tab === 'overview') {
      staffWa = await MessageLog.findOne({ requestId: r._id, channel: 'WHATSAPP', templateKey: 'staff_assigned', status: { $in: ['SENT_CONFIRMED', 'SENT', 'DELIVERED'] } })
        .sort({ at: -1 })
        .select('at')
        .lean<any>()
    } else if (tab === 'assignment') {
      logs = await AssignmentLog.find({ requestId: r._id }).sort({ at: -1 }).lean<any[]>()
      for (const l of logs) extraIds.push(l.fromStaffId, l.toStaffId, l.by)
    } else if (tab === 'visit') {
      ;[photos, prescriptions, labs] = await Promise.all([
        Attachment.find({ requestId: r._id, deletedAt: null, kind: { $in: PHOTO_KINDS } }).sort({ at: 1 }).lean<any[]>(),
        Prescription.find({ requestId: r._id }).sort({ createdAt: -1 }).lean<any[]>(),
        LabResult.find({ requestId: r._id }).sort({ createdAt: 1 }).lean<any[]>(),
      ])
      if (r.visit?.confirmation?.attachmentId) signature = await Attachment.findOne({ _id: r.visit.confirmation.attachmentId, deletedAt: null }).select('_id mime').lean<any>()
    } else if (tab === 'messages') {
      ;[msgs, chat] = await Promise.all([MessageLog.find({ requestId: r._id }).sort({ at: -1 }).limit(200).lean<any[]>(), ChatMessage.find({ requestId: r._id }).sort({ createdAt: 1 }).limit(300).lean<any[]>()])
      for (const m of msgs) extraIds.push(m.initiatedBy)
      for (const c of chat) extraIds.push(c.senderId)
    } else if (tab === 'attachments') {
      atts = await Attachment.find({ requestId: r._id, deletedAt: null }).sort({ at: -1 }).lean<any[]>()
      for (const a of atts) extraIds.push(a.uploadedBy)
    } else if (tab === 'invoice') {
      ;[billSent, h360On] = await Promise.all([
        MessageLog.find({ requestId: r._id, channel: 'WHATSAPP', templateKey: { $in: ['patient_bill', 'patient_bill_details', 'staff_bill'] } }).sort({ at: -1 }).limit(50).select('at toName to status error fileName').lean<any[]>(),
        h360Status().then((s) => s.configured),
      ])
    } else if (tab === 'automation') {
      auto = await automationView(r)
    } else if (tab === 'notified') {
      notifySteps = await notifyTimeline(r)
    } else if (tab === 'audit') {
      audits = await AuditLog.find({ entity: 'request', entityId: id }).sort({ serverAt: -1 }).limit(500).lean<any[]>()
    }
  }

  // everything that only needs the request, all at once (these used to wait for each other)
  const [[serviceCatalog, undoInfo], settings, [patient, msgCount, attCount, auditCount, logCount, waPaired, confirmMsg], , todays, supportPeople, [carList, driverList], recentPickupDocs, schedulePlan, householdMembers, visitNotes] = await Promise.all([
    withPeople([r]).then(() => Promise.all([activeServices(), revertPreview(r)] as const)), // catalog for "add a service" · "Undo last step"
    getSettings(),
    Promise.all([
      Patient.findById(r.patientId).lean<any>(),
      MessageLog.countDocuments({ requestId: r._id }),
      Attachment.countDocuments({ requestId: r._id, deletedAt: null }),
      AuditLog.countDocuments({ entity: 'request', entityId: id }),
      AssignmentLog.countDocuments({ requestId: r._id }),
      isPaired(),
      // latest patient confirmation on WhatsApp (status card on Overview)
      MessageLog.findOne({ requestId: r._id, channel: 'WHATSAPP', templateKey: 'patient_confirmed' }).sort({ at: -1 }).select('status at error provider').lean<any>(),
    ]),
    loadTab(),
    needAssign
      ? HomecareRequest.find({ _id: { $ne: r._id }, deletedAt: null, scheduledAt: { $gte: assignDay.start, $lt: assignDay.end }, status: { $in: ['ASSIGNED', 'ACCEPTED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED'] } })
          .select('assignment scheduledAt expectedDurationMin')
          .lean<any[]>()
      : Promise.resolve([] as any[]),
    needAssign && supportIds.length ? User.find({ _id: { $in: supportIds } }).select('name hisDesignation employeeId').lean<any[]>() : Promise.resolve([] as any[]),
    carRelevant
      ? Promise.all([
          Vehicle.find({ isActive: { $ne: false } }).sort({ name: 1 }).select('name plate driverId status').lean<any[]>(),
          User.find({ status: 'ACTIVE', deletedAt: null, $or: [{ role: 'DRIVER' }, { roles: 'DRIVER' }] }).sort({ name: 1 }).select('name phone').lean<any[]>(),
        ])
      : Promise.resolve([[], []] as [any[], any[]]),
    // pick-up times used lately on other trips — "Recent" quick picks when setting this car's pick-up time
    r.transport?.needed
      ? HomecareRequest.find({ _id: { $ne: r._id }, 'transport.pickupAt': { $ne: null } }).sort({ 'transport.pickupAt': -1 }).limit(30).select('transport.pickupAt').lean<any[]>()
      : Promise.resolve([] as any[]),
    // part of a repeating schedule (only the new kind, with a pattern)
    r.carePlanId ? CarePlan.findOne({ _id: r.carePlanId, 'pattern.kind': { $exists: true }, deletedAt: null }).select('pattern end').lean<any>() : Promise.resolve(null),
    // household visit: the other patients at this address on the same trip
    householdView(r),
    // notes on this visit the user may read (office-only ones for coordinators, team ones, their own)
    listNotes(user, { requestId: id, limit: 50 }),
  ])
  const sla = settings.sla

  // ---- people referenced anywhere on the page
  const ids = [...new Set([...collectUserIds(r), ...extraIds.filter(Boolean).map(String)])].filter(isOid)
  const users = await User.find({ _id: { $in: ids } }).select('name employeeId role photoUrl').lean<any[]>()
  const people: People = Object.fromEntries(users.map((u) => [String(u._id), { name: u.name, initials: initialsOf(u.name), employeeId: u.employeeId, role: u.role, photoUrl: u.photoUrl }]))
  for (const m of msgs) m.initiatedByName = m.initiatedBy ? people[String(m.initiatedBy)]?.name ?? 'Unknown' : 'System'

  // ---- assign drawer (W06)
  let assign: Omit<AssignProps, 'open' | 'onClose'> | null = null
  if (needAssign) {
    const { start } = assignDay
    const busy: Record<string, [number, number][]> = {}
    for (const t of todays) {
      const s = new Date(t.scheduledAt).getTime()
      const iv: [number, number] = [s, s + (t.expectedDurationMin ?? 45) * 60_000]
      for (const sid of [t.assignment?.primaryStaffId, ...(t.assignment?.secondaryStaffIds ?? [])].filter(Boolean).map(String)) (busy[sid] ??= []).push(iv)
    }
    assign = {
      requestId: id,
      requestNo: r.requestNo,
      sub: [r.requestNo, r.patientSnapshot?.name, (r.services ?? []).map((s: any) => s.name).join(', '), r.patientSnapshot?.area].filter(Boolean).join(' · '),
      area: r.patientSnapshot?.area ?? '',
      reassign: acts.reassign,
      date: r.scheduledAt ? isoDay(r.scheduledAt) : r.preferred?.date || isoDay(),
      time: r.scheduledAt ? time24(r.scheduledAt) : r.preferred?.time || '', // HH:mm for the time input
      slot: r.slot ?? '',
      duration: r.expectedDurationMin ?? 45,
      fee: r.billing?.estimatedFee ?? null,
      instructions: r.assignment?.instructions ?? '',
      teamSize: r.assignment?.teamSize ?? 1,
      currentPrimaryId: r.assignment?.primaryStaffId ? String(r.assignment.primaryStaffId) : null,
      // supporting staff (from the HIS) are kept apart from the care-team slots
      currentSecondaryIds: (r.assignment?.secondaryStaffIds ?? []).map(String).filter((x: string) => !supportIds.includes(x)),
      currentSupportIds: supportIds,
      supportPeople: supportPeople.map((u: any) => ({ id: String(u._id), name: u.name, designation: u.hisDesignation ?? undefined, employeeId: u.employeeId ?? '' })),
      busy,
      dayStartMs: start.getTime(),
      acceptTimeoutMin: sla.acceptTimeoutMin,
      slots: settings.general.slots,
      canOverride: can(user, 'requests.override'),
      canActForExternal: perms.assign,
      // several visits a day: the drawer offers "every 2:00 PM visit" (this visit's planned time)
      series: schedulePlan ? { rule: describeSchedule(schedulePlan.pattern, schedulePlan.end), time: isMulti(schedulePlan.pattern) ? (r.scheduleSlot?.slice(11) ?? (r.scheduledAt ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(r.scheduledAt)) : null)) : null } : null,
      // Unico car: the admin sets the pick-up / return time here before the requisition goes (unless already set)
      car: (() => {
        const hm = (d?: Date | string | null) => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d)) : '')
        return {
          needed: !!r.transport?.needed && (!r.transport.mode || r.transport.mode === 'UNICO_CAR'),
          set: !!r.transport?.timesSetAt,
          pickup: r.transport?.timesSetAt ? hm(r.transport.pickupAt) : '',
          ret: r.transport?.timesSetAt ? hm(r.transport.returnAt) : '',
          visitTime: r.scheduledAt ? hm(r.scheduledAt) : undefined,
          recent: [...new Set(recentPickupDocs.map((d: any) => hm(d.transport.pickupAt)))].slice(0, 6),
        }
      })(),
    }
  }

  // ---- "Act for the team" (override, or a coordinator when outside staff from the HIS are on the team) + car & any driver
  const actForTeam = canOverride || (!!r.assignment?.hasExternal && perms.assign)
  const hhmm = (d?: Date | null) => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) : '')
  const visitAt = r.scheduledAt ? new Date(r.scheduledAt) : null
  // "Add Unico car" / "Remove car" — any time before the visit is done, whoever made the request
  const carOn = !!r.transport?.needed || !!r.transport?.mode
  const carToggle: CarNeededProps | null =
    (perms.edit || canCar) && !['COMPLETED', 'CLOSED', 'CANCELLED'].includes(status)
      ? {
          requestId: id,
          requestNo: r.requestNo,
          carOn,
          hasTeam: !!r.assignment?.primaryStaffId,
          told: !!r.transport?.needed && (!r.transport.mode || r.transport.mode === 'UNICO_CAR') && !!(r.transport.requisitionSentAt || r.transport.vehicleId),
          onTrip: (r.transport?.legs ?? []).some((l: any) => l.key === 'pickup' && l.at),
          visitTime: visitAt ? hhmm(visitAt) : '',
          recentPickups: [...new Set(recentPickupDocs.map((d: any) => hhmm(new Date(d.transport.pickupAt))))].slice(0, 6),
        }
      : null

  // ---- compact request for client dialogs
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((s: any) => s.name)
  const t = r.timeline ?? {}
  const lite: ReqLite = {
    id,
    requestNo: r.requestNo,
    status,
    version: r.version ?? 0,
    priority: r.priority,
    tests: r.tests ?? [],
    serviceCodes: (r.services ?? []).filter((x: any) => x.code !== 'OTHER').map((x: any) => x.code),
    otherService: (r.services ?? []).filter((x: any) => x.code === 'OTHER').map((x: any) => x.name).join(', '),
    serviceOptions: serviceCatalog.map((t) => ({ code: t.code, name: t.name, fee: t.fee ?? null })),
    revert: undoInfo ? { step: undoInfo.step, toWord: undoInfo.toWord } : null,
    schedule: schedulePlan ? { id: String(schedulePlan._id), rule: describeSchedule(schedulePlan.pattern, schedulePlan.end) } : null,
    household: householdMembers,
    patientId: String(r.patientId),
    patientPhone: (patient as any)?.phone ?? r.patientSnapshot?.phone ?? '',
    testItems: (r.testItems ?? []).map((t: any) => ({ code: t.code ?? '', name: t.name, price: t.price ?? 0, dept: t.dept })),
    patientCategory: (patient as any)?.category ?? undefined,
    date: r.scheduledAt ? isoDay(r.scheduledAt) : r.preferred?.date || isoDay(),
    time: r.scheduledAt ? time24(r.scheduledAt) : r.preferred?.time || '', // HH:mm for the time input
    slot: r.slot ?? r.preferred?.slot ?? '',
    expectedDurationMin: r.expectedDurationMin ?? 45,
    estimatedFee: r.billing?.estimatedFee ?? null,
    paymentMethod: r.billing?.method ?? null,
    transportNeeded: !!r.transport?.needed,
    uhid: patient?.uhid ?? r.patientSnapshot?.uhid ?? '',
    patientName: r.patientSnapshot?.name ?? patient?.name ?? '',
    patientEmail: patient?.email ?? null,
    wa: { paired: waPaired, phone: patient?.whatsapp || patient?.phone || r.patientSnapshot?.phone || '', optOut: patient?.consent?.whatsapp === false },
    primaryStaffId: r.primaryStaff?.id ?? null,
    primaryStaffName: r.primaryStaff?.name ?? null,
    complaint: r.clinical?.complaint ?? '',
    instructions: r.assignment?.instructions ?? '',
    remarks: r.remarks ?? '',
    rescheduled: (r.reschedules ?? []).length > 0,
    // "Bill details" in Send WhatsApp: what is still due on the hospital bills and how many bill PDFs go with it
    billDue: (r.billing?.invoices ?? []).filter((b: any) => !b.replacedBy).reduce((a: number, b: any) => a + (b.due ?? 0), 0),
    billFiles: (r.billing?.invoices ?? []).filter((b: any) => !b.replacedBy && b.attachmentId).length,
    billing: {
      billAmount: r.billing?.billAmount ?? null,
      status: r.billing?.status ?? null,
      method: r.billing?.method ?? null,
      invoiceNo: r.billing?.invoiceNo ?? '',
      invoiceAmount: r.billing?.invoiceAmount ?? null,
      invoicePrinted: r.billing?.invoicePrinted ?? null,
    },
    pettyCash: (r.pettyCash ?? []).map((p: any) => ({
      id: String(p._id),
      amount: p.amount,
      purpose: p.purpose,
      by: people[String(p.requestedBy)]?.name ?? 'Staff',
      byInitials: people[String(p.requestedBy)]?.initials ?? '?',
      at: p.requestedAt ? time(p.requestedAt) : null,
      status: p.status,
    })),
    summary: {
      team: team.join(' · '),
      time: t.checkInAt ? `${time(t.checkInAt)} – ${time(t.checkOutAt)} · ${dur(r.visit?.durationMin)}${r.visit?.lateMin > sla.lateAfterMin ? ` · ${r.visit.lateMin} min late` : ' · on time'}` : '',
      tests: (r.tests ?? []).join(' · '),
      transport: r.transport?.mode ? [TRANSPORT_MODE_LABEL[r.transport.mode as 'UNICO_CAR'], r.vehicle?.name, r.driver?.name].filter(Boolean).join(' · ') : r.transport?.needed ? 'Requested' : 'Own',
      report: r.visit?.reportAt ? `Submitted ${time(r.visit.reportAt)} · ${date(r.visit.reportAt)}` : '',
    },
  }

  const reportHref = t.checkInAt || ['COMPLETED', 'CLOSED'].includes(status) ? `/print/report/${id}` : null
  const sla0 = slaInfo(r, settings)
  const created = r.createdAt ?? t.requestedAt
  const creator = r.createdByUser ? `${r.createdByUser.name}${r.createdByUser.role ? `, ${ROLE_LABEL[r.createdByUser.role as Role] ?? r.createdByUser.role}` : ''}` : 'web form'
  const base = `/requests/${id}`
  const tabItems = [
    { key: 'overview', icon: <LayoutGrid size={16} strokeWidth={2.2} />, label: 'Overview', href: base },
    { key: 'timeline', icon: <History size={16} strokeWidth={2.2} />, label: 'Timeline', href: `${base}?tab=timeline` },
    ...(can(user, 'requests.readAll')
      ? [
          {
            key: 'automation', icon: <Zap size={16} strokeWidth={2.2} />,
            label: (
              <span className="inline-flex items-center gap-1.5">
                Automation
                {r.automation?.on && !['IN_PROGRESS', 'COMPLETED', 'CLOSED', 'CANCELLED'].includes(status) && <span className="size-2 rounded-full bg-[#22C55E] shadow-[0_0_0_3px_rgba(34,197,94,0.2)]" title="Reminders are on" />}
              </span>
            ),
            href: `${base}?tab=automation`,
          },
        ]
      : []),
    { key: 'assignment', icon: <UsersRound size={16} strokeWidth={2.2} />, label: 'Assignment', href: `${base}?tab=assignment` },
    { key: 'visit', icon: <ClipboardList size={16} strokeWidth={2.2} />, label: 'Visit data', href: `${base}?tab=visit` },
    ...(status === 'CANCELLED' ? [] : [{ key: 'checklist', icon: <ClipboardCheck size={16} strokeWidth={2.2} />, label: `Checklist${Object.keys(r.checklistAnswers?.answers ?? {}).length ? ` · ${Object.keys(r.checklistAnswers.answers).length}` : ''}`, href: `${base}?tab=checklist` }]),
    ...(status === 'CANCELLED' && !(r.billing?.invoices ?? []).length ? [] : [{ key: 'invoice', icon: <Receipt size={16} strokeWidth={2.2} />, label: `Invoice · ${(r.billing?.invoices ?? []).length}`, href: `${base}?tab=invoice` }]),
    { key: 'messages', icon: <MessagesSquare size={16} strokeWidth={2.2} />, label: `Messages · ${msgCount}`, href: `${base}?tab=messages` },
    { key: 'attachments', icon: <Paperclip size={16} strokeWidth={2.2} />, label: `Attachments · ${attCount}`, href: `${base}?tab=attachments` },
    { key: 'audit', icon: <ScrollText size={16} strokeWidth={2.2} />, label: `Audit · ${auditCount}`, href: `${base}?tab=audit` },
    { key: 'notified', icon: <Bell size={16} strokeWidth={2.2} />, label: 'Notified', href: `${base}?tab=notified` },
  ]

  // ---- the "Visit desk": one tidy card for everything around the visit (one line each, opens where action is needed)
  async function deskRows(): Promise<DeskRow[]> {
    const rows: DeskRow[] = []
    // a ready message for the team's WhatsApp group — copied / opened in WhatsApp by a person, never sent from here
    rows.push({
      key: 'group',
      kind: 'fold',
      tool: true,
      icon: <MessageSquareShare size={16} />,
      title: 'Group message',
      summary: 'Ready to edit and copy for the team group',
      tone: 'idle',
      content: <GroupMessageCard requestId={id} canEditFormat={can(user, 'templates.manage')} version={r.version ?? 0} planId={r.carePlanId ? String(r.carePlanId) : null} />,
    })
    // a ready WhatsApp to a person: staff request to the HOD, bill request, types from Settings → Message types
    if (can(user, 'messages.send'))
      rows.push({
        key: 'quick',
        kind: 'fold',
        tool: true,
        icon: <MessageSquarePlus size={16} />,
        title: 'Send a message',
        summary: 'Staff request to HOD, bill request or your own — waits for approval',
        tone: 'idle',
        content: <QuickMessageCard requestId={id} />,
      })
    const done = ['COMPLETED', 'CLOSED', 'CANCELLED'].includes(status)
    const closed = ['CLOSED', 'CANCELLED'].includes(status)
    if (!['NEW', 'VERIFIED', 'CANCELLED'].includes(status))
      rows.push({ key: 'confirm', kind: 'inline', content: <ConfirmationStatus bare requestId={id} wa={lite.wa} patientName={r.patientSnapshot?.name} last={confirmMsg ? { status: confirmMsg.status, at: new Date(confirmMsg.at).toISOString(), error: confirmMsg.error, provider: confirmMsg.provider } : null} /> })
    if (r.transport?.needed && (!r.transport.mode || r.transport.mode === 'UNICO_CAR') && status !== 'CANCELLED')
      rows.push({
        key: 'car',
        kind: 'inline',
        content: (
          <TransportDocsBox
            bare
            requestId={id}
            requisitionId={r.transport.requisitionId ? String(r.transport.requisitionId) : null}
            gatePassId={r.transport.gatePassId ? String(r.transport.gatePassId) : null}
            sentAt={r.transport.requisitionSentAt ? new Date(r.transport.requisitionSentAt).toISOString() : null}
            sent={plain(await MessageLog.find({ requestId: r._id, channel: 'WHATSAPP', templateKey: { $in: ['vehicle_requisition', 'gate_pass'] } }).sort({ at: -1 }).limit(20).select('to status at templateKey').lean<any[]>())}
            canSend={!closed && (can(user, 'requests.manage') || can(user, 'transport.manage'))}
            requestNo={r.requestNo}
            to={(settings.transportDocs?.supervisors ?? []).filter((x: any) => x.active !== false && x.phone).map((x: any) => ({ name: x.name, phone: x.phone }))}
            linked={waPaired}
            assigned={!!r.assignment?.primaryStaffId}
            timesSet={!!r.transport.timesSetAt}
            me={{ name: user.name }}
            requestedAs={r.transport.requestedAs?.name ? { name: r.transport.requestedAs.name, designation: r.transport.requestedAs.designation } : null}
            gatePass={settings.transportDocs?.gatePass === true && !!r.transport.vehicleId}
          />
        ),
      })
    if (t.checkInAt) rows.push({ key: 'update', kind: 'inline', content: <VisitUpdateCard bare requestId={id} waPaired={waPaired} canSend={can(user, 'messages.send')} autoSentAt={r.visit?.updateSentAt ? new Date(r.visit.updateSentAt).toISOString() : null} /> })
    const kit = (['CONFIRMED', 'ASSIGNED', 'ACCEPTED'].includes(status) || r.visit?.kitSet) ? await kitRows(r) : []
    if (kit.length) {
      const must = kit.filter((k: any) => k.minQty > 0)
      const ready = must.filter((k: any) => k.packedQty >= k.minQty).length
      rows.push({
        key: 'bag',
        kind: 'fold',
        icon: <Briefcase size={16} />,
        title: 'Bag',
        summary: must.length ? (ready === must.length ? 'Ready to go — all must-take items packed' : `${ready} of ${must.length} must-take items packed`) : `${kit.filter((k: any) => k.packedQty > 0).length} of ${kit.length} items packed`,
        tone: !must.length || ready === must.length ? 'done' : 'todo',
        open: ['ASSIGNED', 'ACCEPTED'].includes(status) && ready < must.length,
        content: <KitCard bare requestId={id} rows={kit} canPack={actForTeam} locked={!['ASSIGNED', 'ACCEPTED'].includes(status)} />,
      })
    }
    if (r.transport?.mode !== 'UNICO_CAR' && ((r.rides ?? []).length > 0 || ['ACCEPTED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED', 'CLOSED'].includes(status))) {
      const rides = r.rides ?? []
      const total = rides.reduce((a: number, x: any) => a + (x.amount ?? 0), 0)
      rows.push({
        key: 'rides',
        kind: 'fold',
        icon: <Bike size={16} />,
        title: 'Rides & screenshots',
        summary: rides.length ? `${rides.length} ride${rides.length === 1 ? '' : 's'}${total ? ` · ৳${total.toLocaleString('en-IN')}` : ''}` : 'None added — Uber, Pathao, CNG or rickshaw paid by staff',
        tone: rides.length ? 'done' : 'idle',
        content: <RidesCard bare requestId={id} rides={plain(rides)} team={[r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((p: any) => ({ id: String(p.id), name: p.name }))} me={user.id} canPickPayer={can(user, 'requests.manage')} />,
      })
    }
    if (t.checkInAt && status !== 'CANCELLED') {
      const used = r.visit?.consumables ?? []
      rows.push({
        key: 'consumables',
        kind: 'fold',
        icon: <PackageOpen size={16} />,
        title: 'Consumables used',
        summary: used.length ? used.slice(0, 3).map((c: any) => `${c.item} × ${c.qty}`).join(' · ') + (used.length > 3 ? ` · +${used.length - 3} more` : '') : done ? '—' : 'Nothing recorded yet',
        tone: used.length ? 'done' : done ? 'idle' : 'todo',
        open: status === 'IN_PROGRESS' && !used.length,
        content: (
          <>
            <ConsumablesEditor
              requestId={id}
              catalog={plain(await Equipment.find({ type: 'CONSUMABLE' }).sort({ sortOrder: 1, name: 1 }).select('name unit imageId stock family variant brand').lean<any[]>())}
              initial={used.filter((c: any) => c.itemId).map((c: any) => ({ itemId: String(c.itemId), qty: c.qty }))}
              editable={perms.manage && !closed}
              big={false}
            />
            {used.some((c: any) => !c.itemId) && <div className="mt-2 text-[12.5px] text-slate-500">Also noted: {used.filter((c: any) => !c.itemId).map((c: any) => `${c.item} × ${c.qty}`).join(' · ')}</div>}
          </>
        ),
      })
    }
    // what the patient said on their feedback page (link in the "visit completed" message) — not a staff task
    if (['COMPLETED', 'CLOSED'].includes(status)) {
      const fb = r.feedback ?? {}
      const [link, askMsg, thanksMsg] = await Promise.all([
        feedbackLinkFor(r._id),
        MessageLog.findOne({ requestId: r._id, templateKey: 'patient_completed', channel: 'WHATSAPP' }).sort({ at: -1 }).select('status at').lean<any>(),
        fb.rating ? MessageLog.findOne({ requestId: r._id, templateKey: 'patient_feedback_thanks', channel: { $in: ['WHATSAPP', 'EMAIL'] } }).sort({ at: -1 }).select('status at channel').lean<any>() : null,
      ])
      rows.push({
        key: 'feedback',
        kind: 'fold',
        tool: true,
        icon: <Star size={16} />,
        title: 'Patient feedback',
        summary: fb.rating
          ? `${'★'.repeat(fb.rating)}${'☆'.repeat(5 - fb.rating)} ${fb.rating}/5 · ${RATING_WORD_EN[fb.rating]}${fb.comment ? ' · has a comment' : ''} · ${time(fb.at)}`
          : askMsg
            ? `Waiting for the patient — request ${msgState(askMsg)}`
            : 'Waiting — feedback request not sent yet',
        tone: fb.rating ? 'done' : 'idle',
        open: !!fb.rating && fb.rating <= 2,
        content: (
          <FeedbackRow
            requestId={id}
            d={{
              rating: fb.rating ?? null,
              comment: fb.comment ?? null,
              tags: fb.tags ?? [],
              at: fb.at ? `${dayNum(fb.at)} · ${time(fb.at)}` : null,
              link,
              requestSent: askMsg ? msgState(askMsg) : null,
              thanksSent: thanksMsg ? `${thanksMsg.channel === 'EMAIL' ? 'email ' : ''}${msgState(thanksMsg)}` : null,
              canSend: can(user, 'messages.send') && lite.wa.optOut !== true,
              followUp: fb.followUp?.status ? { status: fb.followUp.status, note: fb.followUp.note ?? undefined, by: fb.followUp.byName ? `${fb.followUp.byName} · ${dayNum(fb.followUp.at)} ${time(fb.followUp.at)}` : undefined } : null,
              isPublic: !!fb.public,
            }}
          />
        ),
      })
    }
    if (t.checkOutAt && status !== 'CANCELLED') {
      const items = await afterRows(r)
      if (items.length) {
        const reqOpen = items.filter((i: any) => i.mandatory && !i.done).length
        const optOpen = items.filter((i: any) => !i.mandatory && !i.done).length
        rows.push({
          key: 'after',
          kind: 'fold',
          icon: <Building2 size={16} />,
          title: 'After return to hospital',
          summary: reqOpen ? `${reqOpen} required item${reqOpen === 1 ? '' : 's'} open` : `Required items done${optOpen ? ` · ${optOpen} optional open` : ''}`,
          tone: reqOpen ? 'todo' : 'done',
          open: reqOpen > 0,
          content: (
            <AfterReturnCard
              bare
              requestId={id}
              items={items}
              canTick={!closed && (perms.manage || [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].map(String).includes(user.id))}
              canReopen={perms.manage && !closed}
              hint={closed ? undefined : 'Required items must be ticked before the visit can be closed. Staff tick them on the app once back at the hospital.'}
            />
          ),
        })
      }
    }
    return rows
  }

  const R = plain(r)
  // Invoice tab: the bill's lines against the visit's tests (shown at the top; no extra call from the browser)
  const invoiceMatch = tab === 'invoice' ? billMatch(r) : null
  const contactP = tab === 'messages' ? await Patient.findById(r.patientId).select('name email phone whatsapp').lean<any>() : null
  // Unico car allotted, or requested (no mode yet) with a pick-up time
  const carClock = !!((r.transport?.mode === 'UNICO_CAR' || (r.transport?.needed && !r.transport?.mode)) && r.transport?.pickupAt)
  const uhid = patient?.uhid ?? r.patientSnapshot?.uhid
  // header: the patient's name over "75 · Female | MRN: 20261234"
  const pName = r.patientSnapshot?.name ?? patient?.name ?? 'Patient'
  const pAge = patient?.ageYears ?? r.patientSnapshot?.ageYears
  const pSub = [[pAge != null && pAge !== '' ? String(pAge) : null, GENDER[patient?.gender ?? r.patientSnapshot?.gender]].filter(Boolean).join(' · '), uhid ? `MRN: ${uhid}` : null].filter(Boolean).join(' | ')
  const notesCard = <VisitNotes requestId={id} notes={plain(visitNotes) as any} canAdd={canWriteVisitNotes(user)} />
  return (
    <AdminPage
      wrap
      title={
        // everything stays in the top bar: name, UHID, date and both clocks. What does not fit moves to a second line
        // inside the bar (the bar grows) — nothing is cut off and the name is never squeezed.
        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className="relative hidden size-10 flex-none items-center justify-center overflow-hidden rounded-full bg-[#E4ECF8] text-[16px] font-bold text-[#1B4E9B] sm:flex">
            {initialsOf(pName)}
            {r.patientSnapshot?.photoUrl && <img src={r.patientSnapshot.photoUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />}
          </span>
          <span className="min-w-0 max-w-full">
            <span className="block max-w-full truncate text-[19px] leading-[23px]" title={pName}>
              {pName}
            </span>
            {pSub && <span className="block truncate text-[13px] font-medium leading-[16px] text-[#48608A]">{pSub}</span>}
          </span>
          {r.scheduledAt && (
            <span className="ml-1 inline-flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-[9px] bg-white px-3 text-[13px] font-semibold text-[#0C1B3F] ring-1 ring-[#D3DCEA]">
              <CalendarDays size={15} strokeWidth={2.4} /> {dayNum(r.scheduledAt)} · {time(r.scheduledAt)}
            </span>
          )}
          {/* big clock tiles from 1280 px, slim one-line clocks below; the wrappers do the hiding (the clocks' own
              inline-flex would beat "hidden") and are display: contents, so each clock wraps on its own */}
          <span className="hidden xl:contents">
            <VisitCountdown size="lg" className="flex-none" at={r.scheduledAt ? new Date(r.scheduledAt).toISOString() : null} checkInAt={t.checkInAt ? new Date(t.checkInAt).toISOString() : null} status={status} />
            {carClock && <PickupCountdown size="lg" className="flex-none" at={new Date(r.transport.pickupAt).toISOString()} leftAt={t.enRouteAt ? new Date(t.enRouteAt).toISOString() : null} status={status} />}
          </span>
          <span className="contents xl:hidden">
            <VisitCountdown className="flex-none" at={r.scheduledAt ? new Date(r.scheduledAt).toISOString() : null} checkInAt={t.checkInAt ? new Date(t.checkInAt).toISOString() : null} status={status} />
            {carClock && <PickupCountdown className="flex-none" at={new Date(r.transport.pickupAt).toISOString()} leftAt={t.enRouteAt ? new Date(t.enRouteAt).toISOString() : null} status={status} />}
          </span>
        </span>
      }
    >
      {ACTIVE_VISIT.includes(status) && <AutoRefresh seconds={45} />}
      {sp.share === '1' && sp.assign !== '1' && <GroupMessagePopup requestId={id} canEditFormat={can(user, 'templates.manage')} planId={r.carePlanId ? String(r.carePlanId) : null} />}
      <div className="hc-x flex flex-col gap-3">
        {/* the tabs run across the whole page, above both columns */}
        <Tabs look="pill" items={tabItems} active={tab} />
        {/* main content on the left; status, actions and the Visit desk as a sticky rail on the right (stacked above on smaller screens) */}
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_348px] xl:items-start">
          <aside className="hc-scroll2 flex min-w-0 flex-col gap-3 xl:sticky xl:top-0 xl:order-last xl:max-h-[calc(100dvh-7.25rem)] xl:overflow-y-auto xl:overscroll-contain xl:pb-3 xl:pr-1.5 [&>*]:shrink-0">
            {/* ① status & actions: the chips on the navy frame, the buttons on a white panel inside it */}
            <section className="hc-frame overflow-hidden p-1.5">
              <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1.5 pt-0.5">
                <span className="inline-flex rounded-full ring-2 ring-white/70"><StatusChip status={status} /></span>
                <span className="inline-flex rounded-full bg-white"><PriorityBadge priority={r.priority} /></span>
                {r.entry?.kind === 'PAST' && <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[12px] font-bold text-[#B45309]" title={`Entered after the visit${r.entry.reason ? ` · ${r.entry.reason}` : ''}`}>Past entry</span>}
                {status === 'IN_PROGRESS' && t.checkInAt ? <LivePill from={new Date(t.checkInAt).toISOString()} planned={r.expectedDurationMin ?? 45} /> : sla0 && <SlaPill tone={sla0.tone} label={sla0.label} />}
                {status === 'CANCELLED' && r.cancellation?.reason && <span className="rounded-full bg-[#FDE8EA] px-2.5 py-0.5 text-[13px] font-semibold text-[#B30F1D]">{r.cancellation.reason}</span>}
              </div>
              {/* the patient's feedback stars at a glance (details in Visit wrap-up → Patient feedback) */}
              {['COMPLETED', 'CLOSED'].includes(status) &&
                (r.feedback?.rating ? (
                  <div
                    className="mb-1.5 flex min-h-[30px] items-center justify-center gap-1.5 rounded-[9px] bg-white/10 px-3"
                    title={`Patient feedback: ${r.feedback.rating}/5 · ${RATING_WORD_EN[r.feedback.rating]}${r.feedback.comment ? ` · "${r.feedback.comment}"` : ''}`}
                  >
                    <span className="flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} size={14} className={n <= r.feedback.rating ? 'fill-[#F5B83D] text-[#F5B83D]' : 'text-white/35'} />
                      ))}
                    </span>
                    <span className="text-[13px] font-semibold text-white">
                      {r.feedback.rating}/5 · {RATING_WORD_EN[r.feedback.rating]}
                    </span>
                  </div>
                ) : (
                  <div className="mb-1.5 flex min-h-[30px] items-center justify-center gap-1.5 rounded-[9px] bg-white/10 px-3 text-[12.5px] font-medium text-white/80" title="The patient has not given feedback for this visit yet">
                    <Star size={14} /> Not reviewed
                  </div>
                ))}
              <div className="rounded-[10px] bg-white p-2">
                <ActionBar layout="panel" r={lite} perms={perms} slots={settings.general.slots} assign={assign} assignOpen={sp.assign === '1' && !!assign} reportHref={reportHref} />
              </div>
            </section>
            {/* notes on this visit: under the cards on Overview (as in the design), here on the other tabs */}
            {tab !== 'overview' && notesCard}
            {/* ② needs attention (shown only when there is something) */}
            {status === 'ASSIGNED' && r.assignment?.timedOutAt && (
              <TimeoutBanner
                requestId={id}
                requestNo={r.requestNo}
                staffName={r.primaryStaff?.name ?? 'The staff member'}
                since={new Date(r.assignment.timedOutAt).toISOString()}
                windowMin={sla.acceptTimeoutMin}
                canOverride={canOverride}
                canAssign={perms.assign}
              />
            )}
            <OverridePanel
              requestId={id}
              requestNo={r.requestNo}
              status={status}
              staffName={r.primaryStaff?.name ?? null}
              canOverride={actForTeam}
              canCompleteNow={canOverride}
              external={!!r.assignment?.hasExternal}
              canCar={canCar}
              canTimes={canCar || perms.manage}
              visitTime={visitAt ? hhmm(visitAt) : ''}
              pickupAuto={!r.transport?.timesSetAt}
              hasTeam={!!r.assignment?.primaryStaffId}
              recentPickups={[...new Set(recentPickupDocs.map((d: any) => hhmm(new Date(d.transport.pickupAt))))].slice(0, 6)}
              transport={{
                needed: !!r.transport?.needed,
                mode: r.transport?.mode ?? null,
                vehicleId: r.transport?.vehicleId ? String(r.transport.vehicleId) : null,
                driverId: r.transport?.driverId ? String(r.transport.driverId) : null,
                // only times an admin chose — nothing automatic
                pickup: r.transport?.timesSetAt && r.transport.pickupAt ? hhmm(new Date(r.transport.pickupAt)) : '',
                ret: r.transport?.timesSetAt && r.transport.returnAt ? hhmm(new Date(r.transport.returnAt)) : '',
              }}
              cars={carList.map((c: any) => ({ id: String(c._id), name: c.name, plate: c.plate, driverId: c.driverId ? String(c.driverId) : undefined, status: c.status }))}
              drivers={driverList.map((d: any) => ({ id: String(d._id), name: d.name, phone: d.phone }))}
              openChecklist={(r.visit?.checklist ?? []).filter((c: any) => c.mandatory && !c.done).length}
              carToggle={carToggle && !carOn ? carToggle : null}
              gatePass={settings.transportDocs?.gatePass === true}
              team={[r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((t: any) => ({ id: String(t.id), name: t.name }))}
              area={r.patientSnapshot?.area}
              defaultAmount={(settings.transportDocs as any)?.pettyCash?.defaultAmount}
              cashGiven={(() => {
                const g = [...(r.pettyCash ?? [])].reverse().find((x: any) => x.voucherNo && x.status === 'APPROVED')
                return g ? { amount: g.amount, mode: g.mode } : null
              })()}
            />
            <VisitDesk
              title={['COMPLETED', 'CLOSED', 'CANCELLED'].includes(status) ? 'Visit wrap-up' : 'Visit desk'}
              sub={['CLOSED', 'CANCELLED'].includes(status) ? 'read only' : undefined}
              rows={await deskRows()}
            />
          </aside>
          <div className="flex min-w-0 flex-col gap-3">
        {tab === 'overview' && r.tracking?.phase && (
          <LiveTrackingCard
            requestId={id}
            initial={plain(await liveView(r))}
            staffName={people[String(r.tracking.userId)]?.name ?? r.primaryStaff?.name ?? 'Staff'}
            times={plain({ left: t.enRouteAt ?? null, arrived: t.checkInAt ?? null, out: t.checkOutAt ?? null, back: r.returnTrip?.reachedAt ?? null, backBy: r.returnTrip?.reachedBy ?? null, returnKm: r.returnTrip?.distanceKm ?? null })}
            canSetBack={perms.manage}
            noHospitalPin={settings.general.hospitalLocation?.lat == null}
          />
        )}
        {r.entry?.kind === 'PAST' && status === 'COMPLETED' && <PastEntryCard r={plain(r)} base={base} focus={sp.past === '1'} />}
        {tab === 'overview' && (
          <AiVisitTools
            requestId={id}
            team={[r.primaryStaff, ...(r.secondaryStaff ?? []), r.driver].filter(Boolean).map((p: any) => ({ id: p.id, name: p.name, designation: p.designation ?? (p.role === 'DRIVER' ? 'Driver' : undefined), role: p.role, hasWhatsApp: !!(p.whatsapp || p.phone) }))}
            patient={status === 'CANCELLED' ? undefined : { name: r.patientSnapshot?.name ?? '', consent: patient?.consent?.whatsapp !== false, hasWhatsApp: !!(patient?.whatsapp || patient?.phone || r.patientSnapshot?.phone) }}
          />
        )}
        {tab === 'overview' && (
          <OverviewTab
            r={R}
            patient={plain(patient)}
            people={people}
            sla={sla}
            edit={perms.edit && !['CLOSED', 'CANCELLED'].includes(status) ? <EditRequestButton r={lite} /> : undefined}
            photoCount={(r.visit?.photoIds ?? []).length}
            staffWhatsAppAt={staffWa?.at ? new Date(staffWa.at).toISOString() : null}
            historyCount={logCount}
            household={householdMembers}
            tubes={plain(await tubesForRequest(r))}
            addTests={
              // one more test during the visit: the team or a coordinator, until closed
              !['CLOSED', 'CANCELLED'].includes(status) && (perms.manage || [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].map(String).includes(user.id)) ? (
                <AddTests requestId={id} current={visitTests(r)} cfg={plain(await tubeConfig())} uhid={r.patientSnapshot?.uhid ?? undefined} category={patient?.category ?? undefined} />
              ) : undefined
            }
          />
        )}
        {tab === 'timeline' && <TimelineTab r={R} people={people} sla={sla} />}
        {tab === 'automation' && auto && can(user, 'requests.readAll') && (
          <AutomationTab
            requestId={id}
            plan={plain(auto.plan)}
            templates={plain(auto.templates)}
            suggestedId={auto.suggestedId}
            last={plain(auto.last)}
            activity={plain(auto.activity)}
            canManage={can(user, 'requests.manage')}
            canApprove={can(user, 'messages.approve')}
            canTemplates={can(user, 'templates.manage')}
            waReady={auto.waReady}
            services={serviceCatalog.map((t) => ({ code: t.code, name: t.name }))}
            bodies={auto.bodies}
          />
        )}
        {tab === 'assignment' && <AssignmentTab r={R} people={people} logs={plain(logs)} />}
        {tab === 'checklist' && status !== 'CANCELLED' && <ChecklistFill requestId={id} data={plain(await getChecklist(r, user)) as any} closed={status === 'CLOSED'} />}
        {tab === 'visit' && <VisitTab r={R} people={people} photos={plain(photos)} signature={plain(signature)} prescriptions={plain(prescriptions)} labs={plain(labs)} canDecide={perms.decide} reportHref={reportHref} carToggle={carToggle ? <CarNeededButton {...carToggle} look="link" /> : undefined} editRecords={perms.manage && ['IN_PROGRESS', 'COMPLETED'].includes(status)} />}
        {tab === 'messages' && (
          <MessagesTab
            msgs={plain(msgs)}
            chat={plain(chat)}
            people={people}
            canResend={canResendMessages(user)}
            compose={{ requestId: id, contact: { name: contactP?.name ?? r.patientSnapshot?.name, email: contactP?.email, phone: contactP?.whatsapp || contactP?.phone || r.patientSnapshot?.whatsapp || r.patientSnapshot?.phone }, whatsappLive: waPaired }}
          />
        )}
        {tab === 'invoice' && (
          <H360BillingSheet
            uhid={patient?.uhid ?? r.patientSnapshot?.uhid ?? ''}
            category={patientCategoryLabel(patient?.category)}
            items={(r.testItems ?? []).map((t: any) => ({ code: t.code ?? '', name: t.name, price: t.price ?? 0, dept: t.dept }))}
            plain={(r.tests ?? []).filter((n: string) => !(r.testItems ?? []).some((t: any) => t.name === n))}
            services={(r.services ?? []).map((s: any) => s.name)}
            billedOn={invoiceMatch?.ok && invoiceMatch.lines ? (r.billing?.invoices ?? []).filter((i: any) => !i.replacedBy && i.invoiceNo && i.items?.length).map((i: any) => i.invoiceNo) : []}
          />
        )}
        {tab === 'invoice' && (
          <InvoiceTab
            requestId={id}
            billing={plain({ status: r.billing?.status ?? null, override: r.billing?.statusOverride ?? null, payable: r.billing?.invoiceAmount ?? 0, paid: r.billing?.paidAmount ?? 0, due: r.billing?.dueAmount ?? 0, invoices: r.billing?.invoices ?? [], estimatedFee: r.billing?.estimatedFee ?? null })}
            team={[r.primaryStaff, ...(r.secondaryStaff ?? []), r.driver].filter(Boolean).map((p: any) => ({ id: p.id, name: p.name, role: p.role, phone: p.whatsapp || p.phone }))}
            patient={{ name: r.patientSnapshot?.name ?? '', phone: lite.wa.phone, optOut: lite.wa.optOut }}
            sent={plain(billSent)}
            canEdit={can(user, 'billing.invoice')}
            canSend={can(user, 'billing.invoice') && can(user, 'messages.send')}
            waPaired={waPaired}
            h360={h360On}
            patientUhid={patient?.uhid ?? r.patientSnapshot?.uhid ?? ''}
            match={invoiceMatch ? plain(invoiceMatch) : undefined}
            matchSync={r.billing?.match?.at ? plain({ at: r.billing.match.at, auto: !!r.billing.match.auto, invoiceNos: r.billing.match.invoiceNos ?? [] }) : null}
            matchOff={!!r.billing?.matchOff}
          />
        )}
        {tab === 'attachments' && <AttachmentsTab requestId={id} atts={plain(atts)} people={people} canUpload={perms.edit} me={{ id: user.id, admin: isCoordinator(user) }} />}
        {tab === 'audit' && <AuditTab rows={plain(audits)} />}
        {tab === 'notified' && <NotifiedTab steps={notifySteps} ch={typeof sp.ch === 'string' && ['WHATSAPP', 'EMAIL', 'INAPP'].includes(sp.ch) ? sp.ch : ''} base={base} />}
        {/* Overview: the visit's notes across the full width, under the three cards */}
        {tab === 'overview' && notesCard}
        <div className="px-1 text-[13px] text-[#48608A]">
          Created {dayNum(created)} {time(created)} by {creator} ({String(r.source ?? 'phone').toLowerCase().replace('_', '-')}) · version {r.version ?? 0} · {r.patientSnapshot?.name} · {(r.services ?? []).map((s: any) => s.name).join(', ')}
        </div>
          </div>
        </div>
      </div>
    </AdminPage>
  )
}

/** One message log's state in words, for the wrap-up rows ("sent ✓ 11:18 AM", "waiting in the Outbox"). */
function msgState(m: { status?: string; at?: Date }) {
  const at = m.at ? ` ${time(m.at)}` : ''
  switch (m.status) {
    case 'SENT':
    case 'SENT_CONFIRMED':
    case 'DELIVERED':
    case 'OPENED':
      return `sent ✓${at}`
    case 'PENDING':
      return 'waiting in the Outbox for approval'
    case 'QUEUED':
      return `sending…${at}`
    case 'PREPARED':
      return `opened in WhatsApp${at}`
    case 'FAILED':
      return `failed${at}`
    case 'SKIPPED':
      return `discarded${at}`
    default:
      return `${String(m.status ?? '').toLowerCase()}${at}`
  }
}
