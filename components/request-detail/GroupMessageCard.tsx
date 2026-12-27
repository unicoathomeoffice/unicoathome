'use client'
// Request page: a tidy message about this request for the team's WhatsApp group — edit it, copy it, or open it in
// WhatsApp (you pick the group and press send). Nothing is sent from here. Format: Settings → Templates → Group message.
import { AiTextarea } from '@/components/client/AiAssist'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Check, Copy, Loader2, MessageCircle, RotateCcw } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'

type Line = { id: string; label: string; text: string }

function useGroupText(requestId: string) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [orig, setOrig] = useState('')
  const [status, setStatus] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [loading, setLoading] = useState(false)
  async function load() {
    setLoading(true)
    try {
      const r = await api<{ text: string; status?: string; lines?: Line[] }>(`/requests/${requestId}/group-message`)
      setText(r.text)
      setOrig(r.text)
      setStatus(r.status ?? '')
      setLines(r.lines ?? [])
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setLoading(false)
    }
  }
  return { text, setText, orig, status, lines, loading, load }
}

/** Tick / untick works on the text as it is now, so the sender's own edits stay. */
const withStatus = (text: string, status: string, on: boolean) => {
  const has = text.split('\n').includes(status)
  if (on && !has) {
    const [first, ...rest] = text.split('\n')
    return [first, status, ...rest].join('\n')
  }
  if (!on && has) return text.split('\n').filter((l) => l !== status).join('\n')
  return text
}
const withLine = (text: string, line: string, on: boolean) => {
  const has = text.includes(line)
  if (on && !has) return `${text.trimEnd()}\n\n${line}`
  if (!on && has) return text.replace(`\n\n${line}`, '').replace(`\n${line}`, '').replace(line, '').trimEnd()
  return text
}

function Editor({ requestId, canEditFormat, autoLoad, version, planId }: { requestId: string; canEditFormat: boolean; autoLoad: boolean; version?: number; planId?: string | null }) {
  const { text, setText, orig, status, lines, loading, load } = useGroupText(requestId)
  const statusOn = !!status && text.split('\n').includes(status)
  const edited = text !== orig
  const [copied, setCopied] = useState(false)
  const toast = useToast()
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (autoLoad) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // the request changed (address, team, time…): fresh text — unless the sender is editing it
  const firstVersion = useRef(version)
  useEffect(() => {
    if (version === undefined || version === firstVersion.current) return
    firstVersion.current = version
    if (!edited) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])
  // the box grows with the text
  useEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 560)}px`
  }, [text])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      ta.current?.select()
      document.execCommand('copy')
    }
    setCopied(true)
    toast('Copied — paste it in the group', 'ok')
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* a visit of a repeating schedule: the text is the schedule's, shared by every visit */}
      {planId && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-[#F4F7FB] px-3 py-2 text-[12.5px] text-slate-600 ring-1 ring-[#DDE5F0]">
          <span>Part of a schedule — this text is shared by every visit.</span>
          <Link href={`/schedules/${planId}#group`} className="font-semibold text-[#0561D2] hover:underline">
            Edit for all visits
          </Link>
        </div>
      )}
      {loading && !text ? (
        <div className="flex h-40 items-center justify-center rounded-lg bg-slate-50 ring-1 ring-slate-200">
          <Loader2 size={18} className="animate-spin text-slate-400" />
        </div>
      ) : (
        <AiTextarea aiRequestId={requestId} aiContext="message"
          ref={ta}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck
          className="hc-scroll min-h-[160px] w-full resize-none rounded-lg border-0 bg-[#F0FDF4] px-3.5 py-3 text-[13.5px] leading-[21px] text-slate-800 ring-1 ring-[#BBF7D0] focus:outline-none focus:ring-2 focus:ring-primary"
        />
      )}
      {text && (status || lines.length > 0) && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold text-slate-500">Add to the message</span>
          <div className="flex flex-wrap gap-1.5">
            {status && <Tick on={statusOn} label="Status" title={status.replace(/\*/g, '')} onChange={(on) => setText(withStatus(text, status, on))} />}
            {lines.map((l) => (
              <Tick key={l.id} on={text.includes(l.text)} label={l.label} title={l.text} onChange={(on) => setText(withLine(text, l.text, on))} />
            ))}
          </div>
        </div>
      )}
      <div className="flex items-center justify-between text-[12px] text-slate-500">
        <span>{edited ? 'Edited — only this copy changes' : 'Tap the text to edit before copying'}</span>
        <span>{text.length} chars</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={!text.trim()} onClick={copy} className={btnClass('p', 'md', 'w-full')}>
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy message'}
        </button>
        <a
          href={text.trim() ? `https://wa.me/?text=${encodeURIComponent(text)}` : undefined}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!text.trim()}
          className={btnClass('g', 'md', 'w-full')}
        >
          <MessageCircle size={16} /> Open in WhatsApp
        </a>
      </div>
      <div className="flex items-center justify-between">
        <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-600 hover:text-primary disabled:opacity-50">
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} {edited ? 'Reset to latest details' : 'Refresh from request'}
        </button>
        {canEditFormat && (
          <span className="flex gap-3">
            <Link href="/settings/message-types#group-lines" className="text-[12.5px] font-semibold text-primary hover:underline">
              Edit the lines
            </Link>
            <Link href="/settings/templates" className="text-[12.5px] font-semibold text-primary hover:underline">
              Edit the format
            </Link>
          </span>
        )}
      </div>
      <p className="text-[11.5px] leading-4 text-slate-400">Nothing is sent from here — WhatsApp opens and you choose the group.</p>
    </div>
  )
}

function Tick({ on, label, title, onChange }: { on: boolean; label: string; title: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      title={title}
      onClick={() => onChange(!on)}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold ring-1 transition-colors ${on ? 'bg-primary-50 text-primary-700 ring-primary/50' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50'}`}
    >
      <span className={`flex size-4 items-center justify-center rounded border ${on ? 'border-primary bg-primary text-white' : 'border-slate-300'}`}>{on && <Check size={12} strokeWidth={3} />}</span>
      {label}
    </button>
  )
}

/** Visit desk row content (loads when the row is opened). */
export function GroupMessageCard({ requestId, canEditFormat, version, planId }: { requestId: string; canEditFormat: boolean; version?: number; planId?: string | null }) {
  return <Editor requestId={requestId} canEditFormat={canEditFormat} autoLoad version={version} planId={planId} />
}

/** Opens by itself right after a request is made (`?share=1`); closing it drops the flag from the URL. */
export function GroupMessagePopup({ requestId, canEditFormat, planId }: { requestId: string; canEditFormat: boolean; planId?: string | null }) {
  const [open, setOpen] = useState(true)
  const router = useRouter()
  const path = usePathname()
  const sp = useSearchParams()
  function close() {
    setOpen(false)
    const q = new URLSearchParams(sp.toString())
    q.delete('share')
    router.replace(`${path}${q.size ? `?${q}` : ''}`, { scroll: false })
  }
  return (
    <Drawer open={open} onClose={close} title="Share with the team group" sub="Request saved — copy this message for your WhatsApp group" width={480}>
      <Editor requestId={requestId} canEditFormat={canEditFormat} autoLoad planId={planId} />
    </Drawer>
  )
}
