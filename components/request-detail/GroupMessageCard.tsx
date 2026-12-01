'use client'
// Request page: a tidy message about this request for the team's WhatsApp group — edit it, copy it, or open it in
// WhatsApp (you pick the group and press send). Nothing is sent from here. Format: Settings → Templates → Group message.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Check, Copy, Loader2, MessageCircle, RotateCcw } from 'lucide-react'
import { api, Drawer, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'

function useGroupText(requestId: string) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [orig, setOrig] = useState('')
  const [loading, setLoading] = useState(false)
  async function load() {
    setLoading(true)
    try {
      const r = await api<{ text: string }>(`/requests/${requestId}/group-message`)
      setText(r.text)
      setOrig(r.text)
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setLoading(false)
    }
  }
  return { text, setText, edited: text !== orig, loading, load }
}

function Editor({ requestId, canEditFormat, autoLoad }: { requestId: string; canEditFormat: boolean; autoLoad: boolean }) {
  const { text, setText, edited, loading, load } = useGroupText(requestId)
  const [copied, setCopied] = useState(false)
  const toast = useToast()
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (autoLoad) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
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
      {loading && !text ? (
        <div className="flex h-40 items-center justify-center rounded-lg bg-slate-50 ring-1 ring-slate-200">
          <Loader2 size={18} className="animate-spin text-slate-400" />
        </div>
      ) : (
        <textarea
          ref={ta}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck
          className="hc-scroll min-h-[160px] w-full resize-none rounded-lg border-0 bg-[#F0FDF4] px-3.5 py-3 text-[13.5px] leading-[21px] text-slate-800 ring-1 ring-[#BBF7D0] focus:outline-none focus:ring-2 focus:ring-primary"
        />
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
          <Link href="/settings/templates" className="text-[12.5px] font-semibold text-primary hover:underline">
            Edit the format
          </Link>
        )}
      </div>
      <p className="text-[11.5px] leading-4 text-slate-400">Nothing is sent from here — WhatsApp opens and you choose the group.</p>
    </div>
  )
}

/** Visit desk row content (loads when the row is opened). */
export function GroupMessageCard({ requestId, canEditFormat }: { requestId: string; canEditFormat: boolean }) {
  return <Editor requestId={requestId} canEditFormat={canEditFormat} autoLoad />
}

/** Opens by itself right after a request is made (`?share=1`); closing it drops the flag from the URL. */
export function GroupMessagePopup({ requestId, canEditFormat }: { requestId: string; canEditFormat: boolean }) {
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
      <Editor requestId={requestId} canEditFormat={canEditFormat} autoLoad />
    </Drawer>
  )
}
