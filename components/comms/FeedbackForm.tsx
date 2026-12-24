'use client'
// The patient feedback form (Bangla): stars → a word + emoji, quick-tap chips, an optional comment, then a thank-you
// screen. Posts to /api/v1/feedback/:key; the server sends the thank-you WhatsApp (waits in the Outbox).
import { useState } from 'react'
import { Check, Heart, Loader2, Phone, Star } from 'lucide-react'
import { api } from '@/components/client/api'
import { cx } from '@/lib/format'
import { FEEDBACK_TAGS, RATING_EMOJI, RATING_WORD_BN } from '@/lib/feedback'

const ERR: Record<string, string> = {
  ALREADY_SUBMITTED: 'এই ভিজিটের মতামত আগেই পেয়েছি — ধন্যবাদ!',
  NOT_COMPLETED: 'ভিজিট সম্পন্ন হলে মতামত দিতে পারবেন।',
  NOT_FOUND: 'লিংকটি সঠিক নয়। অনুগ্রহ করে মেসেজের লিংকটি আবার খুলুন।',
}

export function FeedbackForm({ feedbackKey, name, phone }: { feedbackKey: string; name?: string; phone?: string }) {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [tags, setTags] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  if (done)
    return (
      <div className="flex flex-col items-center py-4 text-center">
        <div className="hc-grow flex size-[76px] items-center justify-center rounded-full bg-[#DCFCE7] ring-8 ring-[#F0FDF4]">
          <Check size={42} strokeWidth={3} className="text-[#16A34A]" />
        </div>
        <div className="mt-4 flex justify-center gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} size={22} className={n <= rating ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300'} />
          ))}
        </div>
        <div className="mt-3 text-[23px] font-bold">ধন্যবাদ{name ? `, ${name}` : ''}!</div>
        <div className="mt-1.5 max-w-[320px] text-[15px] leading-6 text-slate-600">
          আপনার মতামত আমরা পেয়েছি। এটি আমাদের হোম কেয়ার টিমকে আরও ভালো সেবা দিতে সাহায্য করবে।
        </div>
        <div className="mt-2 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#BE185D]">
          <Heart size={14} className="fill-current" /> সুস্থ থাকুন, ভালো থাকুন
        </div>
        <div className="mt-6 grid w-full gap-2.5">
          <a href="/" className="flex h-[50px] items-center justify-center rounded-xl bg-primary text-[15.5px] font-bold text-white hover:bg-primary-700">
            আবার হোম কেয়ার বুক করুন
          </a>
          {phone && (
            <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="flex h-[50px] items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-primary-700 ring-1 ring-slate-200 hover:bg-slate-50">
              <Phone size={16} /> কল করুন {phone}
            </a>
          )}
        </div>
      </div>
    )

  const shown = hover || rating
  const good = rating >= 4
  const chips = rating ? FEEDBACK_TAGS.filter((t) => t.good === good) : []
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!rating) return setError('অনুগ্রহ করে 1 থেকে 5 স্টারের মধ্যে একটি বেছে নিন')
        setBusy(true)
        setError('')
        try {
          await api(`/feedback/${feedbackKey}`, { body: { rating, comment: comment.trim() || undefined, tags: tags.filter((k) => chips.some((c) => c.key === k)) } })
          setDone(true)
        } catch (err: any) {
          setError(ERR[err?.code] ?? 'পাঠানো যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।')
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className="text-center text-[14.5px] text-slate-500">স্টারে ট্যাপ করে রেটিং দিন</div>
      <div className="mt-2 flex justify-center gap-1" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="রেটিং">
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
            className="flex size-[54px] items-center justify-center rounded-xl active:scale-95"
          >
            <Star key={`${n}-${rating >= n}`} size={42} strokeWidth={1.6} className={cx(n <= shown ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300', rating >= n && 'hc-pop')} style={{ animationDelay: `${(n - 1) * 40}ms` }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex h-8 items-center justify-center gap-1.5 text-[16px] font-bold text-[#B45309]">
        {shown > 0 && (
          <>
            <span className="text-[22px] leading-none">{RATING_EMOJI[shown]}</span> {RATING_WORD_BN[shown]}
          </>
        )}
      </div>

      {chips.length > 0 && (
        <div className="hc-enter mt-4">
          <div className="text-[14px] font-semibold text-slate-700">{good ? 'কী ভালো লেগেছে?' : 'কোথায় সমস্যা হয়েছে?'} <span className="font-normal text-slate-400">(যত খুশি বেছে নিন)</span></div>
          <div className="mt-2 flex flex-wrap gap-2">
            {chips.map((c) => {
              const on = tags.includes(c.key)
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTags((t) => (on ? t.filter((k) => k !== c.key) : [...t, c.key]))}
                  className={cx(
                    'inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 text-[14px] font-semibold ring-1',
                    on ? (good ? 'bg-[#DCFCE7] text-[#15803D] ring-[#86EFAC]' : 'bg-[#FEF3C7] text-[#B45309] ring-[#FCD34D]') : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50',
                  )}
                >
                  {on && <Check size={14} strokeWidth={3} />} {c.bn}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <label htmlFor="fb-comment" className="hc-label mt-5 text-[14px]">
        আর কিছু জানাতে চান? <span className="font-normal text-slate-400">(ঐচ্ছিক)</span>
      </label>
      <textarea
        id="fb-comment"
        className="hc-input hc-input-lg h-auto min-h-[104px] py-3"
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={rating && !good ? 'কী হয়েছিল লিখুন — আমরা অবশ্যই দেখব…' : 'কী ভালো লেগেছে, কোথায় আরও ভালো করতে পারি…'}
      />

      {error && <div className="mt-3 rounded-lg bg-[#FEF2F2] px-3 py-2 text-[14px] text-[#B91C1C]">{error}</div>}

      <button type="submit" disabled={busy} className="mt-5 flex h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-primary text-[16.5px] font-bold text-white shadow-[0_6px_18px_rgba(0,144,202,0.28)] hover:bg-primary-700 disabled:opacity-60">
        {busy && <Loader2 size={18} className="animate-spin" />} মতামত পাঠান
      </button>
      <div className="mt-2.5 text-center text-[12.5px] text-slate-400">আপনার মতামত শুধু Unico Hospitals হোম কেয়ার টিম দেখবে</div>
    </form>
  )
}
