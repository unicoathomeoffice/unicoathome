'use client'
// Request page: AI tools for the whole visit — a labelled summary, an SBAR handover note, a follow-up message for the
// family (Bangla first), and a WhatsApp brief for the care team. Each runs only on a click (one press = one AI call),
// from a digest of the visit with the patient's name and numbers hidden. The answer can be edited, copied, or sent on
// WhatsApp — to the patient or to the ticked team members; every WhatsApp waits in the Outbox for approval. What staff
// send or copy (as edited) teaches the AI the hospital's style for that tool.
import { useMemo, useState } from 'react'
import { Check, ClipboardCopy, Loader2, RotateCcw, Send, Sparkles, X } from 'lucide-react'
import { api } from '@/components/client/api'
import { useToast } from '@/components/client'
import { useAiCfg } from '@/components/client/AiAssist'
import { cx } from '@/lib/format'

export type ToolPerson = { id: string; name: string; designation?: string; role?: string; hasWhatsApp: boolean }

const TOOLS = [
  { id: 'summary', label: 'Summarise this visit', to: 'team' as const },
  { id: 'handover', label: 'Handover note', to: 'team' as const },
  { id: 'followup', label: 'Follow-up to patient', to: 'patient' as const },
  { id: 'team', label: 'Message to team', to: 'team' as const },
]

type Res = { id: string; label: string; to: 'patient' | 'team'; text: string; original: string; costUsd: number; callId: string }

// text / fill of the pills, in the design's order: violet, blue, green, orange, blue
const PILLS: [string, string][] = [['#5A17C4', '#E0D8FB'], ['#0A55C4', '#C6DFFC'], ['#0A6B34', '#D2F4DD'], ['#A83800', '#FDE0D0'], ['#0A55C4', '#C6DFFC']]

export function AiVisitTools({ requestId, team = [], patient }: { requestId: string; team?: ToolPerson[]; patient?: { name: string; consent: boolean; hasWhatsApp: boolean } }) {
  const cfg = useAiCfg()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [res, setRes] = useState<Res | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [sending, setSending] = useState(false)
  const reachable = useMemo(() => team.filter((p) => p.hasWhatsApp), [team])
  const [picked, setPicked] = useState<string[]>(() => reachable.map((p) => p.id))
  if (!cfg.enabled) return null

  async function run(id: string, label: string, to: 'patient' | 'team') {
    setBusy(id)
    setErr(null)
    try {
      const r = await api<{ text: string; costUsd: number; callId: string }>('/ai/write', { body: { action: id, text: '', context: to === 'patient' ? 'patient' : 'general', requestId } })
      setRes({ id, label, to, text: r.text, original: r.text, costUsd: r.costUsd, callId: r.callId })
      window.dispatchEvent(new Event('ai:used'))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(null)
    }
  }
  /** the learning signal: what was kept (as edited) */
  const learn = (r: Res) => api('/ai/feedback', { body: { callId: r.callId, outcome: r.text.trim() !== r.original.trim() ? 'edited' : 'accepted', output: r.text } }).catch(() => {})

  async function copy() {
    if (!res) return
    await navigator.clipboard.writeText(res.text).catch(() => {})
    learn(res)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  async function send(target: 'patient' | 'team') {
    if (!res || !res.text.trim()) return
    setSending(true)
    try {
      const out: any[] = []
      if (target === 'patient') out.push(await api('/messages/whatsapp', { body: { to: 'patient', requestId, text: res.text, mode: 'auto' } }))
      else for (const id of picked) out.push(await api('/messages/whatsapp', { body: { to: 'staff', staffId: id, requestId, text: res.text, mode: 'auto' } }))
      learn(res)
      const links = out.filter((o) => !o.auto && o.url)
      if (links.length) {
        // the hospital number is not linked: open WhatsApp with the message ready (one tab per person)
        for (const l of links) window.open(l.url, '_blank', 'noopener')
        toast('Opened in WhatsApp — press Send there', 'ok')
      } else toast(`${out.length} message${out.length === 1 ? '' : 's'} waiting in the Outbox for approval`, 'ok')
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setSending(false)
    }
  }
  const edited = res && res.text.trim() !== res.original.trim()
  const money = (usd: number) => (usd > 0 ? `৳${(usd * cfg.bdtPerUsd).toFixed(2)}` : 'free')

  return (
    <div>
      {/* the design's row of coloured pills: one press = one AI draft for this visit */}
      <div className="flex flex-wrap items-center gap-2">
        {TOOLS.filter((t) => !cfg.off.includes(t.id) && (t.to !== 'patient' || patient)).map((t, i) => {
          const [fg, bg] = PILLS[i % PILLS.length]
          const on = res?.id === t.id
          return (
            <button key={t.id} type="button" disabled={!!busy} onClick={() => run(t.id, t.label, t.to)} title="AI draft · runs only when pressed" style={on ? { background: fg, color: '#fff' } : { background: bg, color: fg }} className="inline-flex h-[34px] items-center gap-1.5 rounded-full px-3 text-[13px] font-bold shadow-[0_2px_6px_rgba(40,90,160,0.10)] transition hover:brightness-[.97] disabled:opacity-60">
              {busy === t.id ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t.label}
            </button>
          )
        })}
        <span className="ml-auto max-w-[300px] text-right text-[11.5px] leading-[14px] text-[#48608A]">AI · runs only when pressed · patient name hidden from AI · patient messages in বাংলা first</span>
      </div>
      {err && <div className="mt-2 rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#B91C1C]">{err}</div>}
      {res && (
        <div className="mt-2.5 rounded-[13px] bg-[#FAF5FF] p-3 shadow-[0_5px_16px_rgba(40,90,160,0.16)] ring-1 ring-[#E9D5FF]">
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold text-[#6D28D9]">
            {res.label}
            <span className="rounded-full bg-white px-1.5 py-0.5 text-[10.5px] font-bold text-slate-500 ring-1 ring-slate-200">{money(res.costUsd)}</span>
            {edited && <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.5 text-[10.5px] font-bold text-[#B45309]">edited · the AI learns from this</span>}
            <button type="button" onClick={() => { api('/ai/feedback', { body: { callId: res.callId, outcome: 'cancelled' } }).catch(() => {}); setRes(null) }} className="ml-auto flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white" aria-label="Close">
              <X size={14} />
            </button>
          </div>
          <textarea value={res.text} onChange={(e) => setRes({ ...res, text: e.target.value })} rows={Math.min(18, Math.max(5, res.text.split('\n').length + 1))} className="w-full rounded-lg bg-white px-3 py-2 text-[13px] leading-[20px] text-slate-800 outline-none ring-1 ring-[#E9D5FF] focus:ring-[#A78BFA]" />
          {res.to === 'team' && reachable.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
              <span className="font-semibold text-slate-600">Send to:</span>
              {reachable.map((p) => {
                const on = picked.includes(p.id)
                return (
                  <button key={p.id} type="button" onClick={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])} className={cx('inline-flex h-7 items-center gap-1 rounded-full px-2.5 font-semibold ring-1', on ? 'bg-[#DCFCE7] text-[#15803D] ring-[#86EFAC]' : 'bg-white text-slate-500 ring-slate-200')}>
                    {on && <Check size={12} />} {p.name}
                    {p.designation ? <span className="font-normal opacity-70">· {p.designation}</span> : null}
                  </button>
                )
              })}
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {res.to === 'patient' && patient && (
              <button type="button" disabled={sending || !patient.consent || !patient.hasWhatsApp} onClick={() => send('patient')} title={!patient.consent ? 'The patient has not agreed to WhatsApp' : !patient.hasWhatsApp ? 'No WhatsApp number' : `Send to ${patient.name} — waits in the Outbox for approval`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-[12.5px] font-semibold text-white disabled:opacity-50">
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send to patient on WhatsApp
              </button>
            )}
            {res.to === 'team' && reachable.length > 0 && (
              <button type="button" disabled={sending || !picked.length} onClick={() => send('team')} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-[12.5px] font-semibold text-white disabled:opacity-50">
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send to {picked.length === reachable.length ? 'team' : `${picked.length}`} on WhatsApp
              </button>
            )}
            <button type="button" onClick={copy} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3 text-[12.5px] font-semibold text-white">
              {copied ? <Check size={14} /> : <ClipboardCopy size={14} />} {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" disabled={!!busy} onClick={() => { api('/ai/feedback', { body: { callId: res.callId, outcome: 'retried' } }).catch(() => {}); run(res.id, res.label, res.to) }} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-white disabled:opacity-60">
              <RotateCcw size={14} /> Try again
            </button>
            <span className="ml-auto self-center text-[11px] text-slate-400">Edit before sending — every WhatsApp waits in the Outbox</span>
          </div>
        </div>
      )}
    </div>
  )
}
