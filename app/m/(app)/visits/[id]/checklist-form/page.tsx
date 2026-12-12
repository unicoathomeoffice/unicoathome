import { MScreen } from '@/components/mobile'
import { svcName } from '@/components/field'
import { loadVisit } from '@/components/field/data'
import { getChecklist } from '@/lib/services/checklist-answers'
import { ChecklistFill } from '@/components/checklist/ChecklistFill'
import { plain } from '@/lib/db'

export const metadata = { title: 'Visit checklist' }

/** The full visit checklist (the printed form) filled on the phone — saved as you go, kept on the phone without signal. */
export default async function ChecklistForm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { r, user } = await loadVisit(id)
  const data = await getChecklist(r, user)
  return (
    <MScreen title="Visit checklist" sub={`${svcName(r)} · ${r.patientSnapshot?.name}`} back={`/m/visits/${id}`}>
      <ChecklistFill requestId={id} data={plain(data) as any} mobile closed={r.status === 'CLOSED'} />
    </MScreen>
  )
}
