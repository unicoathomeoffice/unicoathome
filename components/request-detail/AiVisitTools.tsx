'use client'
// Request page: AI tools for the whole visit — a 5-line summary, a handover note for the next shift, a follow-up
// message draft for the family. Each runs only on a click (one press = one AI call), from a compact digest of the visit
// with the patient's name and numbers hidden. Copy the result; nothing is saved or sent by the AI.
import { useState } from 'react'
import { Check, ClipboardCopy, Loader2, RotateCcw, Sparkles, X } from 'lucide-react'
import { api } from '@/components/client/api'
import { useAiCfg } from '@/components/client/AiAssist'
import { cx } from '@/lib/format'

const TOOLS = [
  { id: 'summary', label: 'Summarise this visit' },
  { id: 'handover', label: 'Handover note' },
  { id: 'followup', label: 'Follow-up message' },
] as const

export function AiVisitTools({ requestId }: { requestId: string }) {
  const cfg = useAiCfg()
  const [busy, setBusy] = useState<string | null>(null)
  const [res, setRes] = useState<{ id: string; label: string; text: string; costUsd: number; callId: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  if (!cfg.enabled) return null
  async function run(id: string, label: string) {
    setBusy(id)
    setErr(null)
    try {
      const r = await api<{ text: string; costUsd: number; callId: string }>('/ai/write', { body: { action: id, text: '', context: 'general', requestId } })
      setRes({ id, label, ...r })
      window.dispatchEvent(new Event('ai:used'))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(null)
    }
  }
  async function copy() {
    if (!res) return
    await navigator.clipboard.writeText(res.text).catch(() => {})
    api('/ai/feedback', { body: { callId: res.callId, outcome: 'accepted' } }).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  return (
    <div className="rounded-card bg-white px-4 py-3 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#6D28D9]">
          <Sparkles size={15} /> AI for this visit
        </span>
        {TOOLS.filter((t) => !cfg.off.includes(t.id)).map((t) => (
          <button key={t.id} type="button" disabled={!!busy} onClick={() => run(t.id, t.label)} className={cx('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold ring-1 transition disabled:opacity-60', res?.id === t.id ? 'bg-[#7C3AED] text-white ring-[#7C3AED]' : 'bg-[#F5F3FF] text-[#6D28D9] ring-[#DDD6FE] hover:bg-[#EDE9FE]')}>
            {busy === t.id ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} {t.label}
          </button>
        ))}
        <span className="ml-auto text-[11.5px] text-slate-400">runs only when pressed · patient name hidden from AI</span>
      </div>
      {err && <div className="mt-2 rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#B91C1C]">{err}</div>}
      {res && (
        <div className="mt-2.5 rounded-xl bg-[#FAF5FF] p-3 ring-1 ring-[#E9D5FF]">
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold text-[#6D28D9]">
            {res.label}
            <span className="rounded-full bg-white px-1.5 py-0.5 text-[10.5px] font-bold text-slate-500 ring-1 ring-slate-200">{res.costUsd > 0 ? `≈ ৳${(res.costUsd * cfg.bdtPerUsd).toFixed(2)}` : 'free'}</span>
            <button type="button" onClick={() => setRes(null)} className="ml-auto flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white" aria-label="Close">
              <X size={14} />
            </button>
          </div>
          <div className="whitespace-pre-wrap rounded-lg bg-white px-3 py-2 text-[13px] leading-[19px] text-slate-800 ring-1 ring-[#E9D5FF]">{res.text}</div>
          <div className="mt-2 flex gap-1.5">
            <button type="button" onClick={copy} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3 text-[12.5px] font-semibold text-white">
              {copied ? <Check size={14} /> : <ClipboardCopy size={14} />} {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" disabled={!!busy} onClick={() => run(res.id, res.label)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-white disabled:opacity-60">
              <RotateCcw size={14} /> Try again
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
