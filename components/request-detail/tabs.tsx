// Server-rendered tabs of the request detail (W04): Overview · Timeline · Assignment · Visit data · Messages · Attachments · Audit.
import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowRight, Banknote, Bell, CalendarClock, Car, CircleDot, ClipboardPlus, Clock, ExternalLink, FileText, Flag, Home, Link2, LogIn, MapPin, Navigation, Mail, MessageCircle, MessageSquare, Paperclip, Phone, ScrollText, Smartphone, Stethoscope, UserRound, UserX, Wallet } from 'lucide-react'
import { ActionButton } from '@/components/client'
import { Avatar, Empty, MapEmbed, StatusChip, Tag, mapsUrl, type Tone } from '@/components/ui'
import { PAYMENT_METHOD_LABEL, ROLE_LABEL, TRANSPORT_MODE_LABEL, type Role } from '@/lib/constants'
import { ServiceBadges } from '@/components/ui/ServiceBadge'
import { TubeGuide, TubeRack } from '@/components/tubes/TubeRack'
import type { TubeNeed } from '@/lib/tubes'
import { addressLine, ago, cx, date, dateTime, dayNum, dur, minutesBetween, phone, taka, time, clock } from '@/lib/format'
import { directionsUrl } from '@/lib/maps'
import { Field, MetricsTable, Panel, Stepper, SubTitle, VitalTiles } from './ui'
import { bytes, GENDER, lifecycleSteps, timingMetrics, vitalRows, who, whoInitials, type People, type Sla, whoPhoto } from './lib'
import { PatientCategoryTags } from '@/components/people/PatientInfoCard'
import { StaffLinks } from './StaffLinks'
import { Expander, EmailPreview, ResendButton, AttachmentUploader, DeleteAttachment } from './widgets'
import { PettyTag } from './actions'
import { AddressChange } from './AddressChange'
import { ChecklistEditor, MedicationAddButton, NotesEditButton, VitalsEntryButton } from './VisitRecordsEdit'
import { ComposeButton } from '@/components/comms/Compose'
import { QuickMessageButton } from '@/components/comms/QuickMessage'
import { billMatch } from '@/lib/services/bill-match'
import type { HouseholdMember } from './Household'
import { HOUSE_TONES, houseTone } from '@/components/board/household'

const card = 'hc-card2'

// ================================================================ Overview
export function OverviewTab({
  r,
  patient,
  people,
  sla,
  edit,
  photoCount,
  staffWhatsAppAt,
  historyCount,
  tubes,
  addTests,
  household,
}: {
  r: any
  patient: any
  people: People
  sla: Sla
  edit?: ReactNode
  photoCount: number
  staffWhatsAppAt: string | null
  historyCount: number
  /** sample visits: the tubes the tests need (lib/services/tubes.ts) */
  tubes?: { needs: TubeNeed[]; unknown: string[]; done: Record<string, boolean>; guide?: import('@/lib/tubes').Tube[]; fresh?: string[] } | null
  /** "+ Add test" during the visit (AddTests), for the team and coordinators until closed */
  addTests?: ReactNode
  /** household visit: every patient at this address on the same trip (lib/services/household.ts householdView) */
  household?: HouseholdMember[] | null
}) {
  const t = r.timeline ?? {}
  const p = patient ?? {}
  const others = (household ?? []).filter((m) => !m.self)
  const ht = others.length && r.household?.key ? HOUSE_TONES[houseTone(String(r.household.key))] : null
  const late = minutesBetween(r.scheduledAt, t.checkInAt)
  // hospital bills on the Invoice tab that still count (a re-billed one is replaced and left out)
  const bills: any[] = (r.billing?.invoices ?? []).filter((b: any) => !b.replacedBy)
  // the bill's lines read and the visit lists the same tests: one list (the bill's) instead of two
  const billed = bills.some((b: any) => b.items?.length)
  const sameAsBill = billed && billMatch(r).ok
  const vit = vitalRows(r.visit?.vitals)
  const list = r.visit?.checklist ?? []
  const ticked = list.filter((c: any) => c.done && c.doneAt).sort((a: any, b: any) => String(b.doneAt).localeCompare(String(a.doneAt)))
  const lastMed = (r.visit?.medications ?? []).at(-1)
  const primary = r.primaryStaff
  const hasVisit = !!t.checkInAt
  return (
    <div className="flex flex-col gap-4">
      <Stepper steps={lifecycleSteps(r, sla)} aside={<ServiceBadges services={r.services} size="lg" label />} />
      <div className="grid gap-3 xl:grid-cols-[1.1fr_1fr_1fr] xl:items-start">
        {/* Patient */}
        <Panel
          title="Patient"
          right={
            r.patientId && (
              <Link href={`/patients/${r.patientId}`}>
                View profile <ArrowRight size={13} strokeWidth={2.6} />
              </Link>
            )
          }
        >
          <div className="flex items-center gap-3.5">
            <Avatar name={r.patientSnapshot?.name} photo={r.patientSnapshot?.photoUrl} size={48} />
            <div className="min-w-0">
              <div className="truncate text-[16px] font-bold leading-[20px]">{p.name ?? r.patientSnapshot?.name}</div>
              <div className="text-[13px] text-[#48608A]">
                {[p.ageYears ?? r.patientSnapshot?.ageYears, GENDER[p.gender ?? r.patientSnapshot?.gender], (p.uhid ?? r.patientSnapshot?.uhid) && `MRN ${p.uhid ?? r.patientSnapshot?.uhid}`, p.bloodGroup].filter((x) => x != null && x !== '').join(' · ')}
              </div>
              <PatientCategoryTags p={p} className="mt-1" />
            </div>
          </div>
          {/* household visit: the other patients at this address, done on the same trip */}
          {ht && (
            <div className="mt-3.5 rounded-xl px-3 py-2.5" style={{ background: ht.bg, boxShadow: `inset 0 0 0 1.5px ${ht.ring}` }}>
              <div className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: ht.text }}>
                <Home size={14} strokeWidth={2.5} className="flex-none" /> Household visit · {others.length + 1} patients
              </div>
              <div className="text-[11.5px] font-medium" style={{ color: ht.text, opacity: 0.8 }}>
                Same address, one trip
              </div>
              <div className="mt-2 flex flex-col gap-2 border-l-[3px] pl-2.5" style={{ borderColor: ht.rail }}>
                {others.map((m) => (
                  <Link key={m.id} href={`/requests/${m.id}`} className="group min-w-0">
                    <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
                      <Link2 size={13} strokeWidth={2.5} className="flex-none" style={{ color: ht.rail }} />
                      <span className="flex-none rounded-md bg-navy px-1.5 py-px text-[11px] font-bold text-white">#{m.requestNo.split('-').pop()}</span>
                      <span className="min-w-0 truncate font-semibold text-slate-800 group-hover:text-primary-700 group-hover:underline" title={m.name}>
                        {m.name}
                      </span>
                    </div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 pl-[19px] text-[12px] text-slate-500">
                      <StatusChip status={m.status} sm />
                      {m.services && <span className="min-w-0 truncate">{m.services}</span>}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
            <Field k="Phone" icon={<Phone size={13} strokeWidth={2.4} />}>
              <span className="whitespace-nowrap">{phone(p.phone ?? r.patientSnapshot?.phone)}</span>
              {p.altPhone && <div className="text-slate-500">{phone(p.altPhone)}</div>}
            </Field>
            <Field k="Requester" icon={<UserRound size={13} strokeWidth={2.4} />}>
              {r.requester?.type === 'SELF' || !r.requester?.name
                ? r.requester?.type === 'STAFF'
                  ? 'Staff'
                  : 'Self'
                : (
                  <>
                    {r.requester.name}
                    {r.requester.relation ? ` (${r.requester.relation})` : ''}
                    {r.requester.phone && <span className="block whitespace-nowrap text-[#5B6B86]">{phone(r.requester.phone)}</span>}
                  </>
                )}
            </Field>
            <Field k="Address" icon={<MapPin size={13} strokeWidth={2.4} />}>
              {p.address?.full ? addressLine('', p.address) : r.patientSnapshot?.address || '—'}
              <AddressChange requestId={String(r._id)} canEdit={!!edit} />
            </Field>
            <Field k="Landmark" icon={<Flag size={13} strokeWidth={2.4} />}>{p.address?.landmark || '—'}</Field>
            {/* allergies and consent stand out in their own soft box */}
            <div className="col-span-2 grid grid-cols-2 gap-3 rounded-[10px] bg-[#F4F7FB] px-3 py-2">
            <Field k="Allergies">
              {(r.clinical?.allergies?.length ? r.clinical.allergies : p.allergies)?.length ? <span className="font-bold text-[#B91C1C]">{(r.clinical?.allergies?.length ? r.clinical.allergies : p.allergies).join(', ')}</span> : 'None known'}
            </Field>
            <Field k="Consent">
              WhatsApp {p.consent?.whatsapp === false ? '✕' : '✓'} · Email {p.consent?.email === false ? '✕' : '✓'}
              {p.consent?.at && ` (${time(p.consent.at)})`}
            </Field>
            </div>
            {(p.guardian?.name || p.guardian?.phone) && (
              <Field k="Emergency contact" className="col-span-2">
                {p.guardian.name}
                {p.guardian.relation && ` (${p.guardian.relation})`}
                {p.guardian.phone && ` · ${phone(p.guardian.phone)}`}
              </Field>
            )}
            {p.email && <Field k="Email">{p.email}</Field>}
            {(p.religion || p.maritalStatus) && <Field k="Religion · marital">{[p.religion, p.maritalStatus].filter(Boolean).join(' · ')}</Field>}
          </div>
          <VisitMap intake={r.intake} lat={p.address?.lat} lng={p.address?.lng} address={p.address?.full ? [p.address.full, p.address.landmark, p.address.area].filter(Boolean).join(', ') : r.patientSnapshot?.address} />
          <div className="mt-3 border-t border-[#DDE5F0] pt-2.5">
            <div className="text-[12px] font-medium text-[#5B6B86]">Chief complaint</div>
            <div className="mt-0.5 text-[13px] leading-[18px] text-[#0C1B3F]">
              {r.clinical?.complaint || '—'}
              {r.clinical?.referringDoctor && ` Referred by ${r.clinical.referringDoctor}.`}
            </div>
            {r.clinical?.notes && <div className="mt-1.5 text-[13px] leading-[19px] text-slate-500">{r.clinical.notes}</div>}
          </div>
        </Panel>

        {/* Service & schedule + timing metrics */}
        <Panel title="Service & schedule" tone="teal" right={edit}>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
            <Field k="Service" tone="teal" icon={<Stethoscope size={13} strokeWidth={2.4} />}>{(r.services ?? []).map((s: any) => s.name).join(', ') || '—'}</Field>
            <Field k="Planned duration" tone="violet" icon={<Clock size={13} strokeWidth={2.4} />}>{dur(r.expectedDurationMin ?? 45)}</Field>
            <Field k="Scheduled" tone="blue" icon={<CalendarClock size={13} strokeWidth={2.4} />}>
              {r.scheduledAt ? `${dateTime(r.scheduledAt)}${r.slot ? ` (slot ${clock(r.slot)})` : ''}` : r.preferred?.date ? `Preferred ${r.preferred.date}${r.preferred.slot ? ` · ${clock(r.preferred.slot)}` : ''}` : 'Not set'}
            </Field>
            <Field k="Checked in" tone="green" icon={<LogIn size={13} strokeWidth={2.4} />}>{t.checkInAt ? `${time(t.checkInAt)} · ${late != null && late > 0 ? `+${late} min` : 'on time'}` : '—'}</Field>
            <Field k="Fee" tone="amber" icon={<Banknote size={13} strokeWidth={2.4} />}>
              {[
                // the hospital bills on the Invoice tab win over the amount typed at check-out
                taka(bills.length ? r.billing?.invoiceAmount ?? bills.reduce((a: number, b: any) => a + (b.payable ?? 0), 0) : r.billing?.billAmount ?? r.billing?.estimatedFee),
                bills.length > 0 && (r.billing?.dueAmount ?? 0) > 0 && `due ${taka(r.billing.dueAmount)}`,
                r.billing?.method && PAYMENT_METHOD_LABEL[r.billing.method as 'CASH'],
                r.billing?.status === 'PAID' ? 'paid' : r.billing?.status === 'PARTIAL' ? 'partly paid' : r.billing?.status === 'DUE' ? 'due' : r.billing?.status === 'WAIVED' ? 'waived' : 'pending',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Field>
            <Field k="Source" tone="blue" icon={<ClipboardPlus size={13} strokeWidth={2.4} />}>
              {[r.source ? r.source.charAt(0) + r.source.slice(1).toLowerCase().replace('_', '-') : null, r.createdByUser ? ROLE_LABEL[r.createdByUser.role as Role] ?? r.createdByUser.name : null].filter(Boolean).join(' · ')}
            </Field>
            {bills.length > 0 && (
              <Field k={`${sameAsBill ? 'Services & tests · billed' : 'Billed services'} · ${bills.map((b: any) => b.invoiceNo).join(', ')}`} className="col-span-2">
                {bills.some((b: any) => b.items?.length) ? (
                  bills.flatMap((b: any) =>
                    (b.items ?? []).map((it: any, i: number) => {
                      const net = it.amount ?? (it.rate != null ? it.rate * (it.qty || 1) - (it.discount ?? 0) : null)
                      return (
                        <div key={`${b._id}-${i}`} className="flex gap-2">
                          {sameAsBill && <span className="w-[76px] flex-none truncate font-mono text-[12px] font-semibold text-primary-700">{it.code || '—'}</span>}
                          <span className="min-w-0 flex-1">
                            {it.name}
                            {(it.qty ?? 1) > 1 && <span className="text-slate-500"> × {it.qty}</span>}
                          </span>
                          {(it.discount ?? 0) > 0 && it.rate != null && <span className="text-[12px] text-slate-400 line-through">{taka(it.rate * (it.qty || 1))}</span>}
                          <span className="font-semibold">{taka(net)}</span>
                        </div>
                      )
                    }),
                  )
                ) : (
                  <span className="text-slate-500">Bill lines not read yet · see the Invoice tab</span>
                )}
              </Field>
            )}
            {billed && !sameAsBill && (
              <div className="col-span-2 rounded-lg bg-[#FFFBEB] px-3 py-2 text-[12.5px] text-[#92400E] ring-1 ring-[#FDE68A]">
                The visit&rsquo;s list below is not the same as the bill.{' '}
                <Link href={`/requests/${r._id}?tab=invoice`} className="font-bold underline">
                  Make it match on the Invoice tab
                </Link>
              </div>
            )}
            {r.tests?.length > 0 && !sameAsBill && (
              <div className="col-span-2 overflow-hidden rounded-[10px] bg-white text-[13px] ring-1 ring-[#DDE5F0]">
                <div className="bg-[#EDF2F9] px-3 py-1 text-[12px] font-semibold text-[#33476B]">Tests / procedures</div>
                {(r.testItems ?? []).length > 0 ? (
                  <>
                    {r.testItems.map((t: any) => (
                      <div key={`${t.code}-${t.name}`} className="flex gap-2 px-3 py-1 odd:bg-[#F4F7FB]">
                        <span className="w-[66px] flex-none font-mono text-[12px] font-medium text-[#5B6B86]">{t.code || '—'}</span>
                        <span className="min-w-0 flex-1">
                          {t.name}
                          {t.addedAt && <span className="ml-1.5 rounded-full bg-[#FEF3C7] px-1.5 text-[10.5px] font-bold text-[#B45309]" title={`Added during the visit by ${t.addedByName ?? 'staff'}`}>added {time(t.addedAt)}{t.addedByName ? ` · ${t.addedByName.split(' ')[0]}` : ''}</span>}
                        </span>
                        <span className="font-semibold">{taka(t.price)}</span>
                      </div>
                    ))}
                    {r.tests.filter((n: string) => !r.testItems.some((t: any) => t.name === n)).length > 0 && (
                      <div className="px-3 py-1.5 text-[#48608A]">{r.tests.filter((n: string) => !r.testItems.some((t: any) => t.name === n)).join(' · ')}</div>
                    )}
                  </>
                ) : (
                  <div className="px-3 py-2">{r.tests.join(' · ')}</div>
                )}
              </div>
            )}
            {(r.testsAdded ?? []).length > 0 && (
              <div className="col-span-2 -mt-1 text-[12px] text-[#B45309]">
                Typed during the visit: {r.testsAdded.map((t: any) => `${t.name} (${time(t.at)}${t.byName ? ` · ${t.byName.split(' ')[0]}` : ''})`).join(' · ')}
              </div>
            )}
            {addTests && <div className="col-span-2">{addTests}</div>}
            {r.transport?.needed && (
              <Field k="Transport" className="col-span-2">
                {r.transport.mode ? TRANSPORT_MODE_LABEL[r.transport.mode as 'UNICO_CAR'] : 'Requested'}
                {r.vehicle && ` · ${r.vehicle.name} ${r.vehicle.plate}`}
                {r.driver && ` · ${r.driver.name}`}
              </Field>
            )}
          </div>
          <div className="mt-3.5 text-[13.5px] font-semibold">Timing metrics</div>
          <MetricsTable rows={timingMetrics(r, sla)} className="mt-2" />
        </Panel>

        {/* Assignment + live visit data */}
        <Panel
          title="Assignment"
          right={
            <Link href="?tab=assignment" scroll={false}>
              History · {historyCount} <ArrowRight size={13} strokeWidth={2.6} />
            </Link>
          }
        >
          {primary ? (
            <>
              <div className="flex items-center gap-2.5 rounded-[10px] bg-[#F4F7FB] p-2.5">
                <Avatar name={primary.name} photo={primary.photoUrl} size={42} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">{primary.name}</div>
                  <div className="text-[12.5px] text-[#48608A]">{[primary.designation ?? ROLE_LABEL[primary.role as Role], primary.employeeId, phone(primary.phone)].filter(Boolean).join(' · ')}</div>
                </div>
                <StatusChip status={t.acceptedAt || r.assignment?.acceptedAt ? 'ACCEPTED' : 'ASSIGNED'} sm label={t.acceptedAt || r.assignment?.acceptedAt ? 'ACCEPTED' : 'AWAITING'} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 [&>*:nth-child(even)]:border-l [&>*:nth-child(even)]:border-[#DDE5F0] [&>*:nth-child(even)]:pl-3">
                <Field k="Assigned by">{r.assignment?.assignedBy ? `${who(people, r.assignment.assignedBy)} · ${time(r.assignment.assignedAt ?? t.assignedAt)}` : '—'}</Field>
                <Field k="Accepted">
                  {r.assignment?.acceptedAt ?? t.acceptedAt
                    ? `${time(r.assignment?.acceptedAt ?? t.acceptedAt)} (${dur(minutesBetween(t.assignedAt, r.assignment?.acceptedAt ?? t.acceptedAt))})`
                    : r.assignment?.respondBy
                      ? `Respond by ${time(r.assignment.respondBy)}`
                      : '—'}
                </Field>
                <Field k="Secondary">{r.secondaryStaff?.length ? r.secondaryStaff.map((s: any) => (s.supporting ? `${s.name} (supporting)` : s.name)).join(', ') : '—'}</Field>
                <Field k="Notify">Push ✓{staffWhatsAppAt ? ` · WhatsApp ✓ ${time(staffWhatsAppAt)}` : ' · WhatsApp —'}</Field>
              </div>
              {!['CANCELLED', 'CLOSED', 'COMPLETED'].includes(r.status) && (
                <StaffLinks requestId={String(r._id)} team={[primary, ...(r.secondaryStaff ?? [])].filter((x: any) => x?.id).map((x: any) => ({ id: String(x.id), name: x.name }))} />
              )}
            </>
          ) : (
            <div className="rounded-[10px] border border-dashed border-[#A9BCD6] bg-[#F4F7FB] px-4 py-4 text-center">
              <UserX size={22} className="mx-auto text-[#5B6B86]" />
              <div className="mt-1 text-[14px] font-bold">Not assigned yet</div>
              <div className="text-[12.5px] text-[#48608A]">
                {r.status === 'CONFIRMED' ? 'Use Assign to pick the care team.' : ['NEW', 'VERIFIED'].includes(r.status) ? 'Confirm the request first, then assign.' : 'No care team on this request.'}
              </div>
            </div>
          )}
          {r.assignment?.instructions && (
            <div className="mt-3.5">
              <div className="text-[12px] font-medium text-[#5B6B86]">Instructions</div>
              <div className="mt-0.5 text-[13px] leading-[18px] text-[#0C1B3F]">{r.assignment.instructions}</div>
            </div>
          )}
          <div className="mt-3 rounded-[10px] border border-[#DDE5F0] bg-[#F7F9FC] px-3 py-2.5">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0C1B3F]">
            <span className="hc-pulse size-2 rounded-full bg-[#0C9A4B]" /> Live visit data
          </div>
          {hasVisit ? (
            <div className="mt-1.5 flex flex-col gap-1 text-[13px]">
              <div className="flex gap-3">
                <div className="w-[92px] flex-none font-medium text-[#5B6B86]">Vitals{r.visit?.vitals?.recordedAt ? ` · ${time(r.visit.vitals.recordedAt)}` : ''}</div>
                <div className="flex-1">
                  {vit.length
                    ? vit.filter((v) => v.key !== 'weightKg' && v.key !== 'painScore').map((v, i) => (
                        <span key={v.key}>
                          {i > 0 && ' · '}
                          {v.key === 'bp' ? 'BP' : v.key === 'pulse' ? 'P' : v.key === 'tempC' ? 'T' : v.label}{' '}
                          {v.abnormal ? <b className="text-[#B45309]">{v.value}</b> : v.value}
                        </span>
                      ))
                    : 'Not recorded'}
                </div>
              </div>
              <div className="flex gap-3">
                <div className="w-[92px] flex-none font-medium text-[#5B6B86]">Checklist</div>
                <div className="flex-1">
                  {list.filter((c: any) => c.done).length} / {list.length}
                  {ticked[0] && ` · last tick ${time(ticked[0].doneAt)} ${ticked[0].label}`}
                </div>
              </div>
              <div className="flex gap-3">
                <div className="w-[92px] flex-none font-medium text-[#5B6B86]">Medication</div>
                <div className="flex-1">{lastMed ? [lastMed.drug, lastMed.dose, lastMed.route, lastMed.time].filter(Boolean).join(' · ') : '—'}</div>
              </div>
              <div className="flex gap-3">
                <div className="w-[92px] flex-none font-medium text-[#5B6B86]">Photos</div>
                <div className="flex-1">{photoCount ? `${photoCount} uploaded` : 'None yet'}</div>
              </div>
              {t.checkOutAt && (
                <div className="flex gap-3">
                  <div className="w-[92px] flex-none font-medium text-[#5B6B86]">Check-out</div>
                  <div className="flex-1">
                    {time(t.checkOutAt)} · {dur(r.visit?.durationMin)}
                  </div>
                </div>
              )}
              {['COMPLETED', 'CLOSED'].includes(r.status) && (
                <div className="flex gap-3">
                  <div className="w-[92px] flex-none font-medium text-[#5B6B86]">Feedback</div>
                  <div className="flex-1">
                    {r.feedback?.rating ? (
                      <span title={r.feedback.comment ?? undefined}>
                        <b className="text-[#B45309]">{'★'.repeat(r.feedback.rating)}</b>
                        <span className="text-slate-300">{'★'.repeat(5 - r.feedback.rating)}</span> {r.feedback.rating}/5{r.feedback.comment ? ` · “${String(r.feedback.comment).slice(0, 60)}${String(r.feedback.comment).length > 60 ? '…' : ''}”` : ''}
                      </span>
                    ) : (
                      <span className="text-slate-400">Waiting for the patient</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-1 text-[12.5px] leading-[17px] text-[#5B6B86]">Vitals, checklist ticks, medication and photos appear here live once the team checks in.</div>
          )}
          </div>
        </Panel>
      </div>
      {tubes && (tubes.needs.length > 0 || tubes.unknown.length > 0) && (
        <Panel
          title={`Tubes to collect · ${tubes.needs.reduce((a, n) => a + n.count, 0)}${Object.keys(tubes.done).length ? ` · ${tubes.needs.filter((n) => tubes.done[n.tube.key]).length} collected` : ''}`}
          right={
            <span className="flex items-center gap-4">
              {addTests}
              <Link href={`/print/tubes/${r._id}`} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary-700 hover:underline">
                <FileText size={14} /> Print tube slip &amp; labels
              </Link>
            </span>
          }
        >
          <div className="mt-3">
            <TubeRack needs={tubes.needs} unknown={tubes.unknown} done={tubes.done} fresh={tubes.fresh} />
            {tubes.guide && (
              <div className="mt-3">
                <TubeGuide tubes={tubes.guide} />
              </div>
            )}
          </div>
        </Panel>
      )}
    </div>
  )
}

// ================================================================ Timeline
type Ev = { at: string; label: ReactNode; sub?: ReactNode; tone?: 'g' | 'b' | 'a' | 'r' | 's'; by?: string }
const TONE_DOT = { g: 'bg-[#16A34A]', b: 'bg-primary', a: 'bg-[#F59E0B]', r: 'bg-[#DC2626]', s: 'bg-slate-400' }

export function TimelineTab({ r, people, sla }: { r: any; people: People; sla: Sla }) {
  const t = r.timeline ?? {}
  const ev: Ev[] = []
  const push = (at: any, e: Omit<Ev, 'at'>) => at && ev.push({ at: new Date(at).toISOString(), ...e })
  push(t.requestedAt, { label: 'Request created', sub: `${r.source ?? ''} · by ${who(people, r.createdBy)}`, tone: 'b' })
  push(t.verifiedAt, { label: 'Verified', tone: 'b' })
  push(t.confirmedAt, { label: 'Confirmed', sub: r.scheduledAt ? `Visit ${dateTime(r.scheduledAt)}` : undefined, tone: 'b' })
  push(t.assignedAt, { label: `Assigned to ${r.primaryStaff?.name ?? 'staff'}`, sub: r.assignment?.assignedBy ? `by ${who(people, r.assignment.assignedBy)}` : undefined, tone: 'b' })
  for (const d of r.assignment?.declines ?? []) push(d.at, { label: `Declined by ${who(people, d.staffId)}`, sub: [d.reason, d.note].filter(Boolean).join(' · '), tone: 'r' })
  push(t.acceptedAt, { label: 'Accepted', sub: r.primaryStaff?.name, tone: 'g' })
  push(t.enRouteAt, { label: 'Started journey', tone: 'b' })
  push(t.checkInAt, {
    label: 'Checked in',
    sub: [
      (() => {
        const l = minutesBetween(r.scheduledAt, t.checkInAt)
        return l == null ? null : l > sla.lateAfterMin ? `${l} min late` : l > 0 ? `+${l} min` : 'on time'
      })(),
      r.visit?.checkIn?.lat != null ? `GPS ${r.visit.checkIn.lat.toFixed(4)}, ${r.visit.checkIn.lng.toFixed(4)}${r.visit.checkIn.accuracyM ? ` ±${Math.round(r.visit.checkIn.accuracyM)} m` : ''}` : null,
    ]
      .filter(Boolean)
      .join(' · '),
    tone: 'g',
  })
  for (const c of r.visit?.checklist ?? []) if (c.done && c.doneAt) push(c.doneAt, { label: `Ticked · ${c.label}`, sub: [who(people, c.doneBy), c.note].filter(Boolean).join(' · '), tone: 's' })
  push(r.returnTrip?.reachedAt, { label: 'Back at hospital', sub: r.returnTrip?.reachedBy === 'manual' ? 'set by coordinator' : r.returnTrip?.reachedBy === 'button' ? 'Reached hospital button' : r.returnTrip?.reachedBy === 'geofence' ? 'arrived (GPS)' : undefined, tone: 'g' })
  for (const c of r.visit?.afterChecklist ?? []) if (c.done && c.doneAt) push(c.doneAt, { label: `After return · ${c.label}`, sub: [who(people, c.doneBy), c.note].filter(Boolean).join(' · '), tone: 'g' })
  if (r.visit?.vitals?.recordedAt)
    push(r.visit.vitals.recordedAt, {
      label: r.visit.vitals.abnormal?.length ? 'Vitals recorded · abnormal' : 'Vitals recorded',
      sub: vitalRows(r.visit.vitals)
        .map((v) => `${v.label} ${v.value}`)
        .join(' · '),
      tone: r.visit.vitals.abnormal?.length ? 'a' : 's',
    })
  for (const m of r.visit?.medications ?? []) push(m.at, { label: `Medication · ${m.drug}`, sub: [m.dose, m.route, who(people, m.by)].filter(Boolean).join(' · '), tone: 's' })
  if (r.visit?.confirmation?.at) push(r.visit.confirmation.at, { label: `Patient confirmation · ${r.visit.confirmation.type}`, sub: [r.visit.confirmation.name, r.visit.confirmation.relation].filter(Boolean).join(' · '), tone: 's' })
  for (const p of r.pettyCash ?? []) {
    push(p.requestedAt, { label: `Petty cash requested · ${taka(p.amount)}`, sub: `${p.purpose} · ${who(people, p.requestedBy)}`, tone: 'a' })
    if (p.decidedAt) push(p.decidedAt, { label: `Petty cash ${p.status.toLowerCase()}`, sub: who(people, p.decidedBy), tone: p.status === 'APPROVED' ? 'g' : 'r' })
  }
  for (const l of r.transport?.legs ?? []) if (l.at) push(l.at, { label: `Trip · ${l.label}`, sub: r.driver?.name, tone: 's' })
  push(t.checkOutAt, { label: 'Checked out', sub: `Duration ${dur(r.visit?.durationMin)}${r.visit?.overtimeMin ? ` · overtime ${r.visit.overtimeMin} min` : ''}`, tone: 'g' })
  push(t.completedAt, { label: 'Visit completed · report generated', tone: 'g' })
  push(t.closedAt, { label: 'Closed', sub: r.billing?.invoiceNo ? `Invoice ${r.billing.invoiceNo} · ${taka(r.billing.invoiceAmount)}` : undefined, tone: 'g' })
  for (const x of r.reschedules ?? []) push(x.at, { label: 'Rescheduled', sub: `${x.from ? dateTime(x.from) : '—'} → ${dateTime(x.to)}${x.reason ? ` · ${x.reason}` : ''} · by ${who(people, x.by)}`, tone: 'a' })
  push(t.cancelledAt ?? r.cancellation?.at, { label: 'Cancelled', sub: [r.cancellation?.reason, r.cancellation?.by && `by ${who(people, r.cancellation.by)}`].filter(Boolean).join(' · '), tone: 'r' })
  ev.sort((a, b) => a.at.localeCompare(b.at))

  return (
    <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
      <section className={cx(card, 'p-5')}>
        <div className="text-[15px] font-bold">Timeline</div>
        <div className="mt-0.5 text-[13px] text-slate-500">Every server time stamp, in Dhaka time</div>
        {ev.length === 0 ? (
          <Empty title="No events yet" />
        ) : (
          <ol className="mt-4">
            {ev.map((e, i) => (
              <li key={i} className="flex gap-3">
                <div className="w-[118px] flex-none pt-px text-right text-[12.5px] text-slate-500">
                  <div className="font-semibold text-slate-700">{time(e.at)}</div>
                  <div className="text-[11.5px]">{dayNum(e.at)}</div>
                </div>
                <div className="flex flex-none flex-col items-center">
                  <div className={cx('mt-1 size-2.5 rounded-full', TONE_DOT[e.tone ?? 's'])} />
                  {i < ev.length - 1 && <div className="w-0.5 flex-1 bg-slate-200" />}
                </div>
                <div className="min-w-0 flex-1 pb-4">
                  <div className="text-[13.5px] font-semibold">{e.label}</div>
                  {e.sub && <div className="text-[12.5px] text-slate-500">{e.sub}</div>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <div className="flex min-w-0 flex-col gap-5">
        <section className={cx(card, 'p-5')}>
          <div className="text-[15px] font-bold">Timing metrics</div>
          <div className="mt-0.5 text-[13px] text-slate-500">Targets from Settings · SLA</div>
          <MetricsTable rows={timingMetrics(r, sla, true)} className="mt-3" />
        </section>
        <section className={cx(card, 'p-5')}>
          <div className="text-[15px] font-bold">Device stamps</div>
          <div className="mt-0.5 text-[13px] text-slate-500">Phone time vs server time for field actions (offline-safe)</div>
          {(r.deviceStamps ?? []).length === 0 ? (
            <div className="mt-3 text-[13px] text-slate-400">No device stamps recorded</div>
          ) : (
            <div className="mt-3 flex flex-col">
              {r.deviceStamps.map((d: any, i: number) => (
                <div key={i} className="flex items-center gap-3 border-t border-slate-100 py-2 text-[13px] first:border-t-0">
                  <div className="w-[96px] flex-none font-semibold capitalize">{String(d.event).replace('_', ' ')}</div>
                  <div className="flex-1 text-slate-600">
                    device {dateTime(d.deviceAt)} · {who(people, d.by)}
                  </div>
                  {d.offline ? <Tag tone="amber">offline</Tag> : <Tag tone="green">online</Tag>}
                </div>
              ))}
            </div>
          )}
        </section>
        <section className={cx(card, 'p-5')}>
          <div className="text-[15px] font-bold">Reschedule history</div>
          {(r.reschedules ?? []).length === 0 ? (
            <div className="mt-3 text-[13px] text-slate-400">Never rescheduled</div>
          ) : (
            <div className="mt-3 flex flex-col">
              {r.reschedules.map((x: any, i: number) => (
                <div key={i} className="border-t border-slate-100 py-2 text-[13px] first:border-t-0">
                  <div className="font-semibold">
                    {x.from ? dateTime(x.from) : '—'} → {dateTime(x.to)}
                    {x.slot && ` (${clock(x.slot)})`}
                  </div>
                  <div className="text-slate-500">
                    {x.reason} · {who(people, x.by)} · {dateTime(x.at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

// ================================================================ Assignment
const LOG_TONE: Record<string, Tone> = { ASSIGN: 'violet', REASSIGN: 'indigo', ACCEPT: 'green', ACCEPT_BY_OVERRIDE: 'green', DECLINE: 'red', TIMEOUT: 'amber', HANDOVER: 'orange' }

export function AssignmentTab({ r, people, logs }: { r: any; people: People; logs: any[] }) {
  const team = [r.primaryStaff && { ...r.primaryStaff, primary: true }, ...(r.secondaryStaff ?? [])].filter(Boolean)
  const declines = r.assignment?.declines ?? []
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Current team" right={<span className="text-[13px] text-slate-500">Care team number · {r.assignment?.teamSize ?? team.length ?? 1}</span>}>
          {team.length === 0 ? (
            <Empty icon={<UserX size={24} />} title="No care team" sub={r.status === 'CONFIRMED' ? 'This request is waiting for assignment.' : 'Nobody is assigned to this request.'} />
          ) : (
            <div className="flex flex-col gap-2">
              {team.map((s: any) => (
                <div key={s.id} className="flex items-center gap-3 rounded-[10px] bg-slate-50 p-3">
                  <Avatar name={s.name} photo={s.photoUrl} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-bold">{s.name}</div>
                    <div className="truncate text-[12px] text-slate-500">{[s.designation ?? ROLE_LABEL[s.role as Role], s.employeeId, phone(s.phone)].filter(Boolean).join(' · ')}</div>
                  </div>
                  <Tag tone={s.primary ? 'blue' : 'violet'}>{s.primary ? 'Primary' : s.supporting ? 'Supporting' : 'Secondary'}</Tag>
                </div>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Field k="Assigned by">{r.assignment?.assignedBy ? `${who(people, r.assignment.assignedBy)} · ${dateTime(r.assignment.assignedAt)}` : '—'}</Field>
                <Field k="Accepted">{r.assignment?.acceptedAt ? dateTime(r.assignment.acceptedAt) : r.assignment?.respondBy ? `Respond by ${time(r.assignment.respondBy)}` : '—'}</Field>
                {r.assignment?.instructions && (
                  <Field k="Instructions" className="col-span-2">
                    {r.assignment.instructions}
                  </Field>
                )}
              </div>
            </div>
          )}
        </Panel>
        <Panel title={`Declines · ${declines.length}`}>
          {declines.length === 0 ? (
            <div className="text-[13px] text-slate-400">No one has declined this visit</div>
          ) : (
            <div className="flex flex-col">
              {declines.map((d: any, i: number) => (
                <div key={i} className="flex items-start gap-3 border-t border-slate-100 py-2.5 first:border-t-0">
                  <Avatar name={who(people, d.staffId)} photo={whoPhoto(people, d.staffId)} size={32} tone="slate" />
                  <div className="min-w-0 flex-1 text-[13px]">
                    <div className="font-semibold">{who(people, d.staffId)}</div>
                    <div className="text-slate-500">
                      <span className="font-semibold text-[#B91C1C]">{d.reason}</span>
                      {d.note && ` · ${d.note}`}
                    </div>
                  </div>
                  <div className="text-[12px] text-slate-500">{dateTime(d.at)}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <section className={cx(card, 'overflow-hidden')}>
        <div className="px-5 pt-5 text-[15px] font-bold">Assignment history</div>
        <div className="px-5 pb-3 text-[13px] text-slate-500">Every assign, reassign, accept, decline and timeout</div>
        <div className="grid h-11 grid-cols-[140px_150px_1fr_1fr_120px] items-center border-y border-slate-200 bg-slate-50 px-5 text-[11.5px] font-bold uppercase tracking-[.05em] text-slate-500">
          <div>When</div>
          <div>Action</div>
          <div>Staff</div>
          <div>Reason / note</div>
          <div>By</div>
        </div>
        {logs.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-400">No assignment activity yet</div>
        ) : (
          logs.map((l) => (
            <div key={l._id} className="grid min-h-12 grid-cols-[140px_150px_1fr_1fr_120px] items-center border-t border-slate-100 px-5 py-2 text-[13px] first:border-t-0">
              <div className="text-slate-600">{dateTime(l.at)}</div>
              <div>
                <Tag tone={LOG_TONE[l.action] ?? 'slate'}>{l.action === 'ACCEPT_BY_OVERRIDE' ? 'FORCE ACCEPTED' : l.action}</Tag>
              </div>
              <div className="min-w-0 pr-3">
                {l.fromStaffId && l.toStaffId ? (
                  <>
                    <span className="text-slate-500">{who(people, l.fromStaffId)}</span> → <b>{who(people, l.toStaffId)}</b>
                  </>
                ) : (
                  <b>{who(people, l.toStaffId ?? l.fromStaffId)}</b>
                )}
              </div>
              <div className="min-w-0 truncate pr-3 text-slate-600">{l.reason || '—'}</div>
              <div className="truncate text-slate-600">{who(people, l.by)}</div>
            </div>
          ))
        )}
      </section>
    </div>
  )
}

// ================================================================ Visit data
export function VisitTab({
  r,
  people,
  photos,
  signature,
  prescriptions,
  labs,
  canDecide,
  reportHref,
  carToggle,
  editRecords = false,
}: {
  r: any
  people: People
  photos: any[]
  signature: any | null
  prescriptions: any[]
  labs: any[]
  canDecide: boolean
  reportHref: string | null
  /** "Add Unico car" / "Remove car" (shown to those who may change it, before the visit is done) */
  carToggle?: ReactNode
  /** an admin may fill the checklist and notes for the staff (from check-in until the visit is closed) */
  editRecords?: boolean
}) {
  const v = r.visit ?? {}
  const list = v.checklist ?? []
  const vit = vitalRows(v.vitals)
  const b = r.billing ?? {}
  const started = !!r.timeline?.checkInAt
  const match = b.billAmount != null && b.invoiceAmount != null ? Math.round(b.billAmount) === Math.round(b.invoiceAmount) : null
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <Panel title={`Checklist · ${list.filter((c: any) => c.done).length} / ${list.length}`} right={<span className="text-[12px] text-slate-500">* mandatory</span>}>
          {editRecords ? (
            <ChecklistEditor
              visitDay={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(r.timeline?.checkInAt ?? r.scheduledAt ?? Date.now()))}
              requestId={String(r._id)}
              staffName={r.primaryStaff?.name ?? null}
              items={list.map((c: any) => ({ key: c.key, label: c.label, mandatory: !!c.mandatory, adHoc: !!c.adHoc, done: !!c.done, doneAt: c.doneAt ? String(c.doneAt) : null, note: c.note ?? null, untickReason: c.untickReason ?? null, by: whoInitials(people, c.doneBy) || undefined }))}
            />
          ) : list.length === 0 ? (
            <div className="text-[13px] text-slate-400">No checklist for this service</div>
          ) : (
            <div className="flex flex-col">
              {list.map((c: any) => (
                <div key={c.key} className="flex items-start gap-3 border-t border-slate-100 py-2 text-[13px] first:border-t-0">
                  <div className={cx('mt-px flex size-5 flex-none items-center justify-center rounded-md text-[12px] font-bold', c.done ? 'bg-[#16A34A] text-white' : 'border-2 border-slate-300')}>{c.done ? '✓' : ''}</div>
                  <div className="min-w-0 flex-1">
                    <div className={cx('font-semibold', !c.done && 'text-slate-500')}>
                      {c.label}
                      {c.mandatory && <span className="text-[#DC2626]"> *</span>}
                      {c.adHoc && <span className="ml-1.5 rounded bg-slate-100 px-1 text-[10.5px] font-bold text-slate-500">AD-HOC</span>}
                    </div>
                    {c.note && <div className="text-slate-500">{c.note}</div>}
                    {c.untickReason && !c.done && <div className="text-[#B45309]">Unticked: {c.untickReason}</div>}
                  </div>
                  <div className="whitespace-nowrap text-right text-slate-500">{c.done ? `${time(c.doneAt)} · ${whoInitials(people, c.doneBy) || '—'}` : '—'}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel
          title={`Vitals${v.vitals?.recordedAt ? ` · ${time(v.vitals.recordedAt)}` : ''}`}
          right={
            <span className="flex items-center gap-3">
              {v.vitals?.recordedBy && <span className="text-[12px] text-slate-500">by {who(people, v.vitals.recordedBy)}</span>}
              {editRecords && <VitalsEntryButton requestId={String(r._id)} visitDay={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(r.timeline?.checkInAt ?? r.scheduledAt ?? Date.now()))} current={v.vitals ?? null} staffName={r.primaryStaff?.name ?? null} />}
            </span>
          }
        >
          {vit.length === 0 ? (
            <div className="text-[13px] text-slate-400">{started ? 'Not recorded yet' : 'Recorded after check-in'}</div>
          ) : (
            <>
              <VitalTiles rows={vit} cols={4} />
              {v.vitals?.flagged && <div className="mt-2 text-[12px] font-semibold text-[#B45309]">Flagged to coordinator and on-call doctor at {time(v.vitals.recordedAt)}.</div>}
            </>
          )}
        </Panel>
        <Panel title={`Medications · ${(v.medications ?? []).length}`} right={editRecords ? <MedicationAddButton requestId={String(r._id)} staffName={r.primaryStaff?.name ?? null} /> : undefined}>
          {(v.medications ?? []).length === 0 ? (
            <div className="text-[13px] text-slate-400">No medication given</div>
          ) : (
            <div className="flex flex-col">
              {v.medications.map((m: any, i: number) => (
                <div key={m._id ?? i} className="grid grid-cols-[1.4fr_1fr_70px_110px] gap-2 border-t border-slate-100 py-2 text-[13px] first:border-t-0">
                  <div className="font-semibold">{m.drug}</div>
                  <div>{m.dose || '—'}</div>
                  <div>{m.route || '—'}</div>
                  <div className="text-right text-slate-500">
                    {m.time || time(m.at)} · {whoInitials(people, m.by)}
                  </div>
                </div>
              ))}
            </div>
          )}
          {(v.consumables ?? []).length > 0 && (
            <>
              <SubTitle className="mt-4">Consumables</SubTitle>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {v.consumables.map((c: any, i: number) => (
                  <Tag key={i}>
                    {c.item} × {c.qty}
                  </Tag>
                ))}
              </div>
            </>
          )}
        </Panel>
        <Panel title="Notes" right={editRecords ? <NotesEditButton requestId={String(r._id)} clinical={v.notes?.clinical} nursing={v.notes?.nursing} remarks={v.remarks} staffName={r.primaryStaff?.name ?? null} /> : undefined}>
          {!v.notes?.clinical && !v.notes?.nursing && !v.remarks ? (
            <div className="text-[13px] text-slate-400">No notes yet</div>
          ) : (
            <div className="flex flex-col gap-3 text-[13px] leading-[19px]">
              {v.notes?.clinical && <Field k="Clinical notes">{v.notes.clinical}</Field>}
              {v.notes?.nursing && <Field k="Nursing notes">{v.notes.nursing}</Field>}
              {v.remarks && <Field k="Remarks">{v.remarks}</Field>}
              {v.notes?.updatedAt && <div className="text-[12px] text-slate-400">Updated {dateTime(v.notes.updatedAt)}</div>}
            </div>
          )}
        </Panel>
        {(prescriptions.length > 0 || labs.length > 0) && (
          <Panel title="Prescription & lab results">
            {prescriptions.map((p) => (
              <div key={p._id} className="mb-3 rounded-lg border border-slate-200 p-3 text-[13px]">
                <div className="flex items-center justify-between">
                  <b>{p.dx || 'Prescription'}</b>
                  <Tag tone={p.status === 'SIGNED' ? 'green' : 'amber'}>{p.status}</Tag>
                </div>
                {(p.items ?? []).map((it: any, i: number) => (
                  <div key={i} className="mt-1 text-slate-700">
                    {it.drug} · {it.dose} {it.duration && `· ${it.duration}`}
                  </div>
                ))}
                {p.advice && <div className="mt-1 text-slate-500">{p.advice}</div>}
              </div>
            ))}
            {labs.map((l) => (
              <div key={l._id} className="flex items-center gap-3 border-t border-slate-100 py-2 text-[13px] first:border-t-0">
                <div className="min-w-0 flex-1 font-semibold">{l.test}</div>
                <div className={cx(l.flag && l.flag !== 'NORMAL' && 'font-bold text-[#B45309]')}>{l.status === 'RESULTED' ? `${l.value ?? ''} ${l.unit ?? ''}` : `ETA ${l.eta ? dateTime(l.eta) : '—'}`}</div>
                <Tag tone={l.status === 'RESULTED' ? (l.flag && l.flag !== 'NORMAL' ? 'amber' : 'green') : 'slate'}>{l.status === 'RESULTED' ? l.flag ?? 'RESULTED' : 'PENDING'}</Tag>
              </div>
            ))}
          </Panel>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Panel title={`Photos · ${photos.length}`}>
          {photos.length === 0 ? (
            <div className="text-[13px] text-slate-400">No wound, dressing or sample photos</div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {photos.map((a) => (
                <a key={a._id} href={`/api/v1/attachments/${a._id}`} target="_blank" rel="noreferrer" className="group relative block overflow-hidden rounded-lg bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/v1/attachments/${a._id}`} alt={a.caption ?? a.kind} className="aspect-square w-full object-cover" loading="lazy" />
                  <div className="absolute inset-x-0 bottom-0 bg-slate-900/60 px-2 py-1 text-[11px] font-semibold text-white">
                    {String(a.kind).replace('_', ' ').toLowerCase()} · {time(a.at)}
                  </div>
                </a>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Patient confirmation">
          {!v.confirmation?.type ? (
            <div className="text-[13px] text-slate-400">Not confirmed yet</div>
          ) : (
            <div className="flex gap-4">
              <div className="grid flex-1 grid-cols-2 gap-3">
                <Field k="Method">{v.confirmation.type === 'PAD' ? 'Signature pad' : v.confirmation.type === 'OTP' ? 'OTP to patient phone' : 'Confirmed verbally'}</Field>
                <Field k="Time">{dateTime(v.confirmation.at)}</Field>
                <Field k="Name">{v.confirmation.name || '—'}</Field>
                <Field k="Relation">{v.confirmation.relation || '—'}</Field>
              </div>
              {signature && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/v1/attachments/${signature._id}`} alt="Signature" className="h-[92px] w-[170px] flex-none rounded-lg border border-slate-200 bg-white object-contain p-1" />
              )}
            </div>
          )}
        </Panel>
        <Panel
          title="Transport"
          right={
            (r.transport?.status || carToggle) && (
              <span className="flex items-center gap-3">
                {carToggle}
                {r.transport?.status && <Tag tone={r.transport.status === 'DONE' ? 'green' : r.transport.status === 'IN_TRIP' ? 'blue' : 'slate'}>{r.transport.status.replace('_', ' ')}</Tag>}
              </span>
            )
          }
        >
          {!r.transport?.needed && !r.transport?.mode ? (
            <div className="text-[13px] text-slate-400">No transport requested · team travels on their own</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field k="Mode">{r.transport.mode ? TRANSPORT_MODE_LABEL[r.transport.mode as 'UNICO_CAR'] : 'Requested'}</Field>
                <Field k="Car">{r.vehicle ? `${r.vehicle.name} · ${r.vehicle.plate}` : '—'}</Field>
                <Field k="Driver">{r.driver ? `${r.driver.name} · ${phone(r.driver.phone)}` : '—'}</Field>
                <Field k="Pick-up / return">
                  {time(r.transport.pickupAt)} / {time(r.transport.returnAt)}
                </Field>
              </div>
              {(r.transport.legs ?? []).length > 0 && (
                <div className="mt-3 flex flex-col">
                  {r.transport.legs.map((l: any) => (
                    <div key={l.key} className="flex items-center gap-3 border-t border-slate-100 py-1.5 text-[13px] first:border-t-0">
                      <Car size={14} className={l.at ? 'text-[#16A34A]' : 'text-slate-400'} />
                      <div className="flex-1">{l.label}</div>
                      <div className="text-slate-500">{l.at ? <b className="text-slate-800">{time(l.at)}</b> : l.plannedAt ? `plan ${time(l.plannedAt)}` : '—'}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Panel>
        <Panel title="Petty cash">
          {(r.pettyCash ?? []).length === 0 ? (
            <div className="text-[13px] text-slate-400">No petty cash requested</div>
          ) : (
            <div className="flex flex-col gap-2">
              {r.pettyCash.map((p: any) => (
                <div key={p._id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                  <Wallet size={18} className="flex-none text-slate-400" />
                  <div className="min-w-0 flex-1 text-[13px]">
                    <div className="font-bold">
                      {taka(p.amount)} · {p.purpose}
                    </div>
                    <div className="text-slate-500">
                      {who(people, p.requestedBy)} · {dateTime(p.requestedAt)}
                      {p.note && ` · ${p.note}`}
                      {p.decidedBy && ` · ${p.voucherNo ? 'given' : p.status.toLowerCase()} by ${who(people, p.decidedBy)}`}
                    </div>
                    {p.voucherNo && (
                      <div className="mt-0.5">
                        {p.voucherId ? (
                          <a href={`/api/v1/attachments/${p.voucherId}`} target="_blank" rel="noreferrer" className="font-semibold text-primary-700 hover:underline">
                            Voucher {p.voucherNo} (PDF)
                          </a>
                        ) : (
                          <span className="text-slate-500">Voucher {p.voucherNo} · being made…</span>
                        )}
                      </div>
                    )}
                  </div>
                  {p.status === 'PENDING' && canDecide ? (
                    <>
                      <ActionButton path={`/requests/${r._id}/petty-cash-decide`} body={{ pettyCashId: p._id, approve: false }} kind="o" size="sm" success="Petty cash rejected">
                        Reject
                      </ActionButton>
                      <ActionButton path={`/requests/${r._id}/petty-cash-decide`} body={{ pettyCashId: p._id, approve: true }} kind="p" size="sm" success="Petty cash approved">
                        Approve
                      </ActionButton>
                    </>
                  ) : (
                    <PettyTag status={p.status} />
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel
          title="Billing"
          right={
            reportHref && (
              <a href={reportHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary-700 hover:underline">
                <FileText size={14} /> Visit report
              </a>
            )
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field k="Estimated fee">{taka(b.estimatedFee)}</Field>
            <Field k="Bill amount">{taka(b.billAmount)}</Field>
            <Field k="Paid / due">{b.status ? <Tag tone={b.status === 'PAID' ? 'green' : b.status === 'DUE' ? 'red' : 'slate'}>{b.status}</Tag> : '—'}</Field>
            <Field k="Method">{b.method ? PAYMENT_METHOD_LABEL[b.method as 'CASH'] : '—'}</Field>
            <Field k="Collected by">{b.collectedBy ? `${who(people, b.collectedBy)} · ${time(b.collectedAt)}` : '—'}</Field>
            <Field k="Invoice no.">{b.invoiceNo || '—'}</Field>
            <Field k="Invoice amount">
              {taka(b.invoiceAmount)}
              {match === true && <span className="ml-1.5 text-[12px] font-semibold text-[#15803D]">✓ matches bill</span>}
              {match === false && <span className="ml-1.5 text-[12px] font-semibold text-[#B45309]">≠ bill</span>}
            </Field>
            <Field k="Invoice print">{b.invoicePrinted == null ? '—' : b.invoicePrinted ? 'Printed' : 'Not printed'}</Field>
            <Field k="Reconciled" className="col-span-2">
              {b.reconciledBy ? `${who(people, b.reconciledBy)} · ${dateTime(b.reconciledAt)}` : '—'}
            </Field>
          </div>
        </Panel>
      </div>
    </div>
  )
}

// ================================================================ Messages
const CH_ICON: Record<string, ReactNode> = { EMAIL: <Mail size={15} />, WHATSAPP: <MessageCircle size={15} />, PUSH: <Bell size={15} />, SMS: <Smartphone size={15} /> }
const MSG_TONE: Record<string, Tone> = { PENDING: 'amber', PREPARED: 'slate', QUEUED: 'blue', SENT: 'green', SENT_CONFIRMED: 'green', DELIVERED: 'green', OPENED: 'green', FAILED: 'red', SKIPPED: 'amber' }

export function MessagesTab({ msgs, chat, people, canResend, compose }: { msgs: any[]; chat: any[]; people: People; canResend: boolean; compose?: { requestId: string; contact: { name?: string; email?: string | null; phone?: string | null }; whatsappLive: boolean } }) {
  return (
    <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
      <section className={cx(card, 'overflow-hidden')}>
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold">Messages · {msgs.length}</div>
            <div className="text-[13px] text-slate-500">Email, WhatsApp and push sent for this request. Click a row to preview.</div>
          </div>
          {compose && canResend && (
            <div className="flex flex-wrap justify-end gap-2">
              <QuickMessageButton requestId={compose.requestId} />
              <ComposeButton requestId={compose.requestId} contact={compose.contact} whatsappLive={compose.whatsappLive} />
            </div>
          )}
        </div>
        <div className="grid h-11 grid-cols-[110px_1.1fr_1.3fr_120px_24px] items-center gap-2 border-y border-slate-200 bg-slate-50 px-5 text-[11.5px] font-bold uppercase tracking-[.05em] text-slate-500">
          <div>Channel</div>
          <div>Template</div>
          <div>To</div>
          <div>Status</div>
          <div />
        </div>
        {msgs.length === 0 ? (
          <Empty icon={<Mail size={24} />} title="No messages yet" sub="Emails and WhatsApp messages sent from this record appear here." />
        ) : (
          msgs.map((m) => (
            <Expander
              key={m._id}
              head={
                <div className="grid grid-cols-[110px_1.1fr_1.3fr_120px] items-center gap-2 text-[13px]">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    {CH_ICON[m.channel]} {m.channel === 'WHATSAPP' ? 'WhatsApp' : m.channel.charAt(0) + m.channel.slice(1).toLowerCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{m.templateKey || 'Free text'}</div>
                    <div className="text-[12px] text-slate-500">
                      {dateTime(m.at)} · {m.initiatedByName}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="truncate">{m.toName || m.to}</div>
                    {m.toName && <div className="truncate text-[12px] text-slate-500">{m.to}</div>}
                  </div>
                  <div>
                    <Tag tone={MSG_TONE[m.status] ?? 'slate'}>{String(m.status).replace('_', ' ')}</Tag>
                  </div>
                </div>
              }
            >
              <div className="flex flex-col gap-2.5">
                {m.subject && (
                  <div className="text-[13px]">
                    <span className="text-slate-500">Subject:</span> <b>{m.subject}</b>
                  </div>
                )}
                {m.channel === 'EMAIL' ? <EmailPreview html={m.renderedHtml} text={m.renderedText} /> : <EmailPreview text={m.renderedText} />}
                {m.error && <div className="rounded-lg bg-[#FEE2E2] px-3 py-2 text-[12.5px] text-[#B91C1C]">{m.error}</div>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
                  {(m.events ?? []).map((e: any, i: number) => (
                    <span key={i}>
                      {e.status} {time(e.at)}
                      {e.note && ` (${e.note})`}
                    </span>
                  ))}
                  {m.attempts > 0 && <span>· {m.attempts} attempt(s)</span>}
                  {canResend && m.channel === 'EMAIL' && ['FAILED', 'QUEUED', 'SKIPPED'].includes(m.status) && (
                    <span className="ml-auto">
                      <ResendButton id={m._id} />
                    </span>
                  )}
                </div>
              </div>
            </Expander>
          ))
        )}
      </section>
      <section className={cx(card, 'flex min-h-0 flex-col')}>
        <div className="border-b border-slate-200 px-5 pb-3 pt-5">
          <div className="text-[15px] font-bold">Care team chat · {chat.length}</div>
          <div className="text-[13px] text-slate-500">Read-only here · the team chats in the app</div>
        </div>
        {chat.length === 0 ? (
          <Empty icon={<MessageSquare size={24} />} title="No chat messages" />
        ) : (
          <div className="flex max-h-[640px] flex-col gap-2.5 overflow-y-auto bg-slate-50 p-4">
            {chat.map((c) =>
              c.kind === 'SYSTEM' ? (
                <div key={c._id} className="mx-auto max-w-[90%] rounded-full bg-slate-200 px-3 py-1 text-center text-[12px] text-slate-600">
                  {c.text} · {time(c.createdAt)}
                </div>
              ) : (
                <div key={c._id} className="flex gap-2">
                  <Avatar name={who(people, c.senderId)} photo={whoPhoto(people, c.senderId)} size={28} tone="slate" />
                  <div className="min-w-0 max-w-[85%]">
                    <div className="text-[11.5px] text-slate-500">
                      <b className="text-slate-700">{who(people, c.senderId)}</b> · {time(c.createdAt)}
                    </div>
                    <div className="mt-0.5 rounded-xl rounded-tl-sm bg-white px-3 py-2 text-[13px] shadow-card">
                      {c.text}
                      {c.attachmentId && (
                        <a href={`/api/v1/attachments/${c.attachmentId}`} target="_blank" rel="noreferrer" className="mt-1 block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/v1/attachments/${c.attachmentId}`} alt="Chat photo" className="max-h-40 rounded-lg" loading="lazy" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ),
            )}
          </div>
        )}
      </section>
    </div>
  )
}

// ================================================================ Attachments
export function AttachmentsTab({ requestId, atts, people, canUpload, me }: { requestId: string; atts: any[]; people: People; canUpload: boolean; me: { id: string; admin: boolean } }) {
  return (
    <div className="flex flex-col gap-5">
      {canUpload && (
        <section className={cx(card, 'p-5')}>
          <div className="mb-3 text-[15px] font-bold">Add attachment</div>
          <AttachmentUploader requestId={requestId} />
          <div className="mt-2 text-[12px] text-slate-500">JPG, PNG, WEBP or PDF up to 3 MB. Photos are compressed and time-stamped.</div>
        </section>
      )}
      <section className={cx(card, 'p-5')}>
        <div className="text-[15px] font-bold">Files · {atts.length}</div>
        {atts.length === 0 ? (
          <Empty icon={<Paperclip size={24} />} title="No attachments" sub="Prescriptions, reports and visit photos for this request appear here." />
        ) : (
          <div className="mt-3.5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {atts.map((a) => {
              const img = String(a.mime).startsWith('image/')
              return (
                <div key={a._id} className="flex gap-3 rounded-card border border-slate-200 p-3">
                  <a href={`/api/v1/attachments/${a._id}`} target="_blank" rel="noreferrer" className="flex size-16 flex-none items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/v1/attachments/${a._id}`} alt={a.filename} className="size-full object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-12 w-10 items-center justify-center rounded bg-[#FEE2E2] text-[10px] font-bold text-[#B91C1C]">PDF</span>
                    )}
                  </a>
                  <div className="min-w-0 flex-1">
                    <a href={`/api/v1/attachments/${a._id}`} target="_blank" rel="noreferrer" className="block truncate text-[13.5px] font-semibold hover:underline">
                      {a.caption || a.filename}
                    </a>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <Tag tone={a.kind === 'PRESCRIPTION' ? 'blue' : a.kind === 'REPORT' || a.kind === 'VISIT_REPORT' ? 'violet' : 'slate'}>{String(a.kind).replace('_', ' ')}</Tag>
                      <span className="text-[12px] text-slate-500">{bytes(a.size)}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-slate-500">
                      {who(people, a.uploadedBy)} · {ago(a.at)}
                    </div>
                  </div>
                  {(me.admin || String(a.uploadedBy) === me.id) && <DeleteAttachment id={a._id} name={a.filename ?? 'file'} />}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

// ================================================================ Audit
function fmtVal(v: any): string {
  if (v == null || v === '') return '∅'
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) return dateTime(v)
  if (Array.isArray(v)) return v.length ? v.map(fmtVal).join(', ') : '[]'
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 80)
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  return String(v)
}

function Diff({ before, after }: { before: any; after: any }) {
  const b = before && typeof before === 'object' ? before : {}
  const a = after && typeof after === 'object' ? after : {}
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])]
  if (!keys.length) return <span className="text-slate-400">—</span>
  return (
    <div className="flex flex-col gap-0.5">
      {keys.slice(0, 8).map((k) => (
        <div key={k} className="truncate text-[12.5px]">
          <span className="font-semibold text-slate-600">{k}</span>:{' '}
          {k in b && (
            <>
              <span className="rounded bg-[#FEE2E2] px-1 text-[#B91C1C] line-through decoration-[#B91C1C]/40">{fmtVal(b[k])}</span> →{' '}
            </>
          )}
          <span className="rounded bg-[#DCFCE7] px-1 text-[#15803D]">{fmtVal(a[k])}</span>
        </div>
      ))}
      {keys.length > 8 && <div className="text-[12px] text-slate-400">+{keys.length - 8} more</div>}
    </div>
  )
}

export function AuditTab({ rows }: { rows: any[] }) {
  return (
    <section className={cx(card, 'overflow-hidden')}>
      <div className="px-5 pb-3 pt-5">
        <div className="text-[15px] font-bold">Audit · {rows.length}</div>
        <div className="text-[13px] text-slate-500">Append-only record of every change to this request</div>
      </div>
      <div className="grid h-11 grid-cols-[140px_180px_170px_1fr] items-center border-y border-slate-200 bg-slate-50 px-5 text-[11.5px] font-bold uppercase tracking-[.05em] text-slate-500">
        <div>When</div>
        <div>Who</div>
        <div>Action</div>
        <div>Before → after</div>
      </div>
      {rows.length === 0 ? (
        <Empty icon={<ScrollText size={24} />} title="No audit entries" />
      ) : (
        rows.map((a) => (
          <div key={a._id} className="grid grid-cols-[140px_180px_170px_1fr] items-start border-t border-slate-100 px-5 py-2.5 text-[13px] first:border-t-0">
            <div className="text-slate-600">
              {dateTime(a.serverAt)}
              <div className="text-[11.5px] text-slate-400">{date(a.serverAt)}</div>
            </div>
            <div className="min-w-0 pr-3">
              <div className="truncate font-semibold">{a.actorName}</div>
              <div className="truncate text-[12px] text-slate-500">
                {ROLE_LABEL[a.actorRole as Role] ?? a.actorRole}
                {a.client && ` · ${a.client}`}
                {a.ip && ` · ${a.ip}`}
              </div>
            </div>
            <div className="min-w-0 pr-3">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] text-slate-700">{a.action}</span>
              {a.entityLabel && <div className="mt-0.5 truncate text-[12px] text-slate-500">{a.entityLabel}</div>}
            </div>
            <div className="min-w-0">
              <Diff before={a.before} after={a.after} />
            </div>
          </div>
        ))
      )}
    </section>
  )
}


/** Patient home on the map + one-tap directions (exact when the address was pinned, else from the address text). */
const INTAKE: Record<string, [string, string]> = {
  gps: ['Location from the patient’s phone GPS', 'text-[#15803D] bg-[#DCFCE7]'],
  search: ['Location picked from map search', 'text-[#1D4ED8] bg-[#DBEAFE]'],
  pin: ['Pin placed by the patient on the map', 'text-[#1D4ED8] bg-[#DBEAFE]'],
  typed: ['Address typed by the patient — no map location', 'text-[#B45309] bg-[#FEF3C7]'],
}
const FIELD_NAME: Record<string, string> = { road: 'Road & area', area: 'Area / thana', landmark: 'Landmark' }

function VisitMap({ lat, lng, address, intake }: { lat?: number | null; lng?: number | null; address?: string; intake?: { locationSource?: string; accuracyM?: number; autoFields?: string[] } }) {
  if (lat == null && !address) return null
  const pinned = lat != null && lng != null
  return (
    <div className="mt-3.5">
      {intake?.locationSource && INTAKE[intake.locationSource] && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px] font-semibold">
          <span className={cx('rounded-full px-2.5 py-1', INTAKE[intake.locationSource][1])}>
            {INTAKE[intake.locationSource][0]}
            {intake.locationSource === 'gps' && intake.accuracyM != null ? ` · ±${intake.accuracyM} m` : ''}
          </span>
          {!!intake.autoFields?.length && (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600" title="Filled in automatically from the location; everything else was typed by the patient">
              Auto-filled: {intake.autoFields.map((f) => FIELD_NAME[f] ?? f).join(', ')}
            </span>
          )}
        </div>
      )}
      <MapEmbed height={230} lat={lat} lng={lng} address={address} note={pinned ? 'Exact pin' : 'Approximate — from the address'} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className={cx('inline-flex items-center gap-1 text-[12px] font-semibold', pinned ? 'text-[#15803D]' : 'text-[#B45309]')}>
          <CircleDot size={13} /> {pinned ? `Pinned ${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : 'No pin — confirm the location by phone'}
        </span>
        <span className="flex-1" />
        <a href={mapsUrl(address, lat, lng)} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50">
          <ExternalLink size={13} /> Google Maps
        </a>
        <a href={directionsUrl({ lat, lng, address })} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-[12.5px] font-semibold text-white hover:bg-primary-700">
          <Navigation size={13} /> Directions
        </a>
      </div>
    </div>
  )
}
