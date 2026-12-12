'use client'
// Settings → Message types: the ready texts of "Send a message" (who gets each, fixed people such as the billing desk,
// whether staff may send it from the app) and the group message's optional extra lines.
import { AiTextarea } from '@/components/client/AiAssist'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Loader2, MessageSquarePlus, Plus, Save, Trash2, X } from 'lucide-react'
import { api, Toggle, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

type Person = { id: string; name: string; designation?: string; phone: string; gender?: 'M' | 'F'; active: boolean }
type To = 'HOD' | 'TEAM' | 'DRIVER' | 'PATIENT'
type QType = { id: string; name: string; body: string; to: To[]; groups: string[]; people: Person[]; visit: boolean; app: boolean; active: boolean }
type Line = { id: string; label: string; text: string; active: boolean }

const newId = () => Math.random().toString(36).slice(2, 10)
const TO: { k: To; label: string }[] = [
  { k: 'HOD', label: 'Heads of the visit’s service' },
  { k: 'TEAM', label: 'Care team' },
  { k: 'DRIVER', label: 'Driver' },
  { k: 'PATIENT', label: 'Patient' },
]
/** what a message about a visit can fill in */
const FIELDS = ['patientName', 'uhidTag', 'patientPhone', 'ageSex', 'area', 'address', 'serviceType', 'tests', 'tubes', 'billItems', 'date', 'slot', 'team', 'notes', 'senderName', 'hospitalPhone']
const fullPhone = (p: string) => p.replace(/\D/g, '').length >= 10

function Chip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={cx('h-8 rounded-full px-3 text-[12.5px] font-semibold ring-1', on ? 'bg-primary-50 text-primary-700 ring-primary/50' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50')}>
      {label}
    </button>
  )
}

export function MessageTypes({ initial, builtin, groups }: { initial: QType[]; builtin: string[]; groups: { id: string; name: string }[] }) {
  const router = useRouter()
  const toast = useToast()
  const [list, setList] = useState<QType[]>(initial)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(list) !== JSON.stringify(initial)
  const upd = (id: string, p: Partial<QType>) => setList(list.map((t) => (t.id === id ? { ...t, ...p } : t)))
  const problem = list.find((t) => t.name.trim().length < 2 || t.body.trim().length < 5 || t.people.some((p) => p.name.trim().length < 2 || !fullPhone(p.phone)))

  async function save() {
    setBusy(true)
    try {
      const types = list.map((t) => ({ ...t, name: t.name.trim(), body: t.body.trim(), people: t.people.map((p) => ({ ...p, name: p.name.trim(), phone: p.phone.trim(), designation: p.designation?.trim() || undefined })) }))
      await api('/settings', { method: 'PATCH', body: { key: 'quickMessages', value: { types } } })
      toast('Message types saved', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-card bg-white p-5 shadow-card">
      <div className="flex items-center gap-2">
        <MessageSquarePlus size={18} className="text-primary-700" />
        <h2 className="flex-1 text-base font-bold">Send a message · ready texts</h2>
      </div>
      <p className="mt-1 text-[13px] text-slate-500">“Staff request to HOD” and “Bill request” come with the system: edit them or switch them off. Add the billing people to the Bill request. Add your own types for anything else.</p>
      <div className="mt-4 flex flex-col gap-2.5">
        {list.map((t) => {
          const isOpen = open === t.id
          const who = [...TO.filter((x) => t.to.includes(x.k)).map((x) => x.label), ...groups.filter((g) => t.groups.includes(g.id)).map((g) => g.name), ...(t.people.length ? [`${t.people.length} saved ${t.people.length === 1 ? 'person' : 'people'}`] : [])]
          return (
            <div key={t.id} className={cx('rounded-lg ring-1 ring-slate-200', !t.active && 'opacity-70')}>
              <div className="flex items-center gap-3 px-3.5 py-2.5">
                <button type="button" onClick={() => setOpen(isOpen ? null : t.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <ChevronDown size={16} className={cx('flex-none text-slate-400 transition-transform', isOpen && 'rotate-180')} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">{t.name || 'New message type'}</span>
                    <span className={cx('block truncate text-[12px]', who.length ? 'text-slate-500' : 'text-[#B45309]')}>{who.length ? `To: ${who.join(' · ')}` : t.id === 'bill_request' ? 'Add the billing people below' : 'Nobody set — choose who gets it'}</span>
                  </span>
                </button>
                <Toggle on={t.active} onChange={(x) => upd(t.id, { active: x })} label={`${t.name} on`} />
              </div>
              {isOpen && <TypeEditor t={t} groups={groups} builtin={builtin.includes(t.id)} onChange={(p) => upd(t.id, p)} onDelete={() => setList(list.filter((x) => x.id !== t.id))} />}
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => {
            const id = newId()
            setList([...list, { id, name: '', body: 'Respected Sir/Madam,\nPatient: {patientName}{uhidTag}\nService: {serviceType}\nDate & time: {date}, {slot}\n— {senderName}, Unico HomeCare', to: [], groups: [], people: [], visit: true, app: false, active: true }])
            setOpen(id)
          }}
          disabled={list.length >= 30}
          className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-slate-300 px-3 text-[13px] font-semibold text-primary-700 hover:bg-primary-50"
        >
          <Plus size={15} /> Add a message type
        </button>
      </div>
      {problem && <div className="mt-2 text-[12.5px] text-[#B91C1C]">“{problem.name || 'New message type'}”: give it a name and a text, and every saved person a name and a full mobile number.</div>}
      <button type="button" onClick={save} disabled={busy || !dirty || !!problem} className={btnClass('p', 'md', 'mt-4')}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save
      </button>
    </section>
  )
}

function TypeEditor({ t, groups, builtin, onChange, onDelete }: { t: QType; groups: { id: string; name: string }[]; builtin: boolean; onChange: (p: Partial<QType>) => void; onDelete: () => void }) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const insert = (k: string) => {
    const el = ta.current
    const tag = `{${k}}`
    if (!el) return onChange({ body: t.body + tag })
    const a = el.selectionStart ?? t.body.length
    const b = el.selectionEnd ?? a
    onChange({ body: t.body.slice(0, a) + tag + t.body.slice(b) })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(a + tag.length, a + tag.length)
    })
  }
  const updP = (id: string, p: Partial<Person>) => onChange({ people: t.people.map((x) => (x.id === id ? { ...x, ...p } : x)) })
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  return (
    <div className="flex flex-col gap-4 border-t border-slate-100 px-3.5 pb-4 pt-3">
      <label className="block max-w-[420px]">
        <span className="hc-label">Name</span>
        <input className="hc-input" value={t.name} maxLength={60} onChange={(e) => onChange({ name: e.target.value })} placeholder="e.g. Report request to lab" />
      </label>
      <div>
        <span className="hc-label">Who gets it</span>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {TO.map((x) => (
            <Chip key={x.k} on={t.to.includes(x.k)} label={x.label} onClick={() => onChange({ to: toggle(t.to, x.k) })} />
          ))}
          {groups.map((g) => (
            <Chip key={g.id} on={t.groups.includes(g.id)} label={g.name} onClick={() => onChange({ groups: toggle(t.groups, g.id) })} />
          ))}
        </div>
        <div className="mt-1 text-[12px] text-slate-500">Groups and their people are set in Settings → Notification rules. The sender can untick anyone before sending.</div>
      </div>
      <div>
        <span className="hc-label">Saved people{t.id === 'bill_request' ? ' (the billing desk)' : ''}</span>
        <div className="mt-1 flex flex-col gap-2">
          {t.people.map((p) => (
            <div key={p.id} className={cx('grid gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-[1fr_1fr_150px_110px_auto]', !p.active && 'opacity-60')}>
              <input className="hc-input h-9" placeholder="Name" value={p.name} onChange={(e) => updP(p.id, { name: e.target.value })} aria-label="Name" />
              <input className="hc-input h-9" placeholder="Designation (optional)" value={p.designation ?? ''} onChange={(e) => updP(p.id, { designation: e.target.value })} aria-label="Designation" />
              <input className="hc-input h-9" placeholder="WhatsApp 01XXXXXXXXX" inputMode="tel" value={p.phone} onChange={(e) => updP(p.id, { phone: e.target.value })} aria-label="WhatsApp number" />
              <select className="hc-input h-9" value={p.gender ?? ''} onChange={(e) => updP(p.id, { gender: (e.target.value || undefined) as Person['gender'] })} aria-label="Sir or Madam">
                <option value="">Sir/Madam</option>
                <option value="M">Sir</option>
                <option value="F">Madam</option>
              </select>
              <div className="flex items-center gap-1.5">
                <Toggle on={p.active} onChange={(x) => updP(p.id, { active: x })} label={`${p.name || 'Person'} active`} />
                <button type="button" onClick={() => onChange({ people: t.people.filter((x) => x.id !== p.id) })} className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-[#B91C1C]" aria-label="Remove">
                  <X size={16} />
                </button>
              </div>
            </div>
          ))}
          {t.people.length < 20 && (
            <button type="button" onClick={() => onChange({ people: [...t.people, { id: newId(), name: '', phone: '', active: true }] })} className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-slate-300 px-3 text-[13px] font-semibold text-primary-700 hover:bg-primary-50">
              <Plus size={15} /> Add a person
            </button>
          )}
        </div>
      </div>
      <div>
        <span className="hc-label">Text</span>
        <AiTextarea aiContext="template" ref={ta} className="hc-input hc-scroll min-h-[170px] w-full py-2.5 leading-[21px]" value={t.body} maxLength={1500} onChange={(e) => onChange({ body: e.target.value })} />
        <div className="mt-1.5 flex flex-wrap gap-1">
          {FIELDS.map((k) => (
            <button key={k} type="button" onClick={() => insert(k)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11.5px] text-slate-600 hover:bg-primary-50 hover:text-primary-700">
              {`{${k}}`}
            </button>
          ))}
        </div>
        <div className="mt-1 text-[12px] text-slate-500">Click a field to put it in. A line whose field is empty is left out. “Sir/Madam” becomes Sir or Madam for each person.</div>
      </div>
      <div className="flex flex-col divide-y divide-slate-100">
        <div className="flex items-center justify-between gap-3 py-2">
          <span className="text-[13.5px] font-semibold">About a visit <span className="font-normal text-slate-500">— needs a visit to fill the text</span></span>
          <Toggle on={t.visit} onChange={(x) => onChange({ visit: x })} label="About a visit" />
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <span className="text-[13.5px] font-semibold">Staff can send it from the phone app</span>
          <Toggle on={t.app} onChange={(x) => onChange({ app: x })} label="Staff can send it from the app" />
        </div>
      </div>
      {!builtin && (
        <button type="button" onClick={onDelete} className="inline-flex w-fit items-center gap-1.5 text-[13px] font-semibold text-[#B91C1C] hover:underline">
          <Trash2 size={14} /> Delete this type
        </button>
      )}
    </div>
  )
}

/** Group message: optional ready lines the sender ticks under the message ("@… please prepare the bill copy."). */
export function GroupLines({ initial }: { initial: Line[] }) {
  const router = useRouter()
  const toast = useToast()
  const [list, setList] = useState<Line[]>(initial)
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(list) !== JSON.stringify(initial)
  const bad = list.some((l) => !l.label.trim() || l.text.trim().length < 2)
  const upd = (id: string, p: Partial<Line>) => setList(list.map((l) => (l.id === id ? { ...l, ...p } : l)))
  async function save() {
    setBusy(true)
    try {
      await api('/settings', { method: 'PATCH', body: { key: 'groupMessage', value: { lines: list.map((l) => ({ ...l, label: l.label.trim(), text: l.text.trim() })) } } })
      toast('Group message lines saved', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="rounded-card bg-white p-5 shadow-card">
      <h2 className="text-base font-bold">Group message · extra lines</h2>
      <p className="mt-1 text-[13px] text-slate-500">
        On the request page → Group message, the sender can tick these to add them at the bottom (nothing is added unless ticked). A typed “@Name” is plain text — WhatsApp makes a real tag only when you type @ inside WhatsApp.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {list.map((l) => (
          <div key={l.id} className={cx('grid gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-[170px_1fr_auto]', !l.active && 'opacity-60')}>
            <input className="hc-input h-9" placeholder="Short name, e.g. Prepare bill" maxLength={40} value={l.label} onChange={(e) => upd(l.id, { label: e.target.value })} aria-label="Short name" />
            <input className="hc-input h-9" placeholder="@Name, Please prepare the bill copy." maxLength={300} value={l.text} onChange={(e) => upd(l.id, { text: e.target.value })} aria-label="Line" />
            <div className="flex items-center gap-1.5">
              <Toggle on={l.active} onChange={(x) => upd(l.id, { active: x })} label={`${l.label || 'Line'} on`} />
              <button type="button" onClick={() => setList(list.filter((x) => x.id !== l.id))} className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-[#B91C1C]" aria-label="Remove">
                <X size={16} />
              </button>
            </div>
          </div>
        ))}
        {list.length < 20 && (
          <button type="button" onClick={() => setList([...list, { id: newId(), label: '', text: '', active: true }])} className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-slate-300 px-3 text-[13px] font-semibold text-primary-700 hover:bg-primary-50">
            <Plus size={15} /> Add a line
          </button>
        )}
      </div>
      {bad && <div className="mt-2 text-[12.5px] text-[#B91C1C]">Give every line a short name and a text.</div>}
      <button type="button" onClick={save} disabled={busy || !dirty || bad} className={btnClass('p', 'md', 'mt-4')}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save
      </button>
    </section>
  )
}
