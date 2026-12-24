import type { Metadata } from 'next'
import { Noto_Sans_Bengali } from 'next/font/google'
import { Phone, Star } from 'lucide-react'
import { db } from '@/lib/db'
import { Patient } from '@/lib/models'
import { getSettings } from '@/lib/settings'
import { FeedbackForm } from '@/components/comms/FeedbackForm'
import { date as fmtDate } from '@/lib/format'
import { telUrl } from '@/components/ui'
import { displayName, genderOf, greetingBn } from '@/lib/feedback'
import { findByFeedbackKey } from '@/lib/services/feedback'

// patients read this page: Bangla glyphs (English digits, as in our patient messages)
const bn = Noto_Sans_Bengali({ subsets: ['bengali'], weight: ['400', '600', '700'], display: 'swap', variable: '--font-bn' })

export const metadata: Metadata = { title: 'আপনার মতামত', robots: { index: false, follow: false } }

/**
 * Public patient feedback page (link in the "visit completed" message), in Bangla. Greets by gender; a link with the
 * visit's own key also greets by name (older links by request id show no name). No clinical data.
 */
export default async function FeedbackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await db()
  const [hit, s] = await Promise.all([
    findByFeedbackKey(id, 'status patientId patientSnapshot.name patientSnapshot.gender scheduledAt timeline.checkInAt timeline.completedAt feedback'),
    getSettings(),
  ])
  const r = hit?.r
  const named = !!hit?.named
  // greeting by gender: the request's copy, else the patient record
  let g = genderOf(r?.patientSnapshot?.gender)
  if (r && !g && r.patientId) g = genderOf((await Patient.findById(r.patientId).select('gender').lean<any>())?.gender)
  const name = named ? displayName(r?.patientSnapshot?.name) : ''
  const greeting = greetingBn(g)
  const visitDate = r?.timeline?.checkInAt ?? r?.timeline?.completedAt ?? r?.scheduledAt
  const phone = s.general.hospitalPhone as string | undefined

  const done = ['COMPLETED', 'CLOSED'].includes(r?.status)
  let body: React.ReactNode
  if (!r) body = <Notice title="লিংকটি খুঁজে পাওয়া যায়নি" text="এই মতামতের লিংকটি সঠিক নয়। অনুগ্রহ করে আপনার কাছে আসা মেসেজটি আবার দেখুন।" />
  else if (r.feedback?.rating)
    body = (
      <div className="py-4 text-center">
        <div className="flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} size={32} className={n <= r.feedback.rating ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-slate-300'} />
          ))}
        </div>
        <div className="mt-3 text-[21px] font-bold">ধন্যবাদ{name ? `, ${name}` : ''}!</div>
        <div className="mt-1 text-[15px] leading-6 text-slate-600">এই ভিজিটের জন্য আপনার মতামত আমরা আগেই পেয়েছি। আপনার সহযোগিতার জন্য কৃতজ্ঞ।</div>
      </div>
    )
  else if (!done) body = <Notice title="এখনও সময় হয়নি" text="আপনার হোম কেয়ার ভিজিট সম্পন্ন হলে এখানে মতামত দিতে পারবেন।" />
  else body = <FeedbackForm feedbackKey={id} name={name} phone={phone} />
  const asking = !!r && !r.feedback?.rating && done

  return (
    <div lang="bn" className={`${bn.variable} min-h-dvh bg-gradient-to-b from-primary-50 via-page to-page px-4 py-6 sm:py-10`} style={{ fontFamily: 'var(--font-bn), var(--font-dm-sans), sans-serif' }}>
      <div className="mx-auto w-full max-w-[440px]">
        <div className="hc-enter overflow-hidden rounded-[22px] bg-white shadow-[0_12px_40px_rgba(15,23,42,0.10)] ring-1 ring-slate-200/60">
          <div className="flex items-center justify-between px-6 py-4">
            <img src="/logo.svg" alt="Unico Hospitals" className="h-9" />
            <span className="rounded-full bg-primary-50 px-3 py-1 text-[12.5px] font-semibold text-primary-700">হোম কেয়ার</span>
          </div>
          {/* greeting band */}
          <div className="relative overflow-hidden bg-gradient-to-br from-primary to-[#0B6E9E] px-6 pb-6 pt-5 text-white">
            <div className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-white/10" />
            <div className="pointer-events-none absolute -bottom-16 right-16 size-32 rounded-full bg-white/5" />
            <div className="relative">
              <div className="text-[15px] font-semibold text-white/85">{greeting},</div>
              {name && <div className="mt-0.5 text-[26px] font-bold leading-tight">{name}</div>}
              <div className={`${name ? 'mt-2' : 'mt-1'} text-[16.5px] font-semibold leading-snug text-white/95`}>
                {asking
                  ? `${visitDate ? `${fmtDate(visitDate)}-এর ` : 'আপনার '}হোম কেয়ার ভিজিট কেমন ছিল?`
                  : 'Unico Hospitals হোম কেয়ার বেছে নেওয়ার জন্য ধন্যবাদ।'}
              </div>
            </div>
          </div>
          <div className="px-6 pb-7 pt-5">{body}</div>
        </div>
        <div className="mt-5 text-center text-[13px] leading-6 text-slate-500">
          {s.general.hospitalName} · {s.general.department}
          {phone && (
            <>
              <br />
              সাহায্য লাগলে কল করুন{' '}
              <a href={telUrl(phone)} className="inline-flex items-center gap-1 font-semibold text-primary-700">
                <Phone size={13} /> {phone}
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-6 text-center">
      <div className="text-[18px] font-bold">{title}</div>
      <div className="mt-1 text-[15px] leading-6 text-slate-600">{text}</div>
    </div>
  )
}
