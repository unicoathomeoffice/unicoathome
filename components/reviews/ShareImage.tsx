'use client'
// Reviews page: a good review (4–5 ★ with a comment) as a square 1080×1080 picture to share — the patient's first name
// only, the service, the month, the staff who went (with their profile photo) and the hospital phone; never the phone, UHID, HC number or full name. Drawn in the
// browser (html-to-image, as the report's "Save image"), so nothing is stored or sent.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Copy, Download, Eye, Image as ImageIcon, Loader2, X } from 'lucide-react'
import { Overlay } from '@/components/client'
import { useToast } from '@/components/client/toast'
import { btnClass } from '@/components/ui'
import { bn, shortName } from './share-kit'
import { Card, LOOK_GROUPS, LOOKS, type Look } from './share-looks'
import type { ReviewItem } from '@/lib/services/reviews'

/** the preview pop-up shows the card at 540 × this (fits a 735 px high window) */
const VIEW_SCALE = 1
/** the last design picked is remembered on this computer */
const LOOK_KEY = 'hc-review-look'

/** "Share image" on a review card: view the picture first, download it, or copy it to paste in WhatsApp / Facebook. */
export function ShareImage({ r, phone }: { r: ReviewItem; phone?: string }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [drawing, setDrawing] = useState<'' | 'download' | 'copy'>('')
  const [done, setDone] = useState(false)
  const [view, setView] = useState(false)
  const [look, setLook] = useState<Look>('photo')
  const node = useRef<HTMLDivElement>(null)
  const running = useRef(false) // one picture per press (the effect may run twice in development)
  const menu = useRef<HTMLDivElement>(null)
  const canCopy = typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard?.write

  useEffect(() => {
    const saved = localStorage.getItem(LOOK_KEY) as Look | null
    if (saved && LOOKS.some((l) => l.key === saved)) setLook(saved)
  }, [])
  const pick = (l: Look) => {
    setLook(l)
    localStorage.setItem(LOOK_KEY, l)
  }

  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => !menu.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [open])

  // draw once the off-screen card is on the page and its fonts are in
  useEffect(() => {
    if (!drawing || running.current) return
    running.current = true
    ;(async () => {
      try {
        await document.fonts.load(`500 40px ${bn.style.fontFamily}`, 'অআক')
        await document.fonts.ready
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
        const el = node.current
        if (!el) throw new Error('Could not draw the picture')
        // the logo must be loaded before it is drawn
        await Promise.all([...el.querySelectorAll('img')].map((i) => (i.complete && i.naturalWidth ? null : i.decode().catch(() => null))))
        const { toBlob } = await import('html-to-image')
        const blob = await toBlob(el, { width: 1080, height: 1080, pixelRatio: 1, cacheBust: true, backgroundColor: '#ffffff' })
        if (!blob) throw new Error('Could not draw the picture')
        if (drawing === 'copy') {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
          toast('Picture copied — paste it in WhatsApp or Facebook', 'ok')
        } else {
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = `unico-review-${shortName(r.patient).split(' ')[0].toLowerCase()}-${(r.atIso || new Date().toISOString()).slice(0, 7)}.png`
          a.click()
          setTimeout(() => URL.revokeObjectURL(url), 4000)
          toast('Picture saved', 'ok')
        }
        setDone(true)
        setTimeout(() => setDone(false), 1800)
      } catch (e: any) {
        toast(e?.message ?? 'Could not make the picture', 'err')
      } finally {
        running.current = false
        setDrawing('')
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing])

  return (
    <div ref={menu} className="relative">
      <button type="button" className={btnClass('o', 'sm')} disabled={!!drawing} onClick={() => setOpen((o) => !o)} title="A picture of this review to share (first name only)">
        {drawing ? <Loader2 size={14} className="animate-spin" /> : done ? <Check size={14} /> : <ImageIcon size={14} />} Share image <ChevronDown size={13} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-[190px] overflow-hidden rounded-lg bg-white py-1 shadow-[0_8px_24px_rgba(12,27,63,.14)] ring-1 ring-[#DDE5F0]">
          <button type="button" onClick={() => (setOpen(false), setView(true))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50">
            <Eye size={14} /> View card
          </button>
          <button type="button" onClick={() => (setOpen(false), setDrawing('download'))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50">
            <Download size={14} /> Download PNG
          </button>
          {canCopy && (
            <button type="button" onClick={() => (setOpen(false), setDrawing('copy'))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50">
              <Copy size={14} /> Copy picture
            </button>
          )}
        </div>
      )}
      {/* the card as it will look, scaled to fit the screen, with the same buttons */}
      {view && (
        <Overlay>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C1B3F]/55 p-4" onMouseDown={(e) => e.target === e.currentTarget && setView(false)} role="dialog" aria-modal aria-label="Review picture">
            <div className="flex max-h-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_20px_60px_rgba(12,27,63,.35)]">
              <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
                <div className="text-[14px] font-semibold text-slate-800">Review picture</div>
                <span className="text-[12px] text-slate-500">1080 × 1080 · first name only</span>
                <button type="button" onClick={() => setView(false)} className="ml-auto flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Close">
                  <X size={16} />
                </button>
              </div>
              <div className="flex min-h-0 overflow-auto bg-[#F2F5FA]">
                {/* the designs */}
                <div className="flex w-[170px] flex-none flex-col overflow-y-auto border-r border-slate-200/70 bg-white p-2" role="radiogroup" aria-label="Design">
                  {LOOK_GROUPS.map((g) => (
                    <div key={g.label} className="mb-1">
                      <div className="px-2 pt-1.5 pb-1 text-[11px] font-semibold text-slate-400">{g.label}</div>
                      {g.looks.map((l) => (
                        <button key={l.key} type="button" role="radio" aria-checked={look === l.key} onClick={() => pick(l.key)} className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-[5px] text-left text-[12.5px] font-semibold transition ${look === l.key ? 'bg-[#EEF3FA] text-[#0B2A5E]' : 'text-slate-600 hover:bg-slate-50'}`}>
                          <span className={`size-[18px] flex-none rounded-full ring-1 ${look === l.key ? 'ring-2 ring-[#0561D2] ring-offset-1' : 'ring-slate-200'}`} style={{ background: l.swatch }} aria-hidden />
                          {l.label}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="p-4">
                  <div className="overflow-hidden rounded-lg shadow-[0_2px_10px_rgba(12,27,63,.12)]" style={{ width: 540 * VIEW_SCALE, height: 540 * VIEW_SCALE }}>
                    <div style={{ width: 1080, height: 1080, transform: `scale(${VIEW_SCALE / 2})`, transformOrigin: '0 0' }}>
                      <Card r={r} phone={phone} look={look} />
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-2.5">
                {canCopy && (
                  <button type="button" className={btnClass('o', 'md')} disabled={!!drawing} onClick={() => setDrawing('copy')}>
                    {drawing === 'copy' ? <Loader2 size={15} className="animate-spin" /> : <Copy size={15} />} Copy picture
                  </button>
                )}
                <button type="button" className={btnClass('p', 'md')} disabled={!!drawing} onClick={() => setDrawing('download')}>
                  {drawing === 'download' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Download PNG
                </button>
              </div>
            </div>
          </div>
        </Overlay>
      )}
      {drawing &&
        createPortal(
          <div aria-hidden style={{ position: 'fixed', left: -12000, top: 0, pointerEvents: 'none' }}>
            <div ref={node}>
              <Card r={r} phone={phone} look={look} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
