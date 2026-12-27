'use client'
// Hospital employees from the HIS (its Employee Search, read-only, plus a daily copy so designations are searchable
// too): find someone by name, designation, employee ID or phone and put them on the visit. The server reuses their
// HomeCare account, or adds them — with a HomeCare app login (temporary PIN on WhatsApp) when "app login" is on.
import { useEffect, useState } from 'react'
import { Building2, Loader2, Plus, Search } from 'lucide-react'
import { api, Toggle, useToast } from '@/components/client'
import { cx, phone as fmtPhone } from '@/lib/format'

type Hit = { employeeId: string; name: string; designation?: string; department?: string; gender?: string; phone?: string; userId: string | null; inApp: boolean; hasLogin?: boolean; active: boolean | null }
export type AddedStaff = { id: string; name: string; role: string; external: boolean; employeeId: string; designation?: string; department?: string; hasLogin?: boolean }

export function HisStaffSearch({
  onAdd,
  taken = [],
  big = false,
  title = 'Outside staff (HIS)',
  sub = 'hospital employees not in HomeCare',
  offerLogin = false,
  targets,
}: {
  /** `target` = the key of the button pressed when `targets` is given */
  onAdd: (s: AddedStaff, target?: string) => void
  taken?: string[]
  big?: boolean
  title?: string
  sub?: string
  /** show "Give HomeCare app login" (on by default): they sign in to the phone app and do their own visit steps */
  offerLogin?: boolean
  /** where the person goes, one button each (e.g. care team · supporting); without it one "Add" button */
  targets?: { key: string; label: string }[]
}) {
  const toast = useToast()
  const [login, setLogin] = useState(offerLogin)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setHits(null)
      setNote(null)
      return
    }
    let live = true
    const t = setTimeout(() => {
      api<{ items: Hit[]; offline?: boolean; error?: string }>(`/h360/staff?q=${encodeURIComponent(term)}`)
        .then((r) => {
          if (!live) return
          setHits(r.items)
          setNote(r.offline ? `HIS not reachable: ${r.error ?? 'try again'}` : r.items.length ? null : 'No employee found in the HIS')
        })
        .catch((e) => live && (setHits([]), setNote(e.message)))
    }, 400)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])

  async function add(h: Hit, target?: string) {
    setBusy(h.employeeId)
    try {
      const r = await api<{ id: string; name: string; role: string; external: boolean; created: boolean; hasLogin: boolean; loginSent?: boolean; pin?: string }>('/users/external', { body: { employeeId: h.employeeId, ...(offerLogin && login ? { appAccess: true } : {}) } })
      onAdd({ ...r, employeeId: h.employeeId, designation: h.designation, department: h.department }, target)
      if (r.pin) alert(`${r.name} has no WhatsApp number in the HIS.

Give them their HomeCare app login:
Employee ID: ${h.employeeId}
Temporary PIN: ${r.pin}

They change it after signing in.`)
      toast(r.loginSent ? `${r.name} added · app login ready to send on WhatsApp` : r.created ? `${r.name} added` : `${r.name} added to the visit`, 'ok')
      setQ('')
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="rounded-card border border-dashed border-[#C4B5FD] bg-[#FAF8FF] p-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-[#5B21B6]">
        <Building2 size={15} /> {title}
        <span className="font-normal text-slate-500">· {sub}</span>
      </div>
      {offerLogin && (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 ring-1 ring-[#EDE9FE]">
          <span className="text-[12.5px] leading-[17px]">
            <b>Give HomeCare app login</b>
            <span className="block text-slate-500">Employee ID + temporary PIN on WhatsApp · they see only the visits they are on</span>
          </span>
          <Toggle on={login} onChange={setLogin} label="Give HomeCare app login" />
        </div>
      )}
      <label className="relative block">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className={cx('hc-input pl-9', big && 'hc-input-lg')} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, designation, employee ID or phone — e.g. Khadija, lab technician, 11809" />
      </label>
      {q.trim().length >= 2 && !hits && <Loader2 size={16} className="mt-2 animate-spin text-slate-400" />}
      {note && <div className="mt-2 text-[12.5px] text-slate-500">{note}</div>}
      {!!hits?.length && (
        <ul className="mt-2 flex flex-col divide-y divide-[#EDE9FE] overflow-hidden rounded-lg bg-white ring-1 ring-[#EDE9FE]">
          {hits.map((h) => {
            const onTeam = !!h.userId && taken.includes(h.userId)
            return (
              <li key={h.employeeId} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-slate-800">
                    {h.name} <span className="font-normal text-slate-500">· {h.employeeId}</span>
                    {h.inApp ? <span className="ml-1.5 rounded-full bg-primary-50 px-1.5 text-[10.5px] font-bold text-primary-700">{h.hasLogin ? 'HAS LOGIN' : 'IN HOMECARE'}</span> : <span className="ml-1.5 rounded-full bg-[#EDE9FE] px-1.5 text-[10.5px] font-bold text-[#6D28D9]">{h.userId ? 'OUTSIDE' : 'HIS'}</span>}
                  </div>
                  <div className="truncate text-[12px] text-slate-500">{[h.designation, h.department, h.phone && fmtPhone(h.phone)].filter(Boolean).join(' · ')}</div>
                </div>
                {targets && !onTeam && h.active !== false ? (
                  <span className="flex flex-none gap-1">
                    {targets.map((t, i) => (
                      <button
                        key={t.key}
                        type="button"
                        disabled={!!busy}
                        onClick={() => add(h, t.key)}
                        className={cx('inline-flex items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-semibold disabled:opacity-50', big ? 'h-11' : 'h-8', i === 0 ? 'bg-[#0561D2] text-white hover:bg-[#0A4FB0]' : 'bg-white text-[#5B21B6] ring-1 ring-[#C4B5FD] hover:bg-[#F5F3FF]')}
                      >
                        {busy === h.employeeId && i === 0 ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} {t.label}
                      </button>
                    ))}
                  </span>
                ) : (
                <button
                  type="button"
                  disabled={!!busy || onTeam || h.active === false}
                  onClick={() => add(h)}
                  className={cx('inline-flex flex-none items-center gap-1 rounded-lg px-3 text-[13px] font-semibold', big ? 'h-11' : 'h-8', onTeam ? 'text-slate-400' : 'bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50')}
                >
                  {busy === h.employeeId ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} {onTeam ? 'On team' : h.active === false ? 'Inactive' : 'Add'}
                </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
