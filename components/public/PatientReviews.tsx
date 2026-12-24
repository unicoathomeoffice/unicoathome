'use client'
// Public booking page: reviews the office chose on the Reviews page (4–5 ★ with a comment, first name only).
// Phones: a swipeable strip of cards. Desktop: one quote at a time, changing every 6 s (only on tall screens).
import { useEffect, useState } from 'react'
import { BadgeCheck, Quote, Star } from 'lucide-react'
import { cx } from '@/lib/format'
import { useLang } from './i18n'

export type PublicReview = { name: string; rating: number; comment: string; service: string; month: string }

function Stars({ n, size = 14 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={i <= n ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300'} />
      ))}
    </span>
  )
}

/** Phones / tablets: a horizontal snap-scroll of review cards. */
export function ReviewsStrip({ reviews }: { reviews: PublicReview[] }) {
  const { t } = useLang()
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 no-scrollbar sm:-mx-8 sm:px-8">
      {reviews.map((r, i) => (
        <figure key={i} className="relative flex w-[82%] max-w-[340px] flex-none snap-start flex-col rounded-3xl bg-white p-4 shadow-[0_8px_24px_rgba(31,56,100,.08)] ring-1 ring-slate-100">
          <Quote size={26} className="absolute right-4 top-3.5 text-primary/15" aria-hidden />
          <Stars n={r.rating} />
          <blockquote className="mt-2 line-clamp-5 flex-1 text-[14px] leading-[21px] text-slate-700 [overflow-wrap:anywhere]">“{r.comment}”</blockquote>
          <figcaption className="mt-3 flex items-center gap-2.5 border-t border-slate-100 pt-3">
            <span className="flex size-9 flex-none items-center justify-center rounded-full bg-gradient-to-br from-primary to-teal text-[14px] font-bold text-white">{r.name.slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-bold text-navy">{r.name}</span>
              <span className="block truncate text-[12px] text-slate-500">
                {[r.service, r.month].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="ml-auto inline-flex flex-none items-center gap-1 text-[11px] font-semibold text-[#15803D]">
              <BadgeCheck size={14} /> {t.revVerified}
            </span>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

/** Desktop hero: one review at a time, fading to the next every 6 s. */
export function ReviewQuote({ reviews, className }: { reviews: PublicReview[]; className?: string }) {
  const { t } = useLang()
  const [i, setI] = useState(0)
  const [show, setShow] = useState(true)
  useEffect(() => {
    if (reviews.length < 2) return
    const id = setInterval(() => {
      setShow(false)
      setTimeout(() => (setI((x) => (x + 1) % reviews.length), setShow(true)), 300)
    }, 6000)
    return () => clearInterval(id)
  }, [reviews.length])
  const r = reviews[i]
  if (!r) return null
  return (
    <figure className={cx('flex items-start gap-3.5 rounded-3xl bg-white/90 px-5 py-4 shadow-[0_12px_40px_rgba(31,56,100,.10)] ring-1 ring-white backdrop-blur', className)} aria-label={t.revTitle}>
      <span className="flex size-10 flex-none items-center justify-center rounded-full bg-gradient-to-br from-primary to-teal text-white shadow-[0_6px_14px_rgba(0,144,202,.3)]">
        <Quote size={18} />
      </span>
      <div className={cx('min-w-0 flex-1 transition-opacity duration-300', show ? 'opacity-100' : 'opacity-0')}>
        <div className="flex items-center gap-2">
          <Stars n={r.rating} size={13} />
          <span className="text-[12px] font-semibold text-slate-500">{t.revTitle}</span>
        </div>
        <blockquote className="mt-1 line-clamp-2 text-[14px] leading-[20px] text-slate-700 [overflow-wrap:anywhere]">“{r.comment}”</blockquote>
        <figcaption className="mt-1 truncate text-[12.5px] text-slate-500">
          <span className="font-bold text-navy">{r.name}</span>
          {r.service && ` · ${r.service}`}
          <span className="ml-1.5 inline-flex items-center gap-0.5 font-semibold text-[#15803D]">
            <BadgeCheck size={12} /> {t.revVerified}
          </span>
        </figcaption>
      </div>
      {reviews.length > 1 && (
        <div className="flex flex-none flex-col gap-1 self-center" aria-hidden>
          {reviews.map((_, n) => (
            <span key={n} className={cx('size-1.5 rounded-full', n === i ? 'bg-primary' : 'bg-slate-300')} />
          ))}
        </div>
      )}
    </figure>
  )
}
