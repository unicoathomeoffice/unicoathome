'use client'
// Schedule page: the group message of every visit in this schedule — written once with {placeholders}, filled in for
// each visit (date, time, team, "Visit 2 of 4", next visit). Copy / open in WhatsApp stays on each visit's page; nothing
// is sent from here. Empty = the standard "Group message" template with the schedule lines.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Loader2, MessagesSquare, RotateCcw } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'

const CHIPS: [string, string][] = [
  ['patientName', 'Patient'],
  ['patientPhone', 'Phone'],
  ['address', 'Address'],
  ['serviceType', 'Service'],
  ['date', 'Date'],
  ['slot', 'Time'],
  ['schedule', 'Schedule'],
  ['visitOf', 'Visit x of y'],
  ['nextVisit', 'Next visit'],
  ['team', 'Team'],
  ['transport', 'Transport'],
  ['notes', 'Note'],
]

export function ScheduleGroupText({ id, saved, standard, previewId, canEdit }: { id: string; saved: string; standard: string; previewId: string | null; canEdit: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [text, setText] = useState(saved || standard)
  const [busy, setBusy] = useState<'' | 'save' | 'reset'>('')
  const [preview, setPreview] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const own = !!saved
  const dirty = text.trim() !== (saved || standard).trim()

  async function loadPreview() {
    if (!previewId) return
    try {
      const r = await api<{ text: string }>(`/requests/${previewId}/group-message`)
      setPreview(r.text)
    } catch {
      setPreview(null)
    }
  }
  useEffect(() => {
    loadPreview()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewId])

  function insert(key: string) {
    const el = box.current
    const tag = `{${key}}`
    if (!el) return setText((t) => `${t}${tag}`)
    const a = el.selectionStart ?? text.length
    const b = el.selectionEnd ?? a
    setText(text.slice(0, a) + tag + text.slice(b))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(a + tag.length, a + tag.length)
    })
  }
  async function save(reset = false) {
    setBusy(reset ? 'reset' : 'save')
    try {
      // the same as the standard text: keep none of our own (later changes to the template then apply here too)
      const value = reset || text.trim() === standard.trim() ? null : text
      await api(`/schedules/${id}`, { method: 'PATCH', body: { groupText: value } })
      if (reset) setText(standard)
      toast(reset ? 'Back to the standard group message' : 'Saved for every visit of this schedule')
      router.refresh()
      await loadPreview()
    } catch (e: any) {
      toast(e?.message ?? 'Could not save', 'err')
    } finally {
      setBusy('')
    }
  }

  return (
    <section id="group" className="scroll-mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/70">
      <div className="flex flex-wrap items-center gap-2">
        <MessagesSquare size={16} className="text-slate-500" />
        <div className="text-[15px] font-bold">Group message for every visit</div>
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] font-semibold text-slate-600">{own ? 'Own text' : 'Standard'}</span>
      </div>
      <p className="mt-1 text-[12.5px] text-slate-500">Written once, filled in for each visit. Copy it or open it in WhatsApp from the visit page; nothing is sent from here.</p>
      {canEdit ? (
        <>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {CHIPS.map(([k, l]) => (
              <button key={k} type="button" onClick={() => insert(k)} className="inline-flex h-7 items-center rounded-md border border-slate-200 bg-white px-2 text-[12px] font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50" title={`Insert {${k}}`}>
                {l}
              </button>
            ))}
          </div>
          <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(22, Math.max(10, text.split('\n').length + 1))} maxLength={2000} className="hc-input mt-2 min-h-[220px] font-mono text-[12.5px] leading-[19px]" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={btnClass('p', 'md')} disabled={!dirty || !!busy} onClick={() => save(false)}>
              {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save for every visit
            </button>
            {own && (
              <button type="button" className={btnClass('o', 'md')} disabled={!!busy} onClick={() => save(true)}>
                {busy === 'reset' ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />} Back to standard
              </button>
            )}
            <span className="ml-auto text-[11.5px] text-slate-400">Lines whose value is empty are left out</span>
          </div>
        </>
      ) : (
        <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-[13px] leading-[19px] text-slate-700">{saved || standard}</pre>
      )}
      {previewId && (
        <div className="mt-3 rounded-xl bg-[#F4F7FB] p-3 ring-1 ring-[#DDE5F0]">
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold text-slate-600">
            Next visit, as the group gets it{dirty && canEdit ? ' · save to see your changes' : ''}
            <Link href={`/requests/${previewId}`} className="ml-auto font-semibold text-[#0561D2] hover:underline">
              Open the visit
            </Link>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-[13px] leading-[19px] text-slate-800">{preview ?? 'Loading…'}</pre>
        </div>
      )}
    </section>
  )
}
