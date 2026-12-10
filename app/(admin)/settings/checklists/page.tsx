import type { Metadata } from 'next'
import { requireWebUser } from '@/lib/auth'
import { getSettings } from '@/lib/settings'
import { mergeForms } from '@/lib/checklist-forms'
import { activeServices } from '@/lib/cached'
import { AdminPage } from '@/components/admin/AdminPage'
import { ChecklistForms } from '@/components/settings/ChecklistForms'

export const metadata: Metadata = { title: 'Visit checklists' }

/** Settings → Visit checklists: the printable checklist per service, for paper / offline visits. */
export default async function ChecklistsPage() {
  await requireWebUser('requests.manage')
  const [s, services] = await Promise.all([getSettings(), activeServices()])
  return (
    <AdminPage title="Visit checklists" crumbs="Settings">
      <div className="mb-4 rounded-lg bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#166534] ring-1 ring-[#BBF7D0]">
        A printable checklist for each kind of visit. Print it from the request page (patient, address, team and bag filled in) or from the phone app, or print blank forms here to keep as paper stock for visits without a phone or network. The short tick list staff tick in the app stays in <b>Service types</b>.
      </div>
      <ChecklistForms
        initial={JSON.parse(JSON.stringify(mergeForms(s.checklistForms)))}
        services={services.map((x: any) => ({ code: x.code, name: x.name, category: x.category ?? '' }))}
        org={`${s.general.department.replace(' · Home Care', '')} Department · ${s.general.hospitalName}`}
      />
    </AdminPage>
  )
}
