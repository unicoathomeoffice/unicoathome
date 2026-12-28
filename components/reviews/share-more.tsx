'use client'
// Seven more review pictures (1080×1080, drawn by ShareImage.tsx), in the same hospital-post style as share-looks.tsx:
// the staff member who went (photo or initials), the patient's words, the logo and the hospital phone. Inline styles only.
import type { CSSProperties } from 'react'
import { CalendarDays, HeartPulse, Star, Stethoscope } from 'lucide-react'
import { RATING_WORD_EN } from '@/lib/feedback'
import type { ReviewItem } from '@/lib/services/reviews'
import { BLUE, bn, ContactBar, FONT, GOLD, GREY, INK, LOGO_TEAL, Logo, monthOf, NAVY, Portrait, QUOTE, serviceMonth, shortName, sizeFor, Stars, teamOf, wordsOf } from './share-kit'

export type MoreLook = 'thanks' | 'split' | 'score' | 'stack' | 'pad' | 'gold' | 'story'
export const MORE_LOOKS: { key: MoreLook; label: string; swatch: string }[] = [
  { key: 'thanks', label: 'Thank-you note', swatch: `linear-gradient(180deg,#D5F0F3,#FFFFFF)` },
  { key: 'split', label: 'Photo split', swatch: `linear-gradient(90deg,${NAVY} 0 50%,#9CC3E6 50% 100%)` },
  { key: 'score', label: 'Big rating', swatch: `radial-gradient(circle,${GOLD} 0 40%,#FFFFFF 42%)` },
  { key: 'stack', label: 'Layered card', swatch: `linear-gradient(135deg,${LOGO_TEAL},#EEF3FA 60%)` },
  { key: 'pad', label: 'Hospital pad', swatch: `repeating-linear-gradient(180deg,#FFFFFF 0 4px,#CFE0F0 4px 5px)` },
  { key: 'gold', label: 'Navy & gold', swatch: `linear-gradient(150deg,#081C40 55%,${GOLD} 55%)` },
  { key: 'story', label: 'Visit summary', swatch: `linear-gradient(180deg,#F2F7FC 0 50%,${BLUE} 50%)` },
]

type P = { r: ReviewItem; phone?: string }
const ROOT: CSSProperties = { position: 'relative', width: 1080, height: 1080, overflow: 'hidden', fontFamily: FONT, color: INK, background: '#FFFFFF' }
const ELLIPSIS: CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const SERIF = 'Georgia, "Times New Roman", var(--font-bn-share), serif'

function QuoteMark({ w, color = GOLD, style }: { w: number; color?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 64 48" width={w} height={(w * 3) / 4} aria-hidden style={{ flex: 'none', display: 'block', ...style }}>
      <path d={QUOTE} fill={color} />
    </svg>
  )
}

/** the words, with the size stepping down as they get longer */
function Words({ r, max, steps, rest, color = INK, weight = 600, lh = 1.38, center, family, italic }: { r: ReviewItem; max: number; steps: [number, number][]; rest: number; color?: string; weight?: number; lh?: number; center?: boolean; family?: string; italic?: boolean }) {
  const { text, n } = wordsOf(r, max)
  return (
    <div style={{ fontSize: sizeFor(n, steps, rest), lineHeight: lh, fontWeight: weight, color, letterSpacing: n <= 60 ? -0.6 : -0.1, overflowWrap: 'anywhere', textAlign: center ? 'center' : 'left', textWrap: center ? ('balance' as any) : undefined, fontFamily: family, fontStyle: italic ? 'italic' : undefined }}>
      {text}
    </div>
  )
}

function PatientLine({ r, size = 22, color = GREY, name = NAVY, center }: { r: ReviewItem; size?: number; color?: string; name?: string; center?: boolean }) {
  return (
    <div style={{ fontSize: size, color, maxWidth: '100%', textAlign: center ? 'center' : 'left', ...ELLIPSIS }}>
      <span style={{ fontWeight: 800, color: name }}>— {shortName(r.patient)}</span>
      {serviceMonth(r) && <> · {serviceMonth(r)}</>}
    </div>
  )
}

export function MoreCard({ r, phone, look }: P & { look: MoreLook }) {
  const C = { thanks: ThanksCard, split: SplitCard, score: ScoreCard, stack: StackCard, pad: PadCard, gold: GoldCard, story: StoryCard }[look] ?? ThanksCard
  return <C r={r} phone={phone} />
}

/** Thank-you note: soft teal, the staff portrait large in the middle with "A big thank you to …", the words in a
 *  white card below. */
function ThanksCard({ r, phone }: P) {
  const t = teamOf(r)
  const nameSize = t.name.length <= 18 ? 54 : t.name.length <= 26 ? 46 : 38
  return (
    <div className={bn.variable} style={{ ...ROOT, background: 'linear-gradient(180deg, #DDF2F5 0%, #F1FAFB 46%, #FFFFFF 75%)' }}>
      <div style={{ position: 'absolute', right: -120, top: -140, width: 420, height: 420, borderRadius: 999, background: 'rgba(58,181,167,.14)' }} />
      <div style={{ position: 'absolute', left: -60, top: 260, width: 160, height: 160, borderRadius: 999, border: '18px solid rgba(0,144,202,.08)' }} />
      <div style={{ position: 'absolute', right: 64, top: 300, width: 150, height: 96, backgroundImage: 'radial-gradient(rgba(0,144,202,.25) 2.4px, transparent 2.6px)', backgroundSize: '20px 20px' }} />

      <div style={{ position: 'absolute', left: 72, top: 54 }}>
        <Logo height={60} />
      </div>
      <div style={{ position: 'absolute', right: 72, top: 64, display: 'flex', alignItems: 'center', gap: 12 }}>
        <Stars rating={r.rating} size={28} gap={4} />
        <span style={{ fontSize: 21, fontWeight: 700, color: GREY }}>{RATING_WORD_EN[r.rating]}</span>
      </div>

      <div style={{ position: 'absolute', left: 72, right: 72, top: 150, bottom: 140, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Portrait s={t.lead} size={196} ring={`0 0 0 8px #FFFFFF, 0 0 0 14px rgba(58,181,167,.35), 0 18px 40px rgba(11,42,94,.18)`} />
        <div style={{ fontSize: 24, fontWeight: 700, color: LOGO_TEAL, marginTop: 30 }}>A big thank you to</div>
        <div style={{ fontSize: nameSize, fontWeight: 800, color: NAVY, letterSpacing: -1, lineHeight: 1.12, marginTop: 4, maxWidth: '100%', ...ELLIPSIS }}>{t.name}</div>
        <div style={{ fontSize: 20, color: GREY, marginTop: 6, maxWidth: '100%', ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>

        <div style={{ position: 'relative', flex: 1, minHeight: 0, width: '100%', marginTop: 34, background: '#FFFFFF', borderRadius: 30, boxShadow: '0 18px 50px rgba(11,42,94,.12)', border: '1.5px solid #E3EEF5', padding: '42px 52px 30px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ position: 'absolute', left: '50%', top: -26, transform: 'translateX(-50%)', width: 52, height: 52, borderRadius: 999, background: LOGO_TEAL, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 6px #FFFFFF' }}>
            <QuoteMark w={24} color="#FFFFFF" />
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center' }}>
            <Words r={r} max={300} steps={[[30, 52], [60, 44], [100, 38], [150, 34], [220, 30], [270, 28]]} rest={27} center />
          </div>
          <div style={{ marginTop: 18 }}>
            <PatientLine r={r} size={21} center />
          </div>
        </div>
      </div>

      <ContactBar phone={phone} tone="blue" height={104} />
    </div>
  )
}

/** Photo split: the words on navy at the left, the home-care photo at the right with the staff card on its bright top. */
function SplitCard({ r, phone }: P) {
  const t = teamOf(r)
  return (
    <div className={bn.variable} style={ROOT}>
      <div style={{ position: 'absolute', left: 540, right: 0, top: 0, bottom: 104, overflow: 'hidden', background: '#EAF2F8' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/home-care-mobile.webp" alt="" style={{ position: 'absolute', left: -170, top: -60, width: 760, height: 1140, maxWidth: 'none', display: 'block' }} />
      </div>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 560, bottom: 104, borderRadius: '0 44px 44px 0', background: `radial-gradient(circle at 0% 100%, rgba(0,144,202,.45), transparent 50%), linear-gradient(165deg, ${NAVY} 0%, #0F3F86 100%)`, color: '#FFFFFF', padding: '54px 56px 48px 64px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ alignSelf: 'flex-start' }}>
          <Logo height={56} white />
        </div>
        <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: -0.8, lineHeight: 1.1, marginTop: 46 }}>What our patient says</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18 }}>
          <Stars rating={r.rating} size={30} gap={4} empty="rgba(255,255,255,.3)" />
          <span style={{ fontSize: 20, fontWeight: 600, color: 'rgba(255,255,255,.8)' }}>{RATING_WORD_EN[r.rating]}</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <QuoteMark w={56} style={{ marginBottom: 16 }} />
          <Words r={r} max={300} steps={[[30, 52], [60, 44], [100, 37], [150, 32], [220, 28.5], [270, 26.5]]} rest={25.5} color="#FFFFFF" />
        </div>
        <PatientLine r={r} size={20} color="rgba(255,255,255,.72)" name="#FFFFFF" />
      </div>

      {/* the staff card on the photo */}
      <div style={{ position: 'absolute', right: 44, top: 56, width: 440, background: '#FFFFFF', borderRadius: 26, boxShadow: '0 16px 40px rgba(11,42,94,.2)', padding: '18px 22px', display: 'flex', alignItems: 'center', gap: 18 }}>
        <Portrait s={t.lead} size={96} ring={`0 0 0 4px #FFFFFF, 0 0 0 7px ${LOGO_TEAL}`} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: BLUE }}>Cared for by</div>
          <div style={{ fontSize: 25, fontWeight: 800, color: INK, lineHeight: 1.2, ...ELLIPSIS }}>{t.name}</div>
          <div style={{ fontSize: 17, color: GREY, ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>
        </div>
      </div>

      <ContactBar phone={phone} tone="navy" height={104} />
    </div>
  )
}

/** Big rating: a large score with gold stars beside the staff portrait, the words below a gold rule. */
function ScoreCard({ r, phone }: P) {
  const t = teamOf(r)
  return (
    <div className={bn.variable} style={{ ...ROOT, background: 'linear-gradient(180deg, #FFF9EC 0%, #FFFFFF 48%)' }}>
      <div style={{ position: 'absolute', left: -160, top: -200, width: 560, height: 560, borderRadius: 999, background: 'rgba(245,184,61,.12)' }} />
      <div style={{ position: 'absolute', left: 72, top: 54 }}>
        <Logo height={60} />
      </div>
      <div style={{ position: 'absolute', right: 72, top: 62, fontSize: 22, fontWeight: 700, color: GREY }}>Patient review · Home Care</div>

      <div style={{ position: 'absolute', left: 72, right: 72, top: 160, height: 330, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 24, fontWeight: 700, color: GREY }}>Rated by our patient</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
            <div style={{ fontSize: 200, fontWeight: 800, color: NAVY, lineHeight: 0.92, letterSpacing: -8 }}>{r.rating.toFixed(1)}</div>
            <div style={{ fontSize: 40, fontWeight: 700, color: '#9AA8BE', marginBottom: 18 }}>/ 5</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 14 }}>
            <Stars rating={r.rating} size={42} gap={6} />
            <span style={{ fontSize: 26, fontWeight: 800, color: '#B07A10' }}>{RATING_WORD_EN[r.rating]}</span>
          </div>
        </div>
        <div style={{ width: 340, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          <Portrait s={t.lead} size={190} ring={`0 0 0 7px #FFFFFF, 0 0 0 13px ${GOLD}, 0 18px 40px rgba(11,42,94,.18)`} />
          <div style={{ fontSize: 17, fontWeight: 700, color: BLUE, marginTop: 26 }}>Cared for by</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: INK, lineHeight: 1.2, maxWidth: '100%', ...ELLIPSIS }}>{t.name}</div>
          <div style={{ fontSize: 18, color: GREY, maxWidth: '100%', ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>
        </div>
      </div>

      <div style={{ position: 'absolute', left: 72, right: 72, top: 520, bottom: 140, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ height: 3, flex: 1, background: `linear-gradient(90deg, ${GOLD}, rgba(245,184,61,.15))`, borderRadius: 9 }} />
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <QuoteMark w={58} style={{ marginBottom: 16 }} />
          <Words r={r} max={300} steps={[[30, 54], [60, 46], [100, 40], [150, 35], [220, 31], [270, 29]]} rest={28} />
        </div>
        <PatientLine r={r} />
      </div>

      <ContactBar phone={phone} tone="navy" height={104} />
    </div>
  )
}

/** Layered card: a white card on two tilted cards (teal and navy) over a light dotted background. */
function StackCard({ r, phone }: P) {
  const t = teamOf(r)
  const box: CSSProperties = { position: 'absolute', left: 92, right: 92, top: 168, bottom: 192, borderRadius: 34 }
  return (
    <div className={bn.variable} style={{ ...ROOT, background: '#EEF3FA', backgroundImage: 'radial-gradient(rgba(11,42,94,.09) 2px, transparent 2.2px)', backgroundSize: '26px 26px' }}>
      <div style={{ position: 'absolute', left: '50%', top: 58, transform: 'translateX(-50%)' }}>
        <Logo height={62} />
      </div>
      <div style={{ ...box, background: `linear-gradient(135deg, ${LOGO_TEAL}, ${BLUE})`, transform: 'rotate(-4deg)' }} />
      <div style={{ ...box, background: NAVY, transform: 'rotate(2.5deg)' }} />
      <div style={{ ...box, background: '#FFFFFF', boxShadow: '0 24px 60px rgba(11,42,94,.22)', padding: '40px 52px 36px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, paddingBottom: 26, borderBottom: '2px solid #EDF2F8' }}>
          <Portrait s={t.lead} size={104} ring={`0 0 0 4px #FFFFFF, 0 0 0 7px ${LOGO_TEAL}`} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 17, fontWeight: 700, color: BLUE }}>Cared for by</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: INK, lineHeight: 1.2, ...ELLIPSIS }}>{t.name}</div>
            <div style={{ fontSize: 18, color: GREY, ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>
          </div>
          <div style={{ flex: 'none', textAlign: 'right' }}>
            <Stars rating={r.rating} size={28} gap={3} />
            <div style={{ fontSize: 18, fontWeight: 700, color: GREY, marginTop: 6 }}>{RATING_WORD_EN[r.rating]}</div>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <QuoteMark w={60} color={LOGO_TEAL} style={{ marginBottom: 16 }} />
          <Words r={r} max={300} steps={[[30, 54], [60, 46], [100, 40], [150, 35], [220, 31], [270, 29]]} rest={28} />
        </div>
        <PatientLine r={r} />
      </div>

      <ContactBar phone={phone} tone="navy" height={104} />
    </div>
  )
}

/** Hospital pad: a sheet of the hospital's letterhead with ruled lines; the words in italic, the patient and the
 *  staff signature at the foot. */
function PadCard({ r, phone }: P) {
  const t = teamOf(r)
  const PAD: [number, number][] = [[30, 60], [60, 52], [100, 45], [150, 40], [220, 36], [280, 33]]
  const { n } = wordsOf(r, 330)
  const size = sizeFor(n, PAD, 31)
  const line = Math.round(size * 1.55)
  return (
    <div className={bn.variable} style={{ ...ROOT, background: 'linear-gradient(160deg, #E7EEF7, #D9E5F2)' }}>
      <div style={{ position: 'absolute', left: 62, right: 62, top: 46, bottom: 136, background: '#FFFFFF', borderRadius: 18, boxShadow: '0 22px 50px rgba(11,42,94,.16)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {/* letterhead */}
        <div style={{ padding: '34px 52px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Logo height={62} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: NAVY }}>Family Medicine · Home Care</div>
            <div style={{ fontSize: 17, color: GREY, marginTop: 2 }}>Patient feedback{monthOf(r.atIso) ? ` · ${monthOf(r.atIso)}` : ''}</div>
          </div>
        </div>
        <div style={{ height: 6, background: `linear-gradient(90deg, ${BLUE}, ${LOGO_TEAL})` }} />

        <div style={{ flex: 1, minHeight: 0, padding: '30px 52px 0', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Stars rating={r.rating} size={30} gap={4} />
            <span style={{ fontSize: 21, fontWeight: 700, color: GREY }}>{RATING_WORD_EN[r.rating]}</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center' }}>
            <div style={{ width: '100%', backgroundImage: `repeating-linear-gradient(180deg, transparent 0, transparent ${line - 2}px, #DCE7F3 ${line - 2}px, #DCE7F3 ${line}px)`, paddingBottom: 2 }}>
              <Words r={r} max={330} steps={PAD} rest={31} lh={line / size} color="#123066" family={SERIF} italic weight={500} />
            </div>
          </div>
        </div>

        {/* foot: the patient and the signature */}
        <div style={{ padding: '22px 52px 30px', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 30 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: NAVY, ...ELLIPSIS }}>{shortName(r.patient)}</div>
            <div style={{ fontSize: 19, color: GREY, marginTop: 2, ...ELLIPSIS }}>{r.service || 'Home care'}</div>
          </div>
          <div style={{ flex: 'none', maxWidth: 470, display: 'flex', alignItems: 'center', gap: 16, borderTop: '2px solid #C9D7E8', paddingTop: 14 }}>
            <Portrait s={t.lead} size={78} ring={`0 0 0 3px #FFFFFF, 0 0 0 5px ${BLUE}`} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: BLUE }}>Cared for by</div>
              <div style={{ fontSize: 23, fontWeight: 800, color: INK, ...ELLIPSIS }}>{t.name}</div>
              <div style={{ fontSize: 16, color: GREY, ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
        </div>
      </div>

      <ContactBar phone={phone} tone="navy" height={104} />
    </div>
  )
}

/** Navy & gold: deep navy with a thin gold frame, the portrait in a gold ring, white words, gold stars. */
function GoldCard({ r, phone }: P) {
  const t = teamOf(r)
  return (
    <div className={bn.variable} style={{ ...ROOT, color: '#FFFFFF', background: 'radial-gradient(circle at 50% 28%, #16407F 0%, #0B2558 42%, #061638 100%)' }}>
      <div style={{ position: 'absolute', left: 36, right: 36, top: 36, bottom: 142, border: '2px solid rgba(245,184,61,.55)', borderRadius: 26 }} />
      <div style={{ position: 'absolute', left: 48, right: 48, top: 48, bottom: 154, border: '1px solid rgba(245,184,61,.22)', borderRadius: 18 }} />

      <div style={{ position: 'absolute', left: 90, right: 90, top: 78, bottom: 182, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <Logo height={56} white />
        <div style={{ marginTop: 34 }}>
          <Portrait s={t.lead} size={170} ring={`0 0 0 6px ${GOLD}, 0 0 0 16px rgba(245,184,61,.18), 0 20px 46px rgba(0,0,0,.4)`} />
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, color: GOLD, marginTop: 30 }}>Cared for by</div>
        <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2, maxWidth: '100%', ...ELLIPSIS }}>{t.name}</div>
        <div style={{ fontSize: 19, color: 'rgba(255,255,255,.7)', maxWidth: '100%', ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>
        <div style={{ marginTop: 22 }}>
          <Stars rating={r.rating} size={34} gap={6} empty="rgba(255,255,255,.25)" />
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', width: '100%', justifyContent: 'center' }}>
          <Words r={r} max={300} steps={[[30, 54], [60, 46], [100, 40], [150, 36], [220, 32], [270, 30]]} rest={29} color="#FFFFFF" center />
        </div>
        <PatientLine r={r} size={21} color="rgba(255,255,255,.7)" name={GOLD} center />
      </div>

      <ContactBar phone={phone} tone="clear" height={142} pad={72} />
    </div>
  )
}

/** Visit summary: three tiles (service, when, rating), the words, and the staff member in a teal strip. */
function StoryCard({ r, phone }: P) {
  const t = teamOf(r)
  const tile = (icon: React.ReactNode, label: string, value: React.ReactNode) => (
    <div style={{ flex: '1 1 0', minWidth: 0, background: '#F2F7FC', border: '1.5px solid #E2ECF6', borderRadius: 22, padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{ width: 52, height: 52, flex: 'none', borderRadius: 16, background: '#FFFFFF', color: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 6px rgba(11,42,94,.08)' }}>{icon}</div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: GREY }}>{label}</div>
        <div style={{ fontSize: 21, fontWeight: 800, color: INK, marginTop: 2, ...ELLIPSIS }}>{value}</div>
      </div>
    </div>
  )
  return (
    <div className={bn.variable} style={ROOT}>
      <div style={{ position: 'absolute', left: 72, top: 54 }}>
        <Logo height={60} />
      </div>
      <div style={{ position: 'absolute', right: 72, top: 58, textAlign: 'right' }}>
        <div style={{ fontSize: 26, fontWeight: 800, color: NAVY }}>Home visit review</div>
        <div style={{ fontSize: 18, color: GREY, marginTop: 2 }}>In our patient&apos;s words</div>
      </div>

      <div style={{ position: 'absolute', left: 72, right: 72, top: 160, display: 'flex', gap: 18 }}>
        {tile(<Stethoscope size={26} strokeWidth={2} />, 'Service', r.service || 'Home care')}
        {tile(<CalendarDays size={26} strokeWidth={2} />, 'Visit', monthOf(r.atIso) || '—')}
        {tile(<Star size={26} strokeWidth={2} fill={GOLD} color={GOLD} />, 'Rating', `${r.rating}/5 · ${RATING_WORD_EN[r.rating]}`)}
      </div>

      <div style={{ position: 'absolute', left: 72, right: 72, top: 296, bottom: 300, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <QuoteMark w={58} color={LOGO_TEAL} style={{ marginBottom: 16 }} />
        <Words r={r} max={300} steps={[[30, 56], [60, 48], [100, 41], [150, 36], [220, 31.5], [270, 29.5]]} rest={28} />
      </div>

      <div style={{ position: 'absolute', left: 72, right: 72, bottom: 136, height: 140, borderRadius: 26, background: 'linear-gradient(90deg, #E3F5F6 0%, #EAF4FC 100%)', padding: '0 30px', display: 'flex', alignItems: 'center', gap: 22 }}>
        <Portrait s={t.lead} size={100} ring={`0 0 0 5px #FFFFFF`} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: BLUE, display: 'flex', alignItems: 'center', gap: 6 }}>
            <HeartPulse size={18} strokeWidth={2.2} /> Cared for by
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: INK, lineHeight: 1.2, ...ELLIPSIS }}>{t.name}</div>
          <div style={{ fontSize: 18, color: GREY, ...ELLIPSIS }}>{[t.role, t.others].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={{ flex: 'none', textAlign: 'right', maxWidth: 300 }}>
          <div style={{ fontSize: 17, color: GREY }}>Shared by</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: NAVY, ...ELLIPSIS }}>{shortName(r.patient)}</div>
        </div>
      </div>

      <ContactBar phone={phone} tone="blue" height={104} />
    </div>
  )
}
