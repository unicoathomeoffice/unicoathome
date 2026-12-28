'use client'
// The earlier review pictures (Speech bubble, Bright, Navy), kept as they were; drawn by ShareImage.tsx.
import { Check, Star } from 'lucide-react'
import { FEEDBACK_TAGS, RATING_WORD_EN } from '@/lib/feedback'
import type { ReviewItem } from '@/lib/services/reviews'
import { bn, FONT, GOLD, GREY, INK, initials, monthOf, NAVY, QUOTE, shortName, Stars, wordsOf } from './share-kit'

const TEAL = '#14ACC2'
const goodOf = (r: ReviewItem, max = 3) => r.tags.map((t) => FEEDBACK_TAGS.find((x) => x.key === t)).filter((t) => t?.good).slice(0, max)

function Chip({ label }: { label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 'none', whiteSpace: 'nowrap', fontSize: 20, fontWeight: 600, color: '#0A6B34', background: '#E9F6EE', border: '1.5px solid #CBEBD7', borderRadius: 999, padding: '7px 16px 7px 11px' }}>
      <Check size={19} strokeWidth={3} /> {label}
    </span>
  )
}

export type ClassicLook = 'bubble' | 'bright' | 'navy'
export function ClassicCard({ r, look }: { r: ReviewItem; look: ClassicLook }) {
  if (look === 'navy') return <NavyCard r={r} />
  if (look === 'bright') return <BrightCard r={r} />
  return <BubbleCard r={r} />
}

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
