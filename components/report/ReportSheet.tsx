// The A4 visit report, drawn block by block (lib/report-blocks.ts). Pure render — no hooks — so the print page
// (server) and the report editor (client, with `edit`) use the very same sheet.
import type { ReactNode } from 'react'
import { ROLE_LABEL, TRANSPORT_MODE_LABEL, PAYMENT_METHOD_LABEL, type Role } from '@/lib/constants'
import { date, day, dayNum, dur, isoDay, minutesBetween, phone, taka, time, clock } from '@/lib/format'
import { blockDef, sanitizeHtml, type ReportBlock } from '@/lib/report-blocks'
import { GENDER, vitalRows } from '@/components/request-detail/lib'

export type ReportData = {
  r: any
  patient: any
  labs: any[]
  settings: { general: { hospitalName: string; department: string } }
  names: Record<string, string>
  signatureId: string | null
  auditId: string | null
}

const H = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`text-[11px] font-bold uppercase tracking-[.08em] text-primary-700 ${className}`}>{children}</div>

/** "Name (Staff Nurse · 11432)" — the person's main designation, never an app role like "Super admin". */
export function staffLabel(m: any) {
  const d = m?.designation || ROLE_LABEL[m?.role as Role] || m?.role
  return `${m?.name ?? ''}${d || m?.employeeId ? ` (${[d, m?.employeeId].filter(Boolean).join(' · ')})` : ''}`
}

/** Default rows for the editable tables (vitals, medications) from the visit. */
export function autoRows(type: 'vitals' | 'medications', d: ReportData): string[][] {
  const v = d.r.visit ?? {}
  if (type === 'vitals') return vitalRows(v.vitals).map((x) => [x.label, String(x.value), x.unit ?? ''])
  return (v.medications ?? []).map((m: any) => [m.drug ?? '', m.dose ?? '', m.route ?? '', m.time || time(m.at)])
}

export function ReportSheet({ data, blocks, edit }: { data: ReportData; blocks: ReportBlock[]; edit?: (b: ReportBlock, view: ReactNode) => ReactNode }) {
  const { r, settings } = data
  const v = r.visit ?? {}
  const generated = v.reportAt ?? new Date()
  const final = r.report?.status === 'FINAL'
  return (
    <div className="sheet mx-auto flex min-h-[297mm] w-[210mm] max-w-full flex-col bg-white px-[14mm] py-[13mm] text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,.08),0_0_0_1px_rgba(0,0,0,.06)]">
      {/* header */}
      <div className="flex items-start justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Unico Hospitals" className="h-10" />
        <div className="text-right">
          <div className="text-[18px] font-bold text-navy">Home Care Visit Report</div>
          <div className="text-[12px] text-slate-500">
            {settings.general.department.replace(' · Home Care', '')} Department · {settings.general.hospitalName}, Dhaka
          </div>
          <div className="text-[12px] text-slate-500">
            Report no. {r.requestNo} · {final ? `final ${date(r.report.finalAt)} ${time(r.report.finalAt)}` : `generated ${date(generated)} ${time(generated)}`}
          </div>
        </div>
      </div>
      <div className="mb-4 mt-[18px] h-[3px]" style={{ background: 'linear-gradient(90deg,#0090CA 0 60%,#3AB5A7 60%)' }} />
      <div className="flex flex-1 flex-col gap-4">
        {blocks.map((b) => {
          if (b.hidden && !edit) return null
          const view = <Block b={b} d={data} />
          return <div key={b.id}>{edit ? edit(b, view) : view}</div>
        })}
      </div>
      <div className="mt-4 flex justify-between text-[10px] text-slate-400">
        <span>Confidential medical record · retained 7 years{data.auditId ? ` · audit id ${data.auditId.slice(0, 4)}…${data.auditId.slice(-3)}` : ''}</span>
        <span>Unico HomeCare · {r.requestNo}</span>
      </div>
    </div>
  )
}

function Rich({ html, empty }: { html?: string; empty: string }) {
  if (!html || !html.replace(/<[^>]+>/g, '').trim()) return <div className="text-[12px] italic text-slate-400">{empty}</div>
  return <div className="hc-rich text-[12.5px] leading-[19px] text-slate-800" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
}

function Table({ cols, rows }: { cols: string[]; rows: string[][] }) {
  return (
    <table className="w-full border-collapse text-[12px]">
      <thead>
        <tr className="text-left text-[10.5px] uppercase tracking-[.04em] text-slate-500">
          {cols.map((c) => (
            <th key={c} className="pb-1 font-semibold">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className="border-t border-slate-100">
            {cols.map((_, j) => (
              <td key={j} className={`py-[5px] ${j === 0 ? 'font-semibold' : ''}`}>
                {row[j] ?? ''}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Block({ b, d }: { b: ReportBlock; d: ReportData }) {
  const { r, patient: p0, labs, names } = d
  const def = blockDef(b.type)
  const title = b.title || def.label
  const v = r.visit ?? {}
  const t = r.timeline ?? {}
  const p = p0 ?? {}
  const nameOf = (x: unknown) => (x ? names[String(x)] : undefined)
  switch (b.type) {
    case 'patient': {
      const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean)
      const s = r.scheduledAt
      const slotRange = r.slot ? clock(r.slot) : s ? `${time(s)} – ${time(new Date(new Date(s).getTime() + (r.expectedDurationMin ?? 45) * 60_000))}` : ''
      return (
        <div className="grid grid-cols-2 gap-5">
          <div>
            <H>Patient</H>
            <div className="mt-1 text-[16px] font-bold">{p.name ?? r.patientSnapshot?.name}</div>
            <div className="text-[12px] leading-[18px] text-slate-700">
              {[p.ageYears ?? r.patientSnapshot?.ageYears, GENDER[p.gender ?? r.patientSnapshot?.gender], (p.uhid ?? r.patientSnapshot?.uhid) && `UHID ${p.uhid ?? r.patientSnapshot?.uhid}`, p.bloodGroup].filter((x) => x != null && x !== '').join(' · ')}
              <br />
              {p.address?.full ? [p.address.full, p.address.area].filter(Boolean).join(', ') : r.patientSnapshot?.address}
              <br />
              {phone(p.phone ?? r.patientSnapshot?.phone)}
              {p.guardian?.name && ` · Guardian: ${p.guardian.name}${p.guardian.relation ? ` (${p.guardian.relation})` : ''}`}
              {(p.allergies ?? []).length > 0 && (
                <>
                  <br />
                  <span className="font-semibold text-[#B91C1C]">Allergies: {p.allergies.join(', ')}</span>
                </>
              )}
            </div>
          </div>
          <div>
            <H>Visit</H>
            <div className="mt-1 text-[16px] font-bold">{s ? `${day(s)} ${isoDay(s).slice(0, 4)} · ${slotRange}` : 'Not scheduled'}</div>
            <div className="text-[12px] leading-[18px] text-slate-700">
              {(r.services ?? []).map((x: any) => x.name).join(' · ')}
              <br />
              {team.length ? team.map(staffLabel).join(' · ') : 'No team assigned'}
              {r.transport?.mode && (
                <>
                  <br />
                  Transport: {[TRANSPORT_MODE_LABEL[r.transport.mode as 'UNICO_CAR'], r.vehicle?.name, r.driver?.name].filter(Boolean).join(' · ')}
                </>
              )}
            </div>
          </div>
        </div>
      )
    }
    case 'stamps': {
      const late = minutesBetween(r.scheduledAt, t.checkInAt)
      const cells: [string, string][] = [
        ['Requested', t.requestedAt ? `${dayNum(t.requestedAt)} ${time(t.requestedAt)}` : '—'],
        ['Confirmed', t.confirmedAt ? `${dayNum(t.confirmedAt)} ${time(t.confirmedAt)}` : '—'],
        ['Check-in', t.checkInAt ? `${time(t.checkInAt)}${late != null && late !== 0 ? ` (${late > 0 ? '+' : ''}${late})` : ''}` : '—'],
        ['Check-out', time(t.checkOutAt)],
        ['Duration', dur(v.durationMin)],
      ]
      return (
        <div className="grid grid-cols-5 gap-2">
          {cells.map(([l, val]) => (
            <div key={l} className="rounded-lg border border-slate-200 px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-[.05em] text-slate-500">{l}</div>
              <div className="mt-0.5 text-[13px] font-bold">{val}</div>
            </div>
          ))}
        </div>
      )
    }
    case 'checklist': {
      const hide = new Set(b.data?.hide ?? [])
      const list: any[] = (v.checklist ?? []).filter((c: any) => !hide.has(c.key))
      return (
        <div>
          <H className="mb-1.5">
            {title} · {list.filter((c) => c.done).length} / {list.length}
          </H>
          {list.length === 0 ? (
            <div className="text-[12px] text-slate-500">No checklist</div>
          ) : (
            <table className="w-full border-collapse text-[12px]">
              <tbody>
                {list.map((c) => (
                  <tr key={c.key} className="border-t border-slate-100">
                    <td className={`w-4 py-[5px] ${c.done ? 'text-[#15803D]' : 'text-slate-300'}`}>{c.done ? '✓' : '○'}</td>
                    <td className={`py-[5px] ${c.done ? '' : 'text-slate-500'}`}>
                      {c.label}
                      {c.mandatory && <span className="text-[#DC2626]"> *</span>}
                      {c.note && <span className="text-slate-500"> — {c.note}</span>}
                    </td>
                    <td className="whitespace-nowrap py-[5px] text-right text-slate-500">{c.done ? `${time(c.doneAt)}${nameOf(c.doneBy) ? ` · ${nameOf(c.doneBy)}` : ''}` : 'not done'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )
    }
    case 'vitals':
    case 'medications': {
      const rows = b.data?.rows ?? autoRows(b.type, d)
      return (
        <div>
          <H className="mb-1.5">
            {title}
            {b.type === 'vitals' && v.vitals?.recordedAt ? ` · ${time(v.vitals.recordedAt)}` : ''}
          </H>
          {rows.length ? <Table cols={def.cols!} rows={rows} /> : <div className="text-[12px] text-slate-500">{b.type === 'vitals' ? 'Not recorded' : 'No medication given'}</div>}
          {b.type === 'vitals' && v.vitals?.flagged && !b.data?.rows && <div className="mt-1.5 text-[11px] text-[#B45309]">Flagged to coordinator and on-call doctor at {time(v.vitals.recordedAt)}.</div>}
          {b.type === 'medications' && (v.consumables ?? []).length > 0 && <div className="mt-1 text-[12px] text-slate-500">Consumables: {v.consumables.map((c: any) => `${c.item} × ${c.qty}`).join(' · ')}</div>}
        </div>
      )
    }
    case 'labs': {
      if (!(r.tests ?? []).length && !labs.length) return <div><H className="mb-1.5">{title}</H><div className="text-[12px] text-slate-500">No samples or tests</div></div>
      return (
        <div>
          <H className="mb-1.5">{title}</H>
          <div className="text-[12px] leading-[18px]">
            {(r.testItems ?? []).length > 0 ? r.tests.map((n: string) => { const x = r.testItems.find((y: any) => y.name === n); return x?.code ? `${n} (${x.code})` : n }).join(' · ') : (r.tests ?? []).join(' · ')}
            {labs.length > 0 && (
              <>
                <br />
                <span className="text-slate-500">{labs.map((l) => (l.status === 'RESULTED' ? `${l.test}: ${l.value ?? ''} ${l.unit ?? ''}${l.flag && l.flag !== 'NORMAL' ? ` (${l.flag})` : ''}` : `${l.test} pending${l.eta ? ` · ETA ${day(l.eta)} ${time(l.eta)}` : ''}`)).join(' · ')}</span>
              </>
            )}
          </div>
        </div>
      )
    }
    case 'notes': {
      const notes = [v.notes?.clinical, v.notes?.nursing, v.remarks].filter(Boolean)
      return (
        <div>
          <H className="mb-1.5">{title}</H>
          <div className="whitespace-pre-line text-[12px] leading-[18px] text-slate-700">{notes.length ? notes.join('\n') : 'No notes recorded.'}</div>
        </div>
      )
    }
    case 'billing': {
      const bl = r.billing ?? {}
      return (
        <div className="grid grid-cols-4 gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[12px]">
          <div>
            <span className="text-slate-500">Bill</span> <b>{taka(bl.billAmount ?? bl.invoiceAmount)}</b>
          </div>
          <div>
            <span className="text-slate-500">Payment</span> <b>{[bl.status, bl.method && PAYMENT_METHOD_LABEL[bl.method as 'CASH']].filter(Boolean).join(' · ') || '—'}</b>
          </div>
          <div>
            <span className="text-slate-500">Invoice</span> <b>{bl.invoiceNo || '—'}</b>
          </div>
          <div className="text-right">
            <span className="text-slate-500">Invoice total</span> <b>{taka(bl.invoiceAmount)}</b>
          </div>
        </div>
      )
    }
    case 'signature': {
      const lead = r.primaryStaff
      const coordinator = nameOf(r.billing?.reconciledBy) ?? nameOf(r.assignment?.assignedBy)
      return (
        <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-3.5 text-[11px] text-slate-500">
          <div>
            <div className="relative mb-1 h-[34px] border-b border-slate-300">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {d.signatureId && <img src={`/api/v1/attachments/${d.signatureId}`} alt="Signature" className="absolute bottom-0 left-0 h-[40px] object-contain" />}
            </div>
            Patient / relative
            {v.confirmation?.type
              ? ` · ${[v.confirmation.name, v.confirmation.relation && `(${v.confirmation.relation})`].filter(Boolean).join(' ') || 'patient'} · ${v.confirmation.type === 'PAD' ? 'signed' : v.confirmation.type === 'OTP' ? 'OTP confirmed' : 'confirmed verbally'} ${time(v.confirmation.at)}`
              : ' · not confirmed'}
          </div>
          <div>
            <div className="mb-1 h-[34px] border-b border-slate-300" />
            Visiting staff · {lead ? staffLabel(lead) : '—'}
          </div>
          <div>
            <div className="mb-1 h-[34px] border-b border-slate-300" />
            Verified by coordinator · {r.status === 'CLOSED' || r.report?.status === 'FINAL' ? coordinator ?? '—' : 'pending'}
          </div>
        </div>
      )
    }
    default:
      // rich text blocks: complaint, findings, assessment, plan, follow-up, free text
      return (
        <div>
          <H className="mb-1.5">{title}</H>
          <Rich html={b.data?.html ?? (b.type === 'complaint' ? escapeHtml(r.clinical?.complaint ?? '') : '')} empty={def.hint} />
        </div>
      )
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')
