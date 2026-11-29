'use client'
// Referring doctor: type a name and pick from the hospital's staff list (H360 Employee Search, read-only — doctors
// first). Free text still works for a doctor from outside the hospital.
import { useEffect, useRef, useState } from 'react'
import { Loader2, Stethoscope } from 'lucide-react'
import { api } from '@/components/client'
import { cx } from '@/lib/format'

type Hit = { employeeId: string; name: string; designation?: string; department?: string; doctor: boolean }

export function DoctorPicker({ value, onChange, placeholder = 'Type a name — hospital doctors appear' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<Hit[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const typed = useRef(false) // only search what the person typed, not a picked value
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const term = value.trim()
    if (!typed.current || term.length < 2) {
      setHits([])
      setNote(null)
      return
    }
    let live = true
    const t = setTimeout(async () => {
      setBusy(true)
      try {
        const r = await api<{ items: Hit[]; offline?: boolean }>(`/h360/staff?doctors=1&q=${encodeURIComponent(term)}`)
        if (!live) return
        setHits(r.items ?? [])
        setNote(r.offline ? 'Hospital list not answering — type the name' : null)
        setOpen(true)
      } catch {
        if (live) setNote('Hospital list not answering — type the name')
      } finally {
        if (live) setBusy(false)
      }
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [value])

  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  function pick(h: Hit) {
    typed.current = false
    const extra = [h.designation, h.department].filter(Boolean).join(', ')
    onChange(`${h.name}${extra ? ` (${extra})` : ''}`)
    setOpen(false)
    setHits([])
  }

  return (
    <div ref={box} className="relative">
      <div className="relative">
        <Stethoscope size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className="hc-input pl-9"
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            typed.current = true
            onChange(e.target.value)
          }}
          onFocus={() => hits.length && setOpen(true)}
        />
        {busy && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" />}
      </div>
      {note && <div className="mt-1 text-[12px] text-slate-500">{note}</div>}
      {open && hits.length > 0 && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg bg-white py-1 shadow-[0_10px_30px_rgba(15,23,42,.15)] ring-1 ring-slate-200">
          {hits.map((h) => (
            <button key={h.employeeId} type="button" onClick={() => pick(h)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-primary-50">
              <span className={cx('mt-0.5 flex size-6 flex-none items-center justify-center rounded-full text-[10px] font-bold', h.doctor ? 'bg-primary-50 text-primary-700' : 'bg-slate-100 text-slate-500')}>{h.doctor ? 'Dr' : '·'}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold text-slate-800">{h.name}</span>
                <span className="block truncate text-[12px] text-slate-500">{[h.designation, h.department, `ID ${h.employeeId}`].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
