'use client'
// Shared parts of the review pictures (components/reviews/ShareImage.tsx, share-looks.tsx): fonts, colours, the
// patient's short name, sizes for the words, stars, the staff portrait and the phone bar. Inline styles only, so
// html-to-image draws them exactly.
import { useState } from 'react'
import { Noto_Sans_Bengali } from 'next/font/google'
import { Phone, Star, Stethoscope } from 'lucide-react'
import { displayName } from '@/lib/feedback'
import type { ReviewItem } from '@/lib/services/reviews'

export const bn = Noto_Sans_Bengali({ subsets: ['bengali'], weight: ['500', '700'], display: 'swap', variable: '--font-bn-share' })

export const NAVY = '#0B2A5E'
export const BLUE = '#0090CA'
export const LOGO_TEAL = '#3AB5A7'
export const INK = '#0C1B3F'
export const GOLD = '#F5B83D'
export const GREY = '#5B6B86'
export const FONT = 'var(--font-dm-sans), var(--font-bn-share), system-ui, sans-serif'
export const QUOTE = 'M0 48V28C0 12 8 3 24 0l3 7c-9 3-13 9-13 17h12v24H0Zm36 0V28c0-16 8-25 24-28l3 7c-9 3-13 9-13 17h12v24H36Z'

/** "MST. RAHIMA BEGUM" → "Rahima B." */
export function shortName(full: string) {
  const w = displayName(full).split(' ').filter(Boolean)
  return w.length ? `${w[0]}${w[1] ? ` ${w[1][0].toUpperCase()}.` : ''}` : 'A patient'
}
export const monthOf = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', month: 'long', year: 'numeric' }) : '')

export const initials = (name: string) =>
  displayName(name)
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '•'

export function wordsOf(r: ReviewItem, max = 300) {
  const raw = (r.comment ?? '').replace(/\s+/g, ' ').trim()
  // too long: cut at the last space (never mid-word) and drop a trailing comma or dash
  const cut = raw.slice(0, max - 1)
  const at = cut.lastIndexOf(' ')
  const text = raw.length > max ? `${(at > max * 0.7 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, '')}…` : raw
  return { text, n: text.length }
}
/** font size for the words: steps = [[up to n letters, size], …], the last size for anything longer */
export function sizeFor(n: number, steps: [number, number][], rest: number) {
  for (const [max, size] of steps) if (n <= max) return size
  return rest
}

export const serviceMonth = (r: ReviewItem) => [r.service, monthOf(r.atIso)].filter(Boolean).join(' · ')

export function Stars({ rating, size, gap = 6, empty = '#D3DCEA', fill = GOLD }: { rating: number; size: number; gap?: number; empty?: string; fill?: string }) {
  return (
    <div style={{ display: 'flex', gap }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} strokeWidth={1.5} fill={i <= rating ? fill : 'none'} color={i <= rating ? fill : empty} />
      ))}
    </div>
  )
}

/** the white Unico logo (the colour logo made white) */
export function Logo({ height, white }: { height: number; white?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo.svg" alt="Unico Hospitals" style={{ height, display: 'block', filter: white ? 'brightness(0) invert(1)' : undefined }} />
}

type Staff = ReviewItem['staff'][number]

/** the staff member who went: their profile photo, or their initials on Unico blue; no staff → a stethoscope */
export function Portrait({ s, size, ring }: { s?: Staff; size: number; ring?: string }) {
  const [bad, setBad] = useState(false)
  const url = !bad && s?.photoUrl
  return (
    <div
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: 999,
        overflow: 'hidden',
        background: `linear-gradient(140deg, ${LOGO_TEAL} 0%, ${BLUE} 55%, #0B5FB0 100%)`,
        boxShadow: ring,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#FFFFFF',
        fontSize: Math.round(size * 0.36),
        fontWeight: 800,
        letterSpacing: 1,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" onError={() => setBad(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : s ? initials(s.name) : <Stethoscope size={Math.round(size * 0.46)} strokeWidth={1.8} />}
    </div>
  )
}

/** the first staff member, and "with X + 1 more" for the others */
export function teamOf(r: ReviewItem) {
  const [lead, ...rest] = r.staff
  const others = rest.length ? `with ${rest[0].name}${rest.length > 1 ? ` + ${rest.length - 1} more` : ''}` : ''
  return { lead, name: lead?.name ?? 'Unico Home Care team', role: lead?.designation ?? (lead ? '' : 'Nurses, doctors and therapists'), others }
}

/** the bottom bar of every picture: the hospital phone and the name */
export function ContactBar({ phone, tone, height, pad = 72 }: { phone?: string; tone: 'navy' | 'blue' | 'clear'; height: number; pad?: number }) {
  const bg = tone === 'navy' ? NAVY : tone === 'blue' ? `linear-gradient(90deg, ${BLUE} 0%, #0B6CC0 100%)` : 'transparent'
  const icon = tone === 'blue' ? BLUE : NAVY
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height, padding: `0 ${pad}px`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, background: bg, color: '#FFFFFF' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0 }}>
        <div style={{ width: 58, height: 58, flex: 'none', borderRadius: 999, background: '#FFFFFF', color: icon, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Phone size={27} strokeWidth={2.3} fill="currentColor" />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 600, opacity: 0.8, lineHeight: 1.2 }}>{phone ? 'Call for care at home' : 'Care at your home'}</div>
          {phone && <div style={{ fontSize: 33, fontWeight: 800, letterSpacing: 0.3, lineHeight: 1.15, whiteSpace: 'nowrap' }}>{phone}</div>}
        </div>
      </div>
      <div style={{ textAlign: 'right', flex: 'none' }}>
        <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.2 }}>Unico Hospitals</div>
        <div style={{ fontSize: 18, fontWeight: 600, opacity: 0.8, lineHeight: 1.3 }}>Family Medicine · Home Care</div>
      </div>
    </div>
  )
}

/** everyone who went, side by side (up to 3, then "+n"); one person is shown at full size, more get a little smaller */
export function Faces({ staff, size, ring }: { staff: Staff[]; size: number; ring?: string }) {
  if (staff.length <= 1) return <Portrait s={staff[0]} size={size} ring={ring} />
  const shown = staff.slice(0, 3)
  const each = Math.round(size * (shown.length === 2 ? 0.8 : 0.66))
  const more = staff.length - shown.length
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      {shown.map((s, i) => (
        <div key={s.name + i} style={{ marginLeft: i ? -Math.round(each * 0.14) : 0, position: 'relative', zIndex: shown.length - i }}>
          <Portrait s={s} size={each} ring={ring} />
        </div>
      ))}
      {more > 0 && (
        <div style={{ marginLeft: -Math.round(each * 0.14), width: Math.round(each * 0.5), height: Math.round(each * 0.5), borderRadius: 999, background: '#FFFFFF', color: NAVY, fontSize: Math.round(each * 0.2), fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: ring }}>+{more}</div>
      )}
    </div>
  )
}

/** the names under the faces: one person = name and role below; more = one line each "Name · Role" */
export function Names({ staff, size, color, roleColor, align = 'left', max = 3 }: { staff: Staff[]; size: number; color: string; roleColor: string; align?: 'left' | 'center'; max?: number }) {
  const line = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', textAlign: align } as const
  if (staff.length <= 1) {
    const t = teamOf({ staff } as ReviewItem)
    return (
      <div style={{ maxWidth: '100%', textAlign: align }}>
        <div style={{ ...line, fontSize: size, fontWeight: 800, color, lineHeight: 1.2 }}>{t.name}</div>
        {t.role && <div style={{ ...line, fontSize: Math.round(size * 0.64), color: roleColor, marginTop: 3 }}>{t.role}</div>}
      </div>
    )
  }
  const shown = staff.slice(0, max)
  const more = staff.length - shown.length
  const n = Math.round(size * (shown.length === 2 ? 0.84 : 0.74))
  return (
    <div style={{ maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 4, alignItems: align === 'center' ? 'center' : 'flex-start' }}>
      {shown.map((s, i) => (
        <div key={s.name + i} style={{ ...line, lineHeight: 1.2 }}>
          <span style={{ fontSize: n, fontWeight: 800, color }}>{s.name}</span>
          {s.designation && <span style={{ fontSize: Math.round(n * 0.72), color: roleColor }}> · {s.designation}</span>}
        </div>
      ))}
      {more > 0 && <div style={{ fontSize: Math.round(n * 0.68), color: roleColor }}>+ {more} more</div>}
    </div>
  )
}
