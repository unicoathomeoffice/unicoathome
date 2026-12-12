'use client'
import { AiTextarea } from '@/components/client/AiAssist'
import { useMemo, useState } from 'react'
import { Check, Loader2, ChevronDown, HeartHandshake, X } from 'lucide-react'
import { api, useAction, useToast, Toggle } from '@/components/client'
import { NotifyPicker } from '@/components/client/NotifyPicker'
import { PickupQuickPicks } from '@/components/client/PickupQuickPicks'
import { HisStaffSearch, type AddedStaff } from '@/components/assign/HisStaffSearch'
import { cx } from '@/lib/format'
import { FLabel, SLabel, FixedBottom, bbtn, scoreColor } from './ui'

export type Cand = {
  id: string
  name: string
  initials: string
  role: string
  designation?: string
  employeeId: string
  score: number
  free: boolean
  zoneMatch: boolean
  skillMatch: boolean
  visitsToday: number
  availability: string
  badges: string[]
  /** outside staff from the HIS (no app) */
  external?: boolean
}

const GROUPS: { role: string; label: string }[] = [
  { role: 'DOCTOR', label: 'Doctor' },
  { role: 'NURSE', label: 'Nurse' },
  { role: 'ALLIED', label: 'Allied · phlebotomy · physio' },
]

/** Team number + ranked candidates grouped by role; the first pick is primary. Used by S3 and the new request form. */
export function MobileTeamPicker({ candidates: ranked, need = {}, picked, setPicked, size, setSize, onOutside, hisSearch = true }: { candidates: Cand[]; need?: Record<string, number>; picked: string[]; setPicked: (v: string[]) => void; size: number; setSize: (n: number) => void; onOutside?: (id: string) => void; hisSearch?: boolean }) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [extra, setExtra] = useState<Cand[]>([]) // picked from the HIS search
  const candidates = useMemo(() => [...extra.filter((e) => !ranked.some((c) => c.id === e.id)), ...ranked], [extra, ranked])
  const toast = useToast()
  function addOutside(s: AddedStaff) {
    const c: Cand = { id: s.id, name: s.name, initials: s.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase(), role: s.role, designation: s.designation, employeeId: s.employeeId, score: 0, free: true, zoneMatch: false, skillMatch: false, visitsToday: 0, availability: 'ON_DUTY', badges: s.external ? ['Outside · HIS'] : [], external: s.external }
    setExtra((x) => [c, ...x.filter((e) => e.id !== c.id)])
    if (s.external) onOutside?.(c.id)
    if (picked.includes(c.id)) return
    const next = [...picked, c.id]
    if (next.length > 5) return toast('A care team has at most 5 people', 'err')
    if (next.length > size) setSize(next.length)
    setPicked(next)
  }
  const byRole = useMemo(() => Object.fromEntries(GROUPS.map((g) => [g.role, candidates.filter((c) => c.role === g.role)])), [candidates])

  function toggle(c: Cand) {
    if (picked.includes(c.id)) return setPicked(picked.filter((x) => x !== c.id))
    if (c.availability === 'ON_LEAVE') return toast(`${c.name} is on leave`, 'err')
    const next = [...picked, c.id]
    if (next.length > size) {
      if (next.length > 5) return toast('A care team has at most 5 people', 'err')
      setSize(next.length)
    }
    setPicked(next)
  }
  function changeSize(n: number) {
    setSize(n)
    if (picked.length > n) setPicked(picked.slice(0, n))
  }
  return (
    <>
      <div>
        <FLabel req>Care team number</FLabel>
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" onClick={() => changeSize(n)} className={cx('h-11 rounded-[10px] text-[15px] font-bold', n === size ? 'bg-primary text-white' : 'border-[1.5px] border-slate-300 bg-white text-slate-700')}>
              {n}
            </button>
          ))}
        </div>
      </div>

      {[...GROUPS].sort((a, b) => (need[b.role] ?? 0) - (need[a.role] ?? 0)).map((g, gi) => {
        const list = byRole[g.role] ?? []
        if (!list.length) return null
        const count = picked.filter((pid) => list.some((c) => c.id === pid)).length
        const want = need[g.role]
        const shown = open[g.role] ? list : list.slice(0, Math.max(3, list.filter((c) => picked.includes(c.id)).length))
        return (
          <div key={g.role} className="grid gap-2">
            <SLabel right={gi === 0 ? 'ranked' : undefined}>
              {g.label} · {want ? `${count} of ${want}` : `${count} picked`}
            </SLabel>
            {shown.map((c) => {
              const on = picked.includes(c.id)
              const primary = picked[0] === c.id
              const off = c.availability !== 'ON_DUTY'
              return (
                <div key={c.id} role="button" tabIndex={0} onClick={() => toggle(c)} className={cx('flex cursor-pointer items-center gap-3 rounded-card bg-white px-3.5 py-3 shadow-card', on ? 'ring-[1.5px] ring-primary' : '', off && !on && 'opacity-60')}>
                  <span className={cx('flex size-[22px] flex-none items-center justify-center rounded-md border-2', on ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white')}>{on && <Check size={14} strokeWidth={3} />}</span>
                  <div className="flex size-10 flex-none items-center justify-center rounded-full bg-primary-50 text-[14px] font-bold text-primary-700">{c.initials}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[15px] font-bold">{c.name}</span>
                      {primary && <span className="rounded-full bg-primary px-1.5 py-px text-[10px] font-bold text-white">PRIMARY</span>}
                    </div>
                    <div className="text-[12px] leading-[17px] text-slate-500">
                      {[c.designation ?? g.label, c.employeeId, ...c.badges.filter((b) => b !== 'Skill ✓' && !/^0 visits/.test(b))].join(' · ')}
                    </div>
                    {on && !primary && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setPicked([c.id, ...picked.filter((x) => x !== c.id)])
                        }}
                        className="mt-1 text-[12px] font-semibold text-primary-700"
                      >
                        Make primary
                      </button>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[17px] font-bold" style={{ color: scoreColor(c.score) }}>
                      {c.score}
                    </div>
                  </div>
                </div>
              )
            })}
            {list.length > shown.length && (
              <button type="button" onClick={() => setOpen({ ...open, [g.role]: true })} className="flex h-10 items-center justify-center gap-1 text-[13px] font-semibold text-primary-700">
                Show all {list.length} <ChevronDown size={16} />
              </button>
            )}
          </div>
        )
      })}
      {!candidates.length && <div className="rounded-card bg-white p-5 text-center text-[14px] text-slate-500 shadow-card">No active field staff found. Try another slot or check staff availability.</div>}
      {hisSearch && <HisStaffSearch big taken={picked} onAdd={addOutside} />}
    </>
  )
}

type Support = { id: string; name: string; designation?: string; employeeId: string }

/** S3 / M18 — team number, ranked candidates grouped by role, primary + others, instructions, "Notify on WhatsApp". */
export function AssignForm({ id, requestNo, candidates, need, initialTeam, initialSize, instructions: initialInstr, transport, canOverride = false, canActForExternal = false, initialSupport = [], car }: { id: string; requestNo: string; candidates: Cand[]; need: Record<string, number>; initialTeam: string[]; initialSize: number; instructions?: string; transport: boolean; canOverride?: boolean; canActForExternal?: boolean; initialSupport?: Support[]; car?: { set: boolean; pickup: string; ret: string; visitTime?: string; recent?: string[] } }) {
  const CAR = car
  const needTimes = transport && !!car && !car.set
  const [pickup, setPickup] = useState(car?.pickup ?? '')
  const [ret, setRet] = useState(car?.ret ?? '')
  const [acceptNow, setAcceptNow] = useState(true)
  const toast = useToast()
  // supporting staff from the HIS: help on the visit, see it in the app — apart from the care-team picks
  const [support, setSupport] = useState<Support[]>(initialSupport)
  const [size, setSize] = useState(Math.min(5, Math.max(1, initialSize)))
  const [picked, setPicked] = useState<string[]>(initialTeam)
  const [outside, setOutside] = useState<string[]>(candidates.filter((c) => c.external).map((c) => c.id))
  // outside staff have no app: a coordinator accepts for them (override users may do it for anyone)
  const canAccept = canOverride || (canActForExternal && outside.includes(picked[0]))
  const accepting = canAccept && acceptNow
  const [instructions, setInstructions] = useState(initialInstr ?? '')
  const [notify, setNotify] = useState<string[] | null>(null)
  const { run, busy } = useAction()
  const ready = picked.length === size
  return (
    <>
      <MobileTeamPicker candidates={candidates} need={need} picked={picked} setPicked={setPicked} size={size} setSize={setSize} onOutside={(x) => setOutside((o) => [...o, x])} hisSearch={false} />

      <div className="flex flex-col gap-2">
        <SLabel>
          <span className="inline-flex items-center gap-1.5">
            <HeartHandshake size={15} className="text-[#6D28D9]" /> Supporting staff · {support.length}
          </span>
        </SLabel>
        {support.map((s) => (
          <div key={s.id} className="flex min-h-[52px] items-center gap-2.5 rounded-card bg-white px-3.5 py-2 shadow-card ring-1 ring-[#DDD6FE]">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold">{s.name}</div>
              <div className="truncate text-[12.5px] text-slate-500">Supporting · {[s.designation, s.employeeId].filter(Boolean).join(' · ')}</div>
            </div>
            <button type="button" onClick={() => setSupport((x) => x.filter((y) => y.id !== s.id))} className="flex size-11 items-center justify-center rounded-lg text-slate-400" aria-label={`Remove ${s.name}`}>
              <X size={18} />
            </button>
          </div>
        ))}
        <HisStaffSearch
          big
          title="Supporting staff (from H360)"
          sub="search the whole hospital"
          offerLogin
          taken={[...picked, ...support.map((s) => s.id)]}
          onAdd={(a) => {
            if (picked.includes(a.id)) return toast(`${a.name} is already on the care team`, 'err')
            setSupport((x) => (x.some((y) => y.id === a.id) ? x : [...x, { id: a.id, name: a.name, designation: a.designation, employeeId: a.employeeId }]))
          }}
        />
      </div>

      <div>
        <FLabel>Instructions to team</FLabel>
        <AiTextarea aiRequestId={id} aiContext="instructions" className="hc-input hc-input-lg h-20 py-2.5" placeholder="Optional" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      </div>
      {canAccept && (
        <div className="flex items-center justify-between gap-3 rounded-card bg-[#FFFBEB] px-3.5 py-3 ring-1 ring-[#FDE68A]">
          <div className="text-[13.5px]">
            <b>Accept on their behalf</b>
            <div className="text-[12px] text-slate-600">{outside.includes(picked[0]) ? 'Outside staff have no app — you do the visit steps for them (audited)' : 'No waiting for the staff to tap Accept (override, audited)'}</div>
          </div>
          <Toggle on={acceptNow} onChange={setAcceptNow} label="Accept on their behalf" />
        </div>
      )}
        {needTimes && (
          <div className="rounded-lg bg-[#FFFBEB] p-3 ring-1 ring-[#FDE68A]">
            <div className="mb-2 text-[13px] font-semibold text-[#92400E]">Unico car · set the pick-up time for the requisition</div>
            <div className="grid grid-cols-2 gap-2.5">
              <label>
                <span className="hc-label">Pick-up at hospital *</span>
                <input type="time" className="hc-input hc-input-lg bg-white" value={pickup} onChange={(e) => setPickup(e.target.value)} />
              </label>
              <label>
                <span className="hc-label">Back at hospital (optional)</span>
                <input type="time" className="hc-input hc-input-lg bg-white" value={ret} onChange={(e) => setRet(e.target.value)} />
              </label>
            </div>
            <PickupQuickPicks visitTime={CAR?.visitTime} recent={CAR?.recent} value={pickup} onChange={setPickup} />
            <div className="mt-1.5 text-[11.5px] text-[#92400E]/80">The vehicle requisition goes to the security supervisor with the team names and these times.</div>
          </div>
        )}
      <NotifyPicker params={picked.length ? { events: ['ASSIGNED'], requestId: id, staffIds: [...picked, ...support.map((s) => s.id)] } : null} value={notify} onChange={setNotify} preview={{ templateKey: 'patient_assigned' }} />
      <div className="text-center text-[12px] text-slate-400">Score = skill 40 · availability 30 · zone 20 · workload 10. The first pick is primary{accepting ? '.' : ' and must accept within the timeout.'}</div>

      <FixedBottom note={!picked.length ? undefined : !ready ? `Pick ${size - picked.length} more or lower the team number` : transport ? 'The car requisition goes with this assignment' : undefined}>
        <button
          type="button"
          disabled={busy || !ready || (needTimes && !pickup)}
          className={bbtn('p', 'flex-1')}
          onClick={() =>
            run(
              () => api(`/requests/${id}/assign`, { body: { primaryStaffId: picked[0], secondaryStaffIds: picked.slice(1), supportStaffIds: support.map((s) => s.id).filter((x) => !picked.includes(x)), teamSize: size, instructions: instructions.trim() || undefined, acceptNow: accepting ? true : undefined, ...(needTimes ? { pickupTime: pickup, returnTime: ret || undefined } : {}), notify: notify ?? undefined } }),
              `${requestNo} assigned · team notified`,
              { redirect: `/m/admin/requests/${id}` },
            )
          }
        >
          {busy && <Loader2 size={18} className="animate-spin" />}
          {picked.length ? `Assign ${picked.length} · notify team` : 'Pick the care team'}
        </button>
      </FixedBottom>
    </>
  )
}
