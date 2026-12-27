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
const TEAL = '#14ACC2'
const GOLD = '#F5B83D'
const FONT = 'var(--font-dm-sans), var(--font-bn-share), system-ui, sans-serif'
/** the preview pop-up shows the card at 540 × this (fits a 735 px high window) */
const VIEW_SCALE = 1

/** "MST. RAHIMA BEGUM" → "Rahima B." */
export function shortName(full: string) {
  const w = displayName(full).split(' ').filter(Boolean)
  return w.length ? `${w[0]}${w[1] ? ` ${w[1][0].toUpperCase()}.` : ''}` : 'A patient'
}

const monthOf = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', month: 'long', year: 'numeric' }) : '')

const initials = (name: string) =>
  displayName(name)
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '•'

/** the three looks a review picture can have; the last one picked is remembered on this computer */
type Look = 'bubble' | 'bright' | 'navy'
const LOOKS: { key: Look; label: string }[] = [
  { key: 'bubble', label: 'Speech bubble' },
  { key: 'bright', label: 'Bright' },
  { key: 'navy', label: 'Navy' },
]
const LOOK_KEY = 'hc-review-look'
const QUOTE = 'M0 48V28C0 12 8 3 24 0l3 7c-9 3-13 9-13 17h12v24H0Zm36 0V28c0-16 8-25 24-28l3 7c-9 3-13 9-13 17h12v24H36Z'
const GREY = '#5B6B86'

function wordsOf(r: ReviewItem, max = 300) {
  const raw = (r.comment ?? '').replace(/\s+/g, ' ').trim()
  const text = raw.length > max ? `${raw.slice(0, max - 3).trimEnd()}…` : raw
  return { text, n: text.length }
}
const goodOf = (r: ReviewItem, max = 3) => r.tags.map((t) => FEEDBACK_TAGS.find((x) => x.key === t)).filter((t) => t?.good).slice(0, max)

function Card({ r, look }: { r: ReviewItem; look: Look }) {
  return look === 'navy' ? <NavyCard r={r} /> : look === 'bright' ? <BrightCard r={r} /> : <BubbleCard r={r} />
}

function Stars({ rating, size, gap = 6, empty = '#D3DCEA' }: { rating: number; size: number; gap?: number; empty?: string }) {
  return (
    <div style={{ display: 'flex', gap }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} strokeWidth={1.5} fill={i <= rating ? GOLD : 'none'} color={i <= rating ? GOLD : empty} />
      ))}
    </div>
  )
}

function Chip({ label }: { label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 'none', whiteSpace: 'nowrap', fontSize: 20, fontWeight: 600, color: '#0A6B34', background: '#E9F6EE', border: '1.5px solid #CBEBD7', borderRadius: 999, padding: '7px 16px 7px 11px' }}>
      <Check size={19} strokeWidth={3} /> {label}
    </span>
  )
}

/** Speech bubble: white with bold teal / blue circles, "What our patient says", the words in a bubble that points to
 *  the patient, and the team beside them. */
function BubbleCard({ r }: { r: ReviewItem }) {
  const { text, n } = wordsOf(r, 330)
  const size = n <= 24 ? 74 : n <= 44 ? 62 : n <= 80 ? 52 : n <= 130 ? 44 : n <= 200 ? 37 : n <= 250 ? 33 : 30
  const good = n <= 130 ? goodOf(r) : []
  const staff = r.staff.slice(0, 2)
  const more = r.staff.length - staff.length
  return (
    <div className={bn.variable} style={{ position: 'relative', width: 1080, height: 1080, overflow: 'hidden', fontFamily: FONT, color: INK, background: '#FFFFFF' }}>
      {/* shapes */}
      <div style={{ position: 'absolute', left: 610, top: -330, width: 760, height: 760, borderRadius: 999, border: '2px solid rgba(20,172,194,.28)' }} />
      <div style={{ position: 'absolute', left: 680, top: -260, width: 620, height: 620, borderRadius: 999, background: 'linear-gradient(135deg, #19B9CC 0%, #0B7FD6 55%, #0561D2 100%)' }} />
      <div style={{ position: 'absolute', left: -150, bottom: -150, width: 300, height: 300, borderRadius: 999, background: `linear-gradient(135deg, #123A7C, ${NAVY})` }} />
      <div style={{ position: 'absolute', left: 118, bottom: 96, width: 26, height: 26, borderRadius: 999, background: GOLD }} />
      <div style={{ position: 'absolute', right: 56, bottom: 118, width: 176, height: 110, backgroundImage: 'radial-gradient(#C3D8F0 2.6px, transparent 2.8px)', backgroundSize: '22px 22px' }} />

      {/* logo, and the label on the circle */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="Unico Hospitals" style={{ position: 'absolute', left: 72, top: 60, height: 76 }} />
      <div style={{ position: 'absolute', right: 84, top: 74, textAlign: 'right', color: '#FFFFFF' }}>
        <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1 }}>Patient</div>
        <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1 }}>feedback</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <Stars rating={5} size={20} gap={3} />
        </div>
      </div>

      {/* heading, bubble, patient + team — one group, centred in the space */}
      <div style={{ position: 'absolute', left: 72, right: 72, top: 176, bottom: 130, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={{ fontSize: 54, fontWeight: 800, color: NAVY, letterSpacing: -1, lineHeight: 1.05 }}>What our patient says</div>
        <div style={{ width: 84, height: 8, borderRadius: 99, background: TEAL, marginTop: 16 }} />

        <div style={{ position: 'relative', marginTop: 74, background: '#FFFFFF', borderRadius: 36, border: '2px solid #E2ECF7', boxShadow: '0 24px 60px rgba(12,40,90,.13)', padding: '68px 60px 50px' }}>
          <div style={{ position: 'absolute', left: 52, top: -52, width: 104, height: 104, borderRadius: 999, background: 'linear-gradient(135deg, #19B9CC, #0561D2)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 8px #FFFFFF' }}>
            <svg viewBox="0 0 64 48" width={46} height={35} aria-hidden>
              <path d={QUOTE} fill="#FFFFFF" />
            </svg>
          </div>
          <div style={{ position: 'absolute', right: 56, top: 30, display: 'flex', alignItems: 'center', gap: 12 }}>
            <Stars rating={r.rating} size={34} gap={4} />
            <span style={{ fontSize: 22, fontWeight: 700, color: GREY }}>{RATING_WORD_EN[r.rating]}</span>
          </div>
          <div style={{ marginTop: 12, fontSize: size, lineHeight: 1.3, fontWeight: 600, color: INK, letterSpacing: n <= 44 ? -0.8 : -0.2, overflowWrap: 'anywhere' }}>{text}</div>
          {good.length > 0 && (
            <div style={{ display: 'flex', gap: 10, marginTop: 28, overflow: 'hidden' }}>
              {good.map((t) => (
                <Chip key={t!.key} label={t!.en} />
              ))}
            </div>
          )}
          {/* the tail, pointing at the patient */}
          <div style={{ position: 'absolute', left: 92, bottom: -22, width: 42, height: 42, background: '#FFFFFF', borderRight: '2px solid #E2ECF7', borderBottom: '2px solid #E2ECF7', transform: 'rotate(45deg)' }} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 30, marginTop: 40 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flex: '1 1 0', minWidth: 0, paddingLeft: 30 }}>
            <div style={{ width: 82, height: 82, flex: 'none', borderRadius: 999, background: `linear-gradient(140deg, #FBD989, ${GOLD})`, boxShadow: `0 0 0 5px #FFFFFF, 0 0 0 8px ${GOLD}`, color: '#5A3A00', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 29, fontWeight: 800 }}>
              {initials(r.patient)}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 32, fontWeight: 800, color: NAVY, lineHeight: 1.15 }}>{shortName(r.patient)}</div>
              <div style={{ fontSize: 20, color: GREY, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[r.service, monthOf(r.atIso)].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
          {staff.length > 0 && (
            <div style={{ flex: 'none', maxWidth: 470, display: 'flex', flexDirection: 'column', gap: 8, background: '#F2F7FD', borderRadius: 20, padding: '14px 20px' }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#0B7FD6' }}>Cared for by</div>
              {staff.map((s) => (
                <div key={s.name} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  <span style={{ fontSize: 20, fontWeight: 700, color: INK }}>{s.name}</span>
                  {s.designation && <span style={{ fontSize: 18, color: GREY }}> · {s.designation}</span>}
                </div>
              ))}
              {more > 0 && <div style={{ fontSize: 17, color: GREY }}>+ {more} more</div>}
            </div>
          )}
        </div>
      </div>

      <div style={{ position: 'absolute', right: 72, bottom: 46, fontSize: 20, fontWeight: 600, color: '#6B7A93' }}>
        Unico Hospitals · Family Medicine · <span style={{ color: '#0B7FD6' }}>Home Care</span>
      </div>
    </div>
  )
}

/** Bright: a light, centred poster — big gold stars, the words in the middle, the patient and the team, a teal wave. */
function BrightCard({ r }: { r: ReviewItem }) {
  const { text, n } = wordsOf(r, 280)
  const size = n <= 24 ? 76 : n <= 44 ? 64 : n <= 80 ? 52 : n <= 130 ? 44 : n <= 200 ? 37 : 32
  const good = n <= 130 ? goodOf(r) : []
  const team = r.staff.slice(0, 2).map((s) => (s.designation ? `${s.name} (${s.designation})` : s.name))
  const more = r.staff.length - team.length
  return (
    <div
      className={bn.variable}
      style={{
        position: 'relative',
        width: 1080,
        height: 1080,
        overflow: 'hidden',
        fontFamily: FONT,
        color: INK,
        background: 'radial-gradient(circle at 8% 12%, rgba(20,172,194,.20), transparent 30%), radial-gradient(circle at 94% 26%, rgba(5,97,210,.14), transparent 32%), linear-gradient(180deg, #E6F4FB 0%, #F7FBFE 46%, #FFFFFF 70%)',
      }}
    >
      <div style={{ position: 'absolute', left: -90, top: 300, width: 220, height: 220, borderRadius: 999, border: '22px solid rgba(20,172,194,.12)' }} />
      <div style={{ position: 'absolute', right: -60, top: 120, width: 150, height: 150, borderRadius: 999, background: 'rgba(245,184,61,.16)' }} />

      {/* wave */}
      <svg viewBox="0 0 1080 190" width={1080} height={190} preserveAspectRatio="none" style={{ position: 'absolute', left: 0, bottom: 0 }} aria-hidden>
        <defs>
          <linearGradient id="hcw" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#14ACC2" />
            <stop offset="1" stopColor="#0561D2" />
          </linearGradient>
        </defs>
        <path d="M0 70C180 20 360 30 540 70C720 110 900 110 1080 60V190H0Z" fill="rgba(20,172,194,.18)" />
        <path d="M0 100C200 60 380 70 560 100C740 130 900 120 1080 90V190H0Z" fill="url(#hcw)" />
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, textAlign: 'center', fontSize: 21, fontWeight: 700, color: '#FFFFFF', letterSpacing: 0.3 }}>Unico Hospitals · Family Medicine · Home Care</div>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="Unico Hospitals" style={{ position: 'absolute', left: '50%', top: 58, height: 80, transform: 'translateX(-50%)' }} />

      <div style={{ position: 'absolute', left: 90, right: 90, top: 170, bottom: 170, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '9px 22px', borderRadius: 999, background: '#FFFFFF', boxShadow: '0 4px 14px rgba(12,40,90,.08)', fontSize: 21, fontWeight: 700, color: '#0B7FD6' }}>
          <span style={{ width: 9, height: 9, borderRadius: 99, background: TEAL }} /> Patient feedback
        </div>
        <div style={{ marginTop: 30, filter: 'drop-shadow(0 6px 10px rgba(245,184,61,.35))' }}>
          <Stars rating={r.rating} size={62} gap={8} />
        </div>
        <div style={{ fontSize: 24, fontWeight: 700, color: GREY, marginTop: 10 }}>{RATING_WORD_EN[r.rating]}</div>

        <div style={{ position: 'relative', marginTop: 34, maxWidth: 880 }}>
          <svg viewBox="0 0 64 48" width={58} height={44} aria-hidden style={{ position: 'absolute', left: -34, top: -30, opacity: 0.9 }}>
            <path d={QUOTE} fill={GOLD} />
          </svg>
          <div style={{ fontSize: size, lineHeight: 1.28, fontWeight: 700, color: NAVY, letterSpacing: n <= 44 ? -1 : -0.3, overflowWrap: 'anywhere', textWrap: 'balance' as any }}>{text}</div>
        </div>

        {good.length > 0 && (
          <div style={{ display: 'flex', gap: 10, marginTop: 28, justifyContent: 'center' }}>
            {good.map((t) => (
              <Chip key={t!.key} label={t!.en} />
            ))}
          </div>
        )}

        <div style={{ width: 64, height: 5, borderRadius: 99, background: GOLD, marginTop: 34 }} />
        <div style={{ fontSize: 32, fontWeight: 800, color: INK, marginTop: 18 }}>{shortName(r.patient)}</div>
        <div style={{ fontSize: 20, color: GREY, marginTop: 4 }}>{[r.service, monthOf(r.atIso)].filter(Boolean).join(' · ')}</div>
        {team.length > 0 && (
          <div style={{ fontSize: 19, color: GREY, marginTop: 12, maxWidth: 860 }}>
            Cared for by <span style={{ fontWeight: 700, color: '#0B7FD6' }}>{team.join(' & ')}</span>
            {more > 0 && ` + ${more} more`}
          </div>
        )}
      </div>
    </div>
  )
}

/** The picture itself (1080×1080, inline styles so the drawing matches the screen exactly). The patient's words are
 *  the picture: large white type on navy with a faint home-care drawing, a round rating badge on the seam, and the
 *  patient and the team on white below. */
function NavyCard({ r }: { r: ReviewItem }) {
  const raw = (r.comment ?? '').replace(/\s+/g, ' ').trim()
  const text = raw.length > 320 ? `${raw.slice(0, 317).trimEnd()}…` : raw
  const n = text.length
  const size = n <= 24 ? 92 : n <= 44 ? 78 : n <= 80 ? 62 : n <= 130 ? 52 : n <= 200 ? 44 : n <= 260 ? 38 : 34
  const good = n <= 200 ? r.tags.map((t) => FEEDBACK_TAGS.find((x) => x.key === t)).filter((t) => t?.good).slice(0, 3) : []
  const staff = r.staff.slice(0, 2)
  const more = r.staff.length - staff.length
  const service = r.service || 'Home care'
  return (
    <div className={bn.variable} style={{ position: 'relative', width: 1080, height: 1080, overflow: 'hidden', display: 'flex', flexDirection: 'column', fontFamily: FONT, color: INK, background: '#FFFFFF' }}>
      {/* ── navy: the patient's words ── */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          padding: '60px 72px 96px',
          color: '#FFFFFF',
          background: `radial-gradient(circle at 92% 0%, rgba(20,172,194,.38), transparent 38%), radial-gradient(circle at 0% 100%, rgba(5,97,210,.5), transparent 45%), linear-gradient(155deg, #071A3D 0%, ${NAVY} 60%, #0F3A82 100%)`,
        }}
      >
        {/* a faint house with a heart: care at home */}
        <svg viewBox="0 0 400 360" width={470} height={423} style={{ position: 'absolute', right: -70, top: 120, opacity: 0.09 }} aria-hidden>
          <g fill="none" stroke="#FFFFFF" strokeWidth={14} strokeLinecap="round" strokeLinejoin="round">
            <path d="M30 170 L200 30 L370 170" />
            <path d="M70 140 V330 H330 V140" />
            <path d="M200 280 C150 245 125 220 125 190 C125 168 142 152 162 152 C178 152 192 161 200 175 C208 161 222 152 238 152 C258 152 275 168 275 190 C275 220 250 245 200 280 Z" />
            <path d="M290 60 V110" />
          </g>
        </svg>

        {/* logo and label */}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Unico Hospitals" style={{ height: 64, filter: 'brightness(0) invert(1)' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 22px', borderRadius: 999, background: 'rgba(255,255,255,.1)', border: '1.5px solid rgba(255,255,255,.22)', fontSize: 21, fontWeight: 600, color: 'rgba(255,255,255,.92)' }}>
            <span style={{ width: 10, height: 10, borderRadius: 99, background: TEAL, boxShadow: `0 0 0 5px rgba(20,172,194,.25)` }} />
            Home Care · what our patients say
          </div>
        </div>

        {/* the words */}
        <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingRight: 40 }}>
          <svg viewBox="0 0 64 48" width={88} height={66} aria-hidden style={{ flex: 'none', marginBottom: 22 }}>
            <path d="M0 48V28C0 12 8 3 24 0l3 7c-9 3-13 9-13 17h12v24H0Zm36 0V28c0-16 8-25 24-28l3 7c-9 3-13 9-13 17h12v24H36Z" fill={GOLD} />
          </svg>
          <div style={{ fontSize: size, lineHeight: 1.25, fontWeight: 700, letterSpacing: n <= 44 ? -1.2 : -0.4, overflowWrap: 'anywhere', textWrap: 'balance' as any }}>{text}</div>
        </div>
      </div>

      {/* ── the rating badge on the seam ── */}
      <div
        style={{
          position: 'absolute',
          right: 72,
          bottom: 330 - 96,
          width: 192,
          height: 192,
          borderRadius: 999,
          background: '#FFFFFF',
          boxShadow: `0 0 0 8px ${GOLD}, 0 22px 50px rgba(2,10,30,.35)`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 2,
        }}
      >
        <div style={{ fontSize: 62, fontWeight: 800, lineHeight: 1, color: NAVY, letterSpacing: -1 }}>{r.rating.toFixed(1)}</div>
        <div style={{ display: 'flex', gap: 3, marginTop: 8 }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Star key={i} size={22} strokeWidth={1.5} fill={i <= r.rating ? GOLD : 'none'} color={i <= r.rating ? GOLD : '#D3DCEA'} />
          ))}
        </div>
        <div style={{ fontSize: 19, fontWeight: 700, color: '#5B6B86', marginTop: 6 }}>{RATING_WORD_EN[r.rating]}</div>
      </div>

      {/* ── white: what was good, who was cared for, who came ── */}
      <div style={{ flex: 'none', height: 330, display: 'flex', flexDirection: 'column', padding: '40px 72px 0' }}>
        <div style={{ height: 50, display: 'flex', flexWrap: 'nowrap', overflow: 'hidden', gap: 10, paddingRight: 230 }}>
          {good.map((t) => (
            <span key={t!.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 21, fontWeight: 600, color: '#0A6B34', background: '#E9F6EE', border: '1.5px solid #CBEBD7', borderRadius: 999, padding: '8px 18px 8px 12px', whiteSpace: 'nowrap', flex: 'none' }}>
              <Check size={20} strokeWidth={3} /> {t!.en}
            </span>
          ))}
        </div>

        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 36 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0, flex: '1 1 0' }}>
            <div style={{ width: 76, height: 76, flex: 'none', borderRadius: 999, background: `linear-gradient(140deg, #FBD989, ${GOLD})`, color: '#5A3A00', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 800 }}>{initials(r.patient)}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 32, fontWeight: 700, color: INK, lineHeight: 1.15 }}>{shortName(r.patient)}</div>
              <div style={{ fontSize: 20, color: '#5B6B86', marginTop: 5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{service}</div>
              {monthOf(r.atIso) && <div style={{ fontSize: 18, color: '#8A97AD', marginTop: 2 }}>{monthOf(r.atIso)}</div>}
            </div>
          </div>
          {staff.length > 0 && (
            <div style={{ flex: 'none', maxWidth: 580, borderLeft: '2px solid #E4EAF3', paddingLeft: 32, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#8A97AD', letterSpacing: 0.3 }}>Cared for by</div>
              {staff.map((s, i) => (
                <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div style={{ width: 42, height: 42, flex: 'none', borderRadius: 999, background: i ? '#E4F4F7' : '#D6EEF3', color: '#0E6E80', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800 }}>{initials(s.name)}</div>
                  <div style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <span style={{ fontSize: 21, fontWeight: 700, color: INK }}>{s.name}</span>
                    {s.designation && <span style={{ fontSize: 19, fontWeight: 500, color: '#5B6B86' }}> · {s.designation}</span>}
                  </div>
                </div>
              ))}
              {more > 0 && <div style={{ fontSize: 18, color: '#8A97AD' }}>+ {more} more</div>}
            </div>
          )}
        </div>

        {/* hospital line */}
        <div style={{ flex: 'none', height: 72, margin: '0 -72px', padding: '0 72px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: NAVY, color: 'rgba(255,255,255,.85)', fontSize: 20, fontWeight: 600 }}>
          <span>Unico Hospitals · Family Medicine</span>
          <span style={{ color: '#7FD7E4' }}>Care at your home</span>
        </div>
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
  const [look, setLook] = useState<Look>('bubble')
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
                <div className="ml-3 flex rounded-lg bg-slate-100 p-0.5" role="radiogroup" aria-label="Look">
                  {LOOKS.map((l) => (
                    <button key={l.key} type="button" role="radio" aria-checked={look === l.key} onClick={() => pick(l.key)} className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${look === l.key ? 'bg-white text-[#0B2A5E] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                      {l.label}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setView(false)} className="ml-auto flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Close">
                  <X size={16} />
                </button>
              </div>
              <div className="overflow-auto bg-[#F2F5FA] p-4">
                <div className="overflow-hidden rounded-lg shadow-[0_2px_10px_rgba(12,27,63,.12)]" style={{ width: 540 * VIEW_SCALE, height: 540 * VIEW_SCALE }}>
                  <div style={{ width: 1080, height: 1080, transform: `scale(${VIEW_SCALE / 2})`, transformOrigin: '0 0' }}>
                    <Card r={r} look={look} />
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
              <Card r={r} look={look} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
