'use client'
// The review pictures (1080×1080, drawn by ShareImage.tsx) — the list of all designs (these three, share-more.tsx,
// share-classic.tsx) and the three main ones: a hospital post with the staff member who went (their
// profile photo, or initials), the patient's words, the Unico logo and the hospital phone. Three layouts of the same
// parts. Inline styles only, so the drawing matches the screen exactly.
import type { CSSProperties } from 'react'
import { RATING_WORD_EN } from '@/lib/feedback'
import type { ReviewItem } from '@/lib/services/reviews'
import { ClassicCard, type ClassicLook } from './share-classic'
import { MORE_LOOKS, MoreCard, type MoreLook } from './share-more'
import { BLUE, bn, ContactBar, FONT, GOLD, GREY, INK, LOGO_TEAL, Logo, NAVY, Portrait, QUOTE, serviceMonth, shortName, sizeFor, Stars, teamOf, wordsOf } from './share-kit'

type PostLook = 'photo' | 'spotlight' | 'frame'
export type Look = PostLook | MoreLook | ClassicLook
/** every design, in the groups the pop-up lists them in */
export const LOOK_GROUPS: { label: string; looks: { key: Look; label: string; swatch: string }[] }[] = [
  {
    label: 'Hospital post',
    looks: [
      { key: 'photo', label: 'Care photo', swatch: 'linear-gradient(135deg,#EAF4FA 0 50%,#1C5FC8 50% 100%)' },
      { key: 'spotlight', label: 'Staff spotlight', swatch: `linear-gradient(90deg,${NAVY} 0 45%,#FFFFFF 45% 100%)` },
      { key: 'frame', label: 'Blue frame', swatch: `linear-gradient(150deg,${BLUE},${NAVY})` },
    ],
  },
  { label: 'More', looks: MORE_LOOKS },
  {
    label: 'Earlier',
    looks: [
      { key: 'bubble', label: 'Speech bubble', swatch: 'linear-gradient(135deg,#19B9CC,#0561D2)' },
      { key: 'bright', label: 'Bright', swatch: 'linear-gradient(180deg,#E6F4FB,#14ACC2)' },
      { key: 'navy', label: 'Navy', swatch: 'linear-gradient(155deg,#071A3D,#0F3A82)' },
    ],
  },
]
export const LOOKS = LOOK_GROUPS.flatMap((g) => g.looks)
const MORE = new Set<string>(MORE_LOOKS.map((l) => l.key))

type P = { r: ReviewItem; phone?: string }

const ROOT: CSSProperties = { position: 'relative', width: 1080, height: 1080, overflow: 'hidden', fontFamily: FONT, color: INK, background: '#FFFFFF' }
const ELLIPSIS: CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

function QuoteMark({ w, color = GOLD, style }: { w: number; color?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 64 48" width={w} height={(w * 3) / 4} aria-hidden style={{ flex: 'none', display: 'block', ...style }}>
      <path d={QUOTE} fill={color} />
    </svg>
  )
}

export function Card({ r, phone, look }: P & { look: Look }) {
  if (look === 'bubble' || look === 'bright' || look === 'navy') return <ClassicCard r={r} look={look} />
  if (MORE.has(look)) return <MoreCard r={r} phone={phone} look={look as MoreLook} />
  if (look === 'spotlight') return <SpotlightCard r={r} phone={phone} />
  if (look === 'frame') return <FrameCard r={r} phone={phone} />
  return <PhotoCard r={r} phone={phone} />
}

/** Care photo: the home-care photo of the booking page across the top with the heading and stars on its bright side;
 *  the staff portrait sits on the seam, the words below, the phone bar in navy. */
function PhotoCard({ r, phone }: P) {
  const { text, n } = wordsOf(r, 330)
  const size = sizeFor(n, [[30, 62], [60, 52], [100, 45], [150, 39], [220, 34], [280, 31]], 29)
  const t = teamOf(r)
  return (
    <div className={bn.variable} style={ROOT}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 500, overflow: 'hidden', background: '#EAF3F9' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/home-care-desktop.webp" alt="" style={{ position: 'absolute', left: 0, top: -40, width: 1080, height: 720, display: 'block' }} />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(255,255,255,.97) 0%, rgba(255,255,255,.88) 36%, rgba(255,255,255,0) 60%)' }} />
      </div>

      <div style={{ position: 'absolute', left: 72, top: 56 }}>
        <Logo height={66} />
      </div>
      <div style={{ position: 'absolute', left: 72, top: 158, width: 500 }}>
        <div style={{ fontSize: 50, fontWeight: 800, color: NAVY, letterSpacing: -1, lineHeight: 1.06, textWrap: 'balance' as any }}>What our patient says</div>
        <div style={{ width: 72, height: 7, borderRadius: 99, background: LOGO_TEAL, marginTop: 18 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 24 }}>
          <Stars rating={r.rating} size={36} gap={5} />
          <span style={{ fontSize: 22, fontWeight: 700, color: GREY }}>{RATING_WORD_EN[r.rating]}</span>
        </div>
      </div>

      {/* white panel over the photo */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 444, bottom: 104, background: '#FFFFFF', borderRadius: '44px 44px 0 0', padding: '0 72px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 26, marginTop: -66 }}>
          <Portrait s={t.lead} size={150} ring="0 0 0 8px #FFFFFF, 0 14px 34px rgba(11,42,94,.22)" />
          <div style={{ minWidth: 0, flex: 1, paddingBottom: 6 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: BLUE }}>Cared for by</div>
            <div style={{ fontSize: 31, fontWeight: 800, color: INK, lineHeight: 1.2, ...ELLIPSIS }}>{t.name}</div>
            <div style={{ fontSize: 20, color: GREY, marginTop: 2, ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <QuoteMark w={54} style={{ marginBottom: 14 }} />
          <div style={{ fontSize: size, lineHeight: 1.36, fontWeight: 600, color: INK, letterSpacing: n <= 60 ? -0.6 : -0.1, overflowWrap: 'anywhere' }}>{text}</div>
        </div>

        <div style={{ fontSize: 22, color: GREY, marginBottom: 34, ...ELLIPSIS }}>
          <span style={{ fontWeight: 800, color: NAVY }}>— {shortName(r.patient)}</span>
          {serviceMonth(r) && <> · {serviceMonth(r)}</>}
        </div>
      </div>

      <ContactBar phone={phone} tone="navy" height={104} />
    </div>
  )
}

/** Staff spotlight: a navy side panel with the staff member's portrait large, the name and the rating; the patient's
 *  words on white beside it; the phone bar in Unico blue. */
function SpotlightCard({ r, phone }: P) {
  const { text, n } = wordsOf(r, 330)
  const size = sizeFor(n, [[30, 64], [45, 56], [60, 50], [100, 42], [150, 36], [220, 32], [280, 29.5]], 28)
  const t = teamOf(r)
  return (
    <div className={bn.variable} style={ROOT}>
      {/* side panel */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 404,
          bottom: 104,
          padding: '54px 44px 50px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          color: '#FFFFFF',
          background: `radial-gradient(circle at 50% 38%, rgba(58,181,167,.30), transparent 42%), linear-gradient(165deg, ${NAVY} 0%, #0F3F86 100%)`,
        }}
      >
        <div style={{ alignSelf: 'flex-start' }}>
          <Logo height={54} white />
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
          <div style={{ fontSize: 19, fontWeight: 700, color: '#8FD8E6', marginBottom: 26 }}>Cared for by</div>
          <Portrait s={t.lead} size={232} ring="0 0 0 8px #FFFFFF, 0 0 0 16px rgba(58,181,167,.45), 0 24px 50px rgba(0,8,30,.45)" />
          <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2, marginTop: 38, maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.name}</div>
          {t.role && <div style={{ fontSize: 20, color: 'rgba(255,255,255,.78)', marginTop: 6, maxWidth: '100%', ...ELLIPSIS }}>{t.role}</div>}
          {t.others && <div style={{ fontSize: 18, color: 'rgba(255,255,255,.6)', marginTop: 8, maxWidth: '100%', ...ELLIPSIS }}>{t.others}</div>}
        </div>
        <div style={{ width: '100%', borderTop: '1.5px solid rgba(255,255,255,.18)', paddingTop: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <div style={{ fontSize: 50, fontWeight: 800, lineHeight: 1, letterSpacing: -1 }}>{r.rating.toFixed(1)}</div>
          <div style={{ textAlign: 'left' }}>
            <Stars rating={r.rating} size={24} gap={3} empty="rgba(255,255,255,.3)" />
            <div style={{ fontSize: 18, fontWeight: 600, color: 'rgba(255,255,255,.78)', marginTop: 4 }}>{RATING_WORD_EN[r.rating]}</div>
          </div>
        </div>
      </div>

      {/* the words */}
      <div style={{ position: 'absolute', left: 404, right: 0, top: 0, bottom: 104, padding: '62px 70px 50px 64px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 40, fontWeight: 800, color: NAVY, letterSpacing: -0.8, lineHeight: 1.1 }}>What our patient says</div>
        <div style={{ width: 64, height: 6, borderRadius: 99, background: LOGO_TEAL, marginTop: 16 }} />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <QuoteMark w={64} style={{ marginBottom: 18 }} />
          <div style={{ fontSize: size, lineHeight: 1.38, fontWeight: 600, color: INK, letterSpacing: n <= 60 ? -0.6 : -0.1, overflowWrap: 'anywhere' }}>{text}</div>
        </div>
        <div style={{ borderLeft: `5px solid ${GOLD}`, paddingLeft: 20 }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: NAVY, lineHeight: 1.2, ...ELLIPSIS }}>{shortName(r.patient)}</div>
          {serviceMonth(r) && <div style={{ fontSize: 19, color: GREY, marginTop: 4, ...ELLIPSIS }}>{serviceMonth(r)}</div>}
        </div>
      </div>

      <ContactBar phone={phone} tone="blue" height={104} />
    </div>
  )
}

/** Blue frame: Unico blue with a white card; the staff portrait sits on the card's top edge, the words in the middle,
 *  the stars and the patient below; the phone in white at the bottom. */
function FrameCard({ r, phone }: P) {
  const { text, n } = wordsOf(r, 330)
  const size = sizeFor(n, [[30, 56], [60, 47], [100, 41], [150, 36], [220, 32], [280, 29.5]], 28)
  const t = teamOf(r)
  return (
    <div className={bn.variable} style={{ ...ROOT, background: `linear-gradient(150deg, ${BLUE} 0%, #0B5FB0 48%, ${NAVY} 100%)` }}>
      <div style={{ position: 'absolute', right: -180, top: -220, width: 620, height: 620, borderRadius: 999, background: 'rgba(255,255,255,.06)' }} />
      <div style={{ position: 'absolute', left: -140, bottom: 60, width: 360, height: 360, borderRadius: 999, border: '2px solid rgba(255,255,255,.09)' }} />

      <div style={{ position: 'absolute', left: 64, top: 52 }}>
        <Logo height={60} white />
      </div>
      <div style={{ position: 'absolute', right: 64, top: 54, textAlign: 'right', color: '#FFFFFF' }}>
        <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.15 }}>Patient review</div>
        <div style={{ fontSize: 18, fontWeight: 600, opacity: 0.8, marginTop: 4 }}>Unico Home Care</div>
      </div>

      <div style={{ position: 'absolute', left: 64, right: 64, top: 238, bottom: 156, background: '#FFFFFF', borderRadius: 36, boxShadow: '0 30px 70px rgba(0,10,40,.32)', padding: '104px 64px 44px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <div style={{ position: 'absolute', left: '50%', top: -86, transform: 'translateX(-50%)' }}>
          <Portrait s={t.lead} size={172} ring="0 0 0 8px #FFFFFF, 0 16px 34px rgba(0,20,60,.28)" />
        </div>
        <div style={{ fontSize: 17, fontWeight: 700, color: BLUE }}>Cared for by</div>
        <div style={{ fontSize: 29, fontWeight: 800, color: INK, lineHeight: 1.2, marginTop: 2, maxWidth: '100%', ...ELLIPSIS }}>{t.name}</div>
        <div style={{ fontSize: 19, color: GREY, marginTop: 3, maxWidth: '100%', ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
          <QuoteMark w={46} style={{ marginBottom: 14 }} />
          <div style={{ fontSize: size, lineHeight: 1.38, fontWeight: 600, color: INK, letterSpacing: n <= 60 ? -0.6 : -0.1, overflowWrap: 'anywhere', textWrap: 'balance' as any }}>{text}</div>
        </div>

        <Stars rating={r.rating} size={34} gap={6} />
        <div style={{ fontSize: 21, color: GREY, marginTop: 12, maxWidth: '100%', ...ELLIPSIS }}>
          <span style={{ fontWeight: 800, color: NAVY }}>— {shortName(r.patient)}</span>
          {serviceMonth(r) && <> · {serviceMonth(r)}</>}
        </div>
      </div>

      <ContactBar phone={phone} tone="clear" height={156} pad={64} />
    </div>
  )
}
