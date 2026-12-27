'use client'
// Reviews page: a good review (4–5 ★ with a comment) as a square 1080×1080 picture to share — the patient's first name
// only, the service, the month and the staff who went; never the phone, UHID, HC number or full name. Drawn in the
// browser (html-to-image, as the report's "Save image"), so nothing is stored or sent.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Noto_Sans_Bengali } from 'next/font/google'
import { Check, ChevronDown, Copy, Download, Eye, Image as ImageIcon, Loader2, Star, X } from 'lucide-react'
import { Overlay } from '@/components/client'
import { useToast } from '@/components/client/toast'
import { btnClass } from '@/components/ui'
import { displayName, FEEDBACK_TAGS, RATING_WORD_EN } from '@/lib/feedback'
import type { ReviewItem } from '@/lib/services/reviews'

const bn = Noto_Sans_Bengali({ subsets: ['bengali'], weight: ['500', '700'], display: 'swap', variable: '--font-bn-share' })

const NAVY = '#0B2A5E'
const INK = '#0C1B3F'
const MUTED = '#5B6B86'
const TEAL = '#14ACC2'
const FONT = 'var(--font-dm-sans), var(--font-bn-share), system-ui, sans-serif'
/** the preview pop-up shows the card at 540 × this (fits a 735 px high window) */
const VIEW_SCALE = 1

/** "MST. RAHIMA BEGUM" → "Rahima B." */
export function shortName(full: string) {
  const w = displayName(full).split(' ').filter(Boolean)
  return w.length ? `${w[0]}${w[1] ? ` ${w[1][0].toUpperCase()}.` : ''}` : 'A patient'
}

const monthOf = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', month: 'long', year: 'numeric' }) : '')

/** The picture itself (1080×1080, inline styles so the drawing matches the screen exactly). */
function Card({ r }: { r: ReviewItem }) {
  const raw = (r.comment ?? '').replace(/\s+/g, ' ').trim()
  const text = raw.length > 420 ? `${raw.slice(0, 417).trimEnd()}…` : raw
  const size = text.length <= 110 ? 50 : text.length <= 200 ? 43 : text.length <= 300 ? 37 : 32
  const good = r.tags.map((t) => FEEDBACK_TAGS.find((x) => x.key === t)).filter((t) => t?.good).slice(0, 4)
  const staff = r.staff.slice(0, 2).map((s) => `${s.name}${s.designation ? `, ${s.designation}` : ''}`)
  return (
    <div className={bn.variable} style={{ width: 1080, height: 1080, display: 'flex', flexDirection: 'column', background: '#FFFFFF', fontFamily: FONT, color: INK }}>
      {/* header band */}
      <div style={{ height: 170, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 80px', background: `linear-gradient(120deg, #081F49, ${NAVY} 60%, #123A7C)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Unico Hospitals" style={{ height: 70, filter: 'brightness(0) invert(1)' }} />
        <div style={{ textAlign: 'right', color: '#FFFFFF' }}>
          <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: 0.2 }}>Home Care</div>
          <div style={{ fontSize: 21, fontWeight: 500, color: 'rgba(255,255,255,.72)', marginTop: 4 }}>What our patients say</div>
        </div>
      </div>

      {/* stars + the patient's words */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '24px 80px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {[1, 2, 3, 4, 5].map((i) => (
              <Star key={i} size={54} strokeWidth={1.5} fill={i <= r.rating ? '#F5B83D' : 'none'} color={i <= r.rating ? '#F5B83D' : '#D3DCEA'} />
            ))}
          </div>
          <div style={{ fontSize: 32, fontWeight: 700, color: NAVY }}>{RATING_WORD_EN[r.rating]}</div>
        </div>
        <div style={{ marginTop: 44, display: 'flex', gap: 24 }}>
          <div style={{ width: 6, flex: 'none', borderRadius: 3, background: TEAL }} />
          <div style={{ fontSize: size, lineHeight: 1.38, fontWeight: 500, overflowWrap: 'anywhere' }}>{text}</div>
        </div>
        {good.length > 0 && (
          <div style={{ marginTop: 36, display: 'flex', flexWrap: 'wrap', gap: 12, paddingLeft: 30 }}>
            {good.map((t) => (
              <span key={t!.key} style={{ fontSize: 23, fontWeight: 600, color: '#0A6B34', background: '#E7F5EC', borderRadius: 999, padding: '8px 20px' }}>
                {t!.en}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* who and when */}
      <div style={{ flex: 'none', padding: '0 80px 56px', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 40 }}>
        <div>
          <div style={{ fontSize: 34, fontWeight: 700 }}>— {shortName(r.patient)}</div>
          <div style={{ fontSize: 23, color: MUTED, marginTop: 8 }}>{[r.service, monthOf(r.atIso)].filter(Boolean).join(' · ')}</div>
          {staff.length > 0 && <div style={{ fontSize: 23, color: MUTED, marginTop: 6 }}>Visit by {staff.join(' and ')}</div>}
        </div>
      </div>
      <div style={{ height: 64, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F2F5FA', borderTop: '1px solid #DDE5F0', fontSize: 21, fontWeight: 600, color: MUTED }}>
        Unico Hospitals · Family Medicine · Home Care
      </div>
    </div>
  )
}

/** "Share image" on a review card: view the picture first, download it, or copy it to paste in WhatsApp / Facebook. */
export function ShareImage({ r }: { r: ReviewItem }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [drawing, setDrawing] = useState<'' | 'download' | 'copy'>('')
  const [done, setDone] = useState(false)
  const [view, setView] = useState(false)
  const node = useRef<HTMLDivElement>(null)
  const running = useRef(false) // one picture per press (the effect may run twice in development)
  const menu = useRef<HTMLDivElement>(null)
  const canCopy = typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard?.write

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
              <div className="overflow-auto bg-[#F2F5FA] p-4">
                <div className="overflow-hidden rounded-lg shadow-[0_2px_10px_rgba(12,27,63,.12)]" style={{ width: 540 * VIEW_SCALE, height: 540 * VIEW_SCALE }}>
                  <div style={{ width: 1080, height: 1080, transform: `scale(${VIEW_SCALE / 2})`, transformOrigin: '0 0' }}>
                    <Card r={r} />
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
              <Card r={r} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
