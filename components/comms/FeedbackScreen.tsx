'use client'
// The patient feedback page (Bangla), whole screen: on a phone it is exactly one screen tall (top bar, blue greeting
// band, a middle that scrolls on its own, the Send button pinned at the bottom); from `sm` up the same in a centred card.
// Send is optimistic — the thank-you shows at once and only goes back if the server refuses.
// Posts to /api/v1/feedback/:key; the server sends the thank-you WhatsApp (waits in the Outbox).
import { useState, type CSSProperties, type ReactNode } from 'react'
import { AlarmClockCheck, Bandage, Check, ClipboardCheck, CircleAlert, Clock3, Heart, HeartHandshake, Hourglass, MessageCircleMore, Phone, PhoneOff, Plus, ReceiptText, Sparkles, Star, Stethoscope, ThumbsDown, type LucideIcon } from 'lucide-react'
import { api } from '@/components/client/api'
import { cx } from '@/lib/format'
import { FEEDBACK_TAGS, RATING_EMOJI, RATING_WORD_BN } from '@/lib/feedback'

export type FeedbackScreenProps = {
  state: 'ask' | 'done' | 'notFound' | 'notReady'
  feedbackKey: string
  greeting: string // সম্মানিত ম্যাডাম
  name: string // "" on old links
  question: string // "24 Dec 2026-এর হোম কেয়ার ভিজিট কেমন ছিল?"
  phone?: string
  hospital: string // "Unico Hospitals PLC · Family Medicine · Home Care"
}

/** One open-source (lucide) icon per quick-tap chip, so the meaning is clear at a glance. Keys: lib/feedback.ts. */
const TAG_ICON: Record<string, LucideIcon> = {
  ON_TIME: AlarmClockCheck,
  KIND: HeartHandshake,
  SKILLED: Stethoscope,
  CLEAN: Sparkles,
  EXPLAINED: MessageCircleMore,
  LATE: Hourglass,
  CONTACT: PhoneOff,
  PAIN: Bandage,
  BEHAVIOUR: ThumbsDown,
  BILL: ReceiptText,
}

const ERR: Record<string, string> = {
  NOT_COMPLETED: 'ভিজিট সম্পন্ন হলে মতামত দিতে পারবেন।',
  NOT_FOUND: 'লিংকটি সঠিক নয়। অনুগ্রহ করে মেসেজের লিংকটি আবার খুলুন।',
}
const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`

export function FeedbackScreen(p: FeedbackScreenProps) {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [tags, setTags] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  if (p.state === 'notFound') return <Shell p={p} body={<Notice icon={<CircleAlert size={26} />} title="লিংকটি খুঁজে পাওয়া যায়নি" text="এই মতামতের লিংকটি সঠিক নয়। অনুগ্রহ করে আপনার কাছে আসা মেসেজটি আবার দেখুন।" />} />
  if (p.state === 'notReady') return <Shell p={p} body={<Notice icon={<Clock3 size={26} />} title="এখনও সময় হয়নি" text="আপনার হোম কেয়ার ভিজিট সম্পন্ন হলে এখানে মতামত দিতে পারবেন।" />} />
  // a link already used: only "already submitted" — the answer itself is never sent to the browser again
  if (p.state === 'done') return <Submitted p={p} />
  // right after Send: the full thank-you with the patient's own answer, shown once
  if (done) return <Thanks p={p} rating={rating} tags={tags} />

  const shown = hover || rating
  const good = rating >= 4
  const chips = rating ? FEEDBACK_TAGS.filter((t) => t.good === good) : []

  async function send() {
    if (!rating) return setError('অনুগ্রহ করে 1 থেকে 5 স্টারের মধ্যে একটি বেছে নিন')
    setError('')
    const picked = tags.filter((k) => chips.some((c) => c.key === k))
    setTags(picked)
    setDone(true) // optimistic: the thank-you at once
    try {
      await api(`/feedback/${p.feedbackKey}`, { body: { rating, comment: comment.trim() || undefined, tags: picked } })
    } catch (err: any) {
      if (err?.code === 'ALREADY_SUBMITTED') return // already received — the thank-you is right
      setDone(false)
      setError(ERR[err?.code] ?? 'পাঠানো যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।')
    }
  }

  return (
    <Shell
      p={p}
      band={
        <>
          <div className="text-[14.5px] font-semibold text-white/85">{p.greeting},</div>
          {p.name && <div className="mt-0.5 text-[24px] font-bold leading-tight sm:text-[26px]">{p.name}</div>}
          <div className={cx(p.name ? 'mt-1.5' : 'mt-1', 'text-[16px] font-semibold leading-snug text-white/95')}>{p.question}</div>
        </>
      }
      body={
        <form
          id="fb-form"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <div className="text-center text-[14px] text-slate-500">স্টারে ট্যাপ করে রেটিং দিন</div>
          <div className="mt-1.5 flex justify-center gap-0.5" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="রেটিং">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} স্টার`}
                onMouseEnter={() => setHover(n)}
                onClick={() => {
                  setRating(n)
                  setError('')
                }}
                className="flex size-[52px] items-center justify-center rounded-xl active:scale-95"
              >
                <Star key={`${n}-${rating >= n}`} size={40} strokeWidth={1.6} className={cx(n <= shown ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300', rating >= n && 'hc-pop')} style={{ animationDelay: `${(n - 1) * 40}ms` }} />
              </button>
            ))}
          </div>
          <div className="flex h-8 items-center justify-center gap-1.5 text-[16px] font-bold text-[#B45309]">
            {shown > 0 && (
              <>
                <span className="text-[22px] leading-none">{RATING_EMOJI[shown]}</span> {RATING_WORD_BN[shown]}
              </>
            )}
          </div>

          {chips.length > 0 && (
            <div className="hc-enter mt-3">
              <div className="text-[14px] font-semibold text-slate-700">
                {good ? 'কী ভালো লেগেছে?' : 'কোথায় সমস্যা হয়েছে?'} <span className="font-normal text-slate-400">(যত খুশি বেছে নিন)</span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {chips.map((c) => {
                  const on = tags.includes(c.key)
                  const Icon = TAG_ICON[c.key] ?? Check
                  return (
                    <button
                      key={c.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setTags((t) => (on ? t.filter((k) => k !== c.key) : [...t, c.key]))}
                      className={cx(
                        'relative flex min-h-[78px] flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 py-2 text-center active:scale-[0.97]',
                        on ? (good ? 'border-[#86EFAC] bg-[#F0FDF4]' : 'border-[#FCD34D] bg-[#FFFBEB]') : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      {on && (
                        <span className={cx('hc-pop absolute right-1.5 top-1.5 flex size-[18px] items-center justify-center rounded-full text-white', good ? 'bg-[#16A34A]' : 'bg-[#D97706]')}>
                          <Check size={11} strokeWidth={3.5} />
                        </span>
                      )}
                      <span
                        className={cx(
                          'flex size-9 items-center justify-center rounded-full',
                          on ? (good ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]') : good ? 'bg-[#F0FDF4] text-[#16A34A]' : 'bg-[#FFFBEB] text-[#D97706]',
                        )}
                      >
                        <Icon size={19} strokeWidth={2.1} />
                      </span>
                      <span className={cx('line-clamp-2 text-[12.5px] font-semibold leading-[16px]', on ? (good ? 'text-[#15803D]' : 'text-[#B45309]') : 'text-slate-700')}>{c.bn}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <label htmlFor="fb-comment" className="hc-label mt-4 text-[14px]">
            আর কিছু জানাতে চান? <span className="font-normal text-slate-400">(ঐচ্ছিক)</span>
          </label>
          <textarea
            id="fb-comment"
            rows={3}
            className="hc-input h-auto min-h-[84px] resize-none py-2.5 text-[15px]"
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            // the phone keyboard takes half the screen: keep the box in view above it
            onFocus={(e) => {
              const el = e.currentTarget
              setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300)
            }}
            placeholder={rating && !good ? 'কী হয়েছিল লিখুন — আমরা অবশ্যই দেখব…' : 'কী ভালো লেগেছে, কোথায় আরও ভালো করতে পারি…'}
          />
          {error && <div className="mt-3 rounded-lg bg-[#FEF2F2] px-3 py-2 text-[14px] text-[#B91C1C]">{error}</div>}
        </form>
      }
      bottom={
        <>
          <button type="submit" form="fb-form" className="flex h-[52px] w-full items-center justify-center rounded-xl bg-primary text-[16.5px] font-bold text-white shadow-[0_6px_18px_rgba(0,144,202,0.28)] hover:bg-primary-700 active:scale-[0.99]">
            মতামত পাঠান
          </button>
          <div className="mt-2 text-center text-[12px] text-slate-400">আপনার মতামত শুধু Unico Hospitals হোম কেয়ার টিম দেখবে</div>
        </>
      }
    />
  )
}

/** Phone: one screen (top bar · band · scrolling middle · pinned bottom). `sm`+: a centred card. */
function Shell({ p, band, body, bottom }: { p: FeedbackScreenProps; band?: ReactNode; body: ReactNode; bottom?: ReactNode }) {
  return (
    <div className="h-dvh overflow-hidden bg-white sm:h-auto sm:min-h-dvh sm:overflow-visible sm:bg-gradient-to-b sm:from-primary-50 sm:via-page sm:to-page sm:px-4 sm:py-10">
      <div className="flex h-full flex-col bg-white sm:mx-auto sm:h-auto sm:max-w-[440px] sm:overflow-hidden sm:rounded-[22px] sm:shadow-[0_12px_40px_rgba(15,23,42,0.10)] sm:ring-1 sm:ring-slate-200/60">
        <div className="flex h-[54px] flex-none items-center justify-between px-5 sm:h-[64px] sm:px-6">
          <img src="/logo.svg" alt="Unico Hospitals" width={110} height={36} className="h-8 w-auto sm:h-9" fetchPriority="high" />
          {p.phone ? (
            <a href={tel(p.phone)} aria-label={`কল করুন ${p.phone}`} className="flex h-9 items-center gap-1.5 rounded-full bg-primary-50 px-3 text-[13px] font-semibold text-primary-700 hover:bg-primary/15">
              <Phone size={14} /> কল করুন
            </a>
          ) : (
            <span className="rounded-full bg-primary-50 px-3 py-1 text-[12.5px] font-semibold text-primary-700">হোম কেয়ার</span>
          )}
        </div>
        {band && (
          <div className="relative flex-none overflow-hidden bg-gradient-to-br from-primary to-[#0B6E9E] px-5 pb-5 pt-4 text-white sm:px-6 sm:pb-6 sm:pt-5">
            <div className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-white/10" />
            <div className="pointer-events-none absolute -bottom-16 right-16 size-32 rounded-full bg-white/5" />
            <div className="relative">{band}</div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3 pt-4 sm:flex-none sm:overflow-visible sm:px-6 sm:pt-5">{body}</div>
        {bottom && <div className="flex-none border-t border-slate-100 bg-white px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 sm:border-0 sm:px-6 sm:pb-7 sm:pt-1">{bottom}</div>}
      </div>
      <div className="mt-5 hidden text-center text-[13px] leading-6 text-slate-500 sm:block">
        {p.hospital}
        {p.phone && (
          <>
            <br />
            সাহায্য লাগলে কল করুন{' '}
            <a href={tel(p.phone)} className="font-semibold text-primary-700">
              {p.phone}
            </a>
          </>
        )}
      </div>
    </div>
  )
}

/** Confetti pieces: left, colour, delay (s), size (px), round = a dot instead of a strip. */
const CONFETTI = [
  { left: '6%', c: '#FDE68A', d: 0, s: 8 },
  { left: '14%', c: '#FFFFFF', d: 0.45, s: 6, round: true },
  { left: '22%', c: '#86EFAC', d: 0.2, s: 7 },
  { left: '31%', c: '#FCA5A5', d: 0.8, s: 6, round: true },
  { left: '40%', c: '#FFFFFF', d: 0.1, s: 5 },
  { left: '48%', c: '#BAE6FD', d: 0.6, s: 7, round: true },
  { left: '56%', c: '#FDE68A', d: 0.3, s: 6 },
  { left: '64%', c: '#FFFFFF', d: 0.95, s: 6, round: true },
  { left: '72%', c: '#FCA5A5', d: 0.15, s: 8 },
  { left: '80%', c: '#86EFAC', d: 0.7, s: 6, round: true },
  { left: '88%', c: '#FDE68A', d: 0.4, s: 7 },
  { left: '95%', c: '#FFFFFF', d: 1.1, s: 5 },
]

/** Soft icons drifting up the band (heart, plus, star): "care", "health", "rating". */
const FLOATERS: { Icon: LucideIcon; left: string; d: number; s: number }[] = [
  { Icon: Heart, left: '8%', d: 0.3, s: 18 },
  { Icon: Plus, left: '22%', d: 2.4, s: 16 },
  { Icon: Star, left: '78%', d: 1.2, s: 16 },
  { Icon: Heart, left: '90%', d: 3.4, s: 14 },
  { Icon: Plus, left: '66%', d: 4.2, s: 14 },
]

/** A 4-point sparkle (SVG). */
function Sparkle({ className, style, size = 14 }: { className?: string; style?: CSSProperties; size?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} className={className} style={style}>
      <path d="M12 0c.9 6.2 2.8 8.6 12 12-9.2 3.4-11.1 5.8-12 12-.9-6.2-2.8-8.6-12-12 9.2-3.4 11.1-5.8 12-12z" fill="currentColor" />
    </svg>
  )
}

/** The check that draws itself: the circle first, then the tick. */
function DrawnCheck({ size = 52, color = '#16A34A' }: { size?: number; color?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 52 52" width={size} height={size}>
      <circle cx="26" cy="26" r="23" fill="none" stroke={color} strokeOpacity="0.25" strokeWidth="3" />
      <circle cx="26" cy="26" r="23" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeDasharray="145" strokeDashoffset="145" className="hc-draw" style={{ animationDelay: '0.2s' }} transform="rotate(-90 26 26)" />
      <path d="M15.5 27l7 7 14-14.5" fill="none" stroke={color} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="34" strokeDashoffset="34" className="hc-draw" style={{ animationDelay: '0.7s' }} />
    </svg>
  )
}

/** Sparkles twinkling around a round badge (place inside a `relative` box). */
function Sparkles4() {
  return (
    <>
      <Sparkle size={16} className="hc-twinkle absolute -left-5 top-1 text-[#FDE68A]" style={{ animationDelay: '0.9s' }} />
      <Sparkle size={11} className="hc-twinkle absolute -right-4 top-0 text-white" style={{ animationDelay: '1.5s' }} />
      <Sparkle size={13} className="hc-twinkle absolute -right-6 bottom-3 text-[#FDE68A]" style={{ animationDelay: '1.1s' }} />
      <Sparkle size={10} className="hc-twinkle absolute -left-3 bottom-0 text-white" style={{ animationDelay: '1.9s' }} />
    </>
  )
}

/** The animated band of the thank-you screens: confetti, drifting icons, a drawn check with sparkles, a moving wave.
 *  Full-bleed inside the scrolling middle; the card after it overlaps its foot (-mt-11). */
function Hero({ name, text }: { name: string; text: string }) {
  return (
              <div className="relative -mx-5 -mt-4 overflow-hidden bg-gradient-to-br from-primary via-[#0B84B8] to-[#0E9F8E] px-5 pb-16 pt-6 text-center text-white sm:-mx-6 sm:-mt-5 sm:px-6">
      <div className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-20 -left-10 size-44 rounded-full bg-white/5" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-6">
        {FLOATERS.map(({ Icon, left, d, s }, i) => (
          <span key={i} className="hc-float absolute bottom-0 text-white/30" style={{ left, animationDelay: `${d}s` }}>
            <Icon size={s} className={Icon === Plus ? '' : 'fill-current'} strokeWidth={Icon === Plus ? 3 : 2} />
          </span>
        ))}
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0">
        {CONFETTI.map((c, i) => (
          <span key={i} className={cx('hc-confetti absolute top-0', c.round ? 'rounded-full' : 'rounded-[2px]')} style={{ left: c.left, width: c.s, height: c.round ? c.s : c.s * 1.6, background: c.c, animationDelay: `${c.d}s` }} />
        ))}
      </div>
      <div className="relative mx-auto flex size-[84px] items-center justify-center">
        <span className="hc-ring absolute inset-0 rounded-full bg-white/40" />
        <span className="hc-ring absolute inset-0 rounded-full bg-white/25" style={{ animationDelay: '0.9s' }} />
        <span className="hc-grow relative flex size-[84px] items-center justify-center rounded-full bg-white shadow-[0_8px_24px_rgba(15,23,42,0.18)]">
          <DrawnCheck />
        </span>
        <Sparkles4 />
      </div>
      <div className="hc-rise relative mt-4 text-[25px] font-bold leading-tight" style={{ animationDelay: '0.35s' }}>ধন্যবাদ{name ? `, ${name}` : ''}!</div>
      <div className="hc-rise relative mx-auto mt-1.5 max-w-[320px] text-[15px] leading-6 text-white/90" style={{ animationDelay: '0.5s' }}>{text}</div>
      {/* a gently moving white wave at the foot of the band */}
      <svg aria-hidden viewBox="0 0 800 40" preserveAspectRatio="none" className="hc-wave pointer-events-none absolute -bottom-px left-0 h-[30px] w-[200%] text-white">
        <path d="M0 22 C100 4 200 4 300 22 S500 40 600 22 S700 4 800 22 V40 H0z" fill="currentColor" opacity="0.35" />
        <path d="M0 28 C100 14 200 14 300 28 S500 40 600 28 S700 14 800 28 V40 H0z" fill="currentColor" />
      </svg>
    </div>
  )
}

/** The thank-you page: whole screen, a drawn check with sparkles, confetti and drifting icons, the rating they gave, book / call. */
function Thanks({ p, rating, tags }: { p: FeedbackScreenProps; rating: number; tags: string[] }) {
  const good = rating >= 4
  const picked = FEEDBACK_TAGS.filter((t) => tags.includes(t.key))
  return (
    <Shell
      p={p}
      body={
        <div>
          <Hero name={p.name} text="আপনার মতামত আমাদের হোম কেয়ার টিমের কাছে পৌঁছে গেছে।" />
          <div className="hc-rise relative -mt-11 overflow-hidden rounded-2xl bg-white px-4 py-4 text-center shadow-[0_10px_30px_rgba(15,23,42,0.10)] ring-1 ring-slate-200/70" style={{ animationDelay: '0.25s' }}>
            <span aria-hidden className="hc-shine pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/80 to-transparent" />
            <div className="text-[12.5px] font-semibold tracking-wide text-slate-500">আপনার রেটিং</div>
            <div className="mt-1.5 flex justify-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} size={28} className={cx(n <= rating ? 'hc-pop fill-[#F59E0B] text-[#F59E0B] drop-shadow-[0_2px_4px_rgba(245,158,11,0.35)]' : 'text-slate-300')} style={{ animationDelay: `${550 + n * 110}ms` }} />
              ))}
            </div>
            {rating > 0 && (
              <div className="hc-rise mt-1 flex items-center justify-center gap-1.5 text-[15.5px] font-bold text-[#B45309]" style={{ animationDelay: `${650 + rating * 110}ms` }}>
                <span className="hc-beat inline-block text-[20px] leading-none">{RATING_EMOJI[rating]}</span> {RATING_WORD_BN[rating]}
              </div>
            )}
            {picked.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {picked.map((t, i) => {
                  const Icon = TAG_ICON[t.key] ?? Check
                  return (
                    <span key={t.key} className={cx('hc-rise inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-semibold', t.good ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]')} style={{ animationDelay: `${1100 + i * 90}ms` }}>
                      <Icon size={14} strokeWidth={2.2} /> {t.bn}
                    </span>
                  )
                })}
              </div>
            )}
          </div>
          <div className={cx('hc-rise mt-4 flex items-start gap-3 rounded-2xl px-4 py-3.5', good ? 'bg-[#FDF2F8]' : 'bg-primary-50')} style={{ animationDelay: '1.3s' }}>
            <span className={cx('relative flex size-9 flex-none items-center justify-center rounded-full bg-white', good ? 'text-[#DB2777]' : 'text-primary-700')}>
              <Heart size={17} className="hc-beat fill-current" />
            </span>
            <div className="text-[14.5px] leading-6 text-slate-700">
              {good ? 'আপনার সুস্থতা কামনা করি — আবার প্রয়োজনে আমরা সবসময় আছি।' : 'আপনার অভিজ্ঞতা আমাদের কো-অর্ডিনেটর দেখবেন এবং সেবা আরও ভালো করতে কাজ করবেন।'}
            </div>
          </div>
        </div>
      }
      bottom={<HelpButtons p={p} />}
    />
  )
}

/** A link already used: a short "already submitted" (the same animated band) — no stars, chips or comment shown again. */
function Submitted({ p }: { p: FeedbackScreenProps }) {
  return (
    <Shell
      p={p}
      body={
        <div>
          <Hero name={p.name} text="এই ভিজিটের জন্য আপনার মতামত আমরা আগেই পেয়েছি।" />
          <div className="hc-rise relative -mt-11 overflow-hidden rounded-2xl bg-white px-4 py-5 text-center shadow-[0_10px_30px_rgba(15,23,42,0.10)] ring-1 ring-slate-200/70" style={{ animationDelay: '0.25s' }}>
            <span aria-hidden className="hc-shine pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/80 to-transparent" />
            <span className="hc-pop mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#16A34A]" style={{ animationDelay: '0.6s' }}>
              <ClipboardCheck size={26} strokeWidth={2.2} />
            </span>
            <div className="mt-2.5 text-[17px] font-bold text-slate-800">মতামত জমা হয়েছে</div>
            <div className="mx-auto mt-1 max-w-[300px] text-[14px] leading-6 text-slate-500">একটি ভিজিটের জন্য একবারই মতামত দেওয়া যায়। আপনার মতামত আমাদের কো-অর্ডিনেটরের কাছে আছে।</div>
          </div>
          <div className="hc-rise mt-4 flex items-start gap-3 rounded-2xl bg-[#FDF2F8] px-4 py-3.5" style={{ animationDelay: '0.8s' }}>
            <span className="flex size-9 flex-none items-center justify-center rounded-full bg-white text-[#DB2777]">
              <Heart size={17} className="hc-beat fill-current" />
            </span>
            <div className="text-[14.5px] leading-6 text-slate-700">আপনার সহযোগিতার জন্য কৃতজ্ঞ — সুস্থ থাকুন, প্রয়োজনে আমরা সবসময় আছি।</div>
          </div>
        </div>
      }
      bottom={<HelpButtons p={p} />}
    />
  )
}

/** Call (outline) — the pinned bottom of the thank-you and "already submitted" screens. */
function HelpButtons({ p }: { p: FeedbackScreenProps }) {
  return (
    <>
      <div className="grid gap-2">
        {p.phone && (
          <a href={tel(p.phone)} className="flex h-[46px] items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-primary-700 ring-1 ring-slate-200 hover:bg-slate-50">
            <Phone size={16} /> কল করুন {p.phone}
          </a>
        )}
      </div>
      <div className="mt-2 text-center text-[12px] text-slate-400">এখন এই পেজটি বন্ধ করতে পারেন</div>
    </>
  )
}

function Notice({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-2 py-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary-50 text-primary-700">{icon}</span>
      <div className="mt-3 text-[19px] font-bold">{title}</div>
      <div className="mt-1 max-w-[320px] text-[15px] leading-6 text-slate-600">{text}</div>
    </div>
  )
}
