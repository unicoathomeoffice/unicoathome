import { redirect } from 'next/navigation'
import { MScreen } from '@/components/mobile'
import { loadVisit } from '@/components/field/data'
import { QuickMessageForm } from '@/components/comms/QuickMessage'
import { can } from '@/lib/constants'

export const metadata = { title: 'Send a message' }

/** Phone app: "Send a message" about this visit — staff request to the HOD, bill request (waits for approval). */
export default async function VisitMessage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { r, user } = await loadVisit(id)
  if (!can(user, 'messages.send')) redirect(`/m/visits/${id}`)
  return (
    <MScreen title="Send a message" sub={r.patientSnapshot?.name} back={`/m/visits/${id}`}>
      <QuickMessageForm requestId={id} mobile />
    </MScreen>
  )
}
