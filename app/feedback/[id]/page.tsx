import type { Metadata } from 'next'
import { Noto_Sans_Bengali } from 'next/font/google'
import { db } from '@/lib/db'
import { Patient } from '@/lib/models'
import { getSettings } from '@/lib/settings'
import { FeedbackScreen, type FeedbackScreenProps } from '@/components/comms/FeedbackScreen'
import { date as fmtDate } from '@/lib/format'
import { displayName, genderOf, greetingBn } from '@/lib/feedback'
import { findByFeedbackKey } from '@/lib/services/feedback'

// patients read this page: Bangla glyphs (English digits, as in our patient messages); two weights keep it light
const bn = Noto_Sans_Bengali({ subsets: ['bengali'], weight: ['400', '700'], display: 'swap', variable: '--font-bn' })

export const metadata: Metadata = { title: 'আপনার মতামত', robots: { index: false, follow: false } }

/**
 * Public patient feedback page (link in the "visit completed" message), in Bangla. Greets by gender; a link with the
 * visit's own key also greets by name (older links by request id show no name). No clinical data. The screen itself
 * (form, thank-you) is components/comms/FeedbackScreen.tsx; loading.tsx paints a skeleton while this reads the visit.
 */
export default async function FeedbackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await db()
  const [hit, s] = await Promise.all([findByFeedbackKey(id, 'status patientId patientSnapshot.name patientSnapshot.gender scheduledAt timeline.checkInAt timeline.completedAt feedback.rating'), getSettings()])
  const r = hit?.r
  // greeting by gender: the request's copy, else (only then) the patient record
  let g = genderOf(r?.patientSnapshot?.gender)
  if (r && !g && r.patientId) g = genderOf((await Patient.findById(r.patientId).select('gender').lean<any>())?.gender)
  const visitDate = r?.timeline?.checkInAt ?? r?.timeline?.completedAt ?? r?.scheduledAt
  const rated = !!r?.feedback?.rating

  const props: FeedbackScreenProps = {
    state: !r ? 'notFound' : rated ? 'done' : ['COMPLETED', 'CLOSED'].includes(r.status) ? 'ask' : 'notReady',
    feedbackKey: id,
    greeting: greetingBn(g),
    name: hit?.named ? displayName(r?.patientSnapshot?.name) : '',
    question: `${visitDate ? `${fmtDate(visitDate)}-এর ` : 'আপনার '}হোম কেয়ার ভিজিট কেমন ছিল?`,
    phone: (s.general.hospitalPhone as string | undefined) || undefined,
    hospital: [s.general.hospitalName, s.general.department].filter(Boolean).join(' · '),
  }

  return (
    <div lang="bn" className={bn.variable} style={{ fontFamily: 'var(--font-bn), var(--font-dm-sans), sans-serif' }}>
      <FeedbackScreen {...props} />
    </div>
  )
}
