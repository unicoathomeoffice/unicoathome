// Blank home care visit checklists to print as paper stock (offline use): one form (?form=<id>) or every active form as
// a booklet (?form=all — one sheet per service, each with the shared sections so a sheet goes with one visit).
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getUser } from '@/lib/auth'
import { can } from '@/lib/constants'
import { db } from '@/lib/db'
import { getSettings } from '@/lib/settings'
import { COMMON_ID, mergeForms } from '@/lib/checklist-forms'
import { ChecklistSheet, CHECKLIST_PRINT_CSS, RxSheet } from '@/components/checklist/ChecklistSheet'
import { PrintPdfButton } from '@/components/report/ReportActions'
import { btnClass } from '@/components/ui'

export const metadata = { title: { absolute: 'Visit_checklists_blank' } }

export default async function BlankChecklistPage({ searchParams }: { searchParams: Promise<{ form?: string }> }) {
  const { form = 'all' } = await searchParams
  const user = await getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/print/checklist/blank?form=${form}`)}`)
  if (!can(user, 'requests.readAll')) redirect('/m')
  await db()
  const settings = await getSettings()
  const all = mergeForms(settings.checklistForms)
  const common = all.find((f) => f.id === COMMON_ID) ?? null
  const forms = all.filter((f) => f.id !== COMMON_ID && (form === 'all' ? f.active : f.id === form))
  const org = `${settings.general.department.replace(' · Home Care', '')} Department · ${settings.general.hospitalName}`
  return (
    <div className="min-h-dvh bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{CHECKLIST_PRINT_CSS}</style>
      <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center gap-2 px-2">
        <Link href="/settings/checklists" className={btnClass('o')}>
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="flex-1 text-[13px] text-slate-500">{forms.length === 1 ? `Blank · ${forms[0].name}` : `Blank booklet · ${forms.length} checklists`} · print as paper stock for offline visits</div>
        <PrintPdfButton />
      </div>
      {forms.length ? (
        <div className="flex flex-col gap-6 print:gap-0">
          {forms.flatMap((f) => [
            <ChecklistSheet key={f.id} forms={[f]} common={common} org={org} />,
            f.rx ? <RxSheet key={`${f.id}-rx`} org={org} contact={settings.general.hospitalPhone} /> : null,
          ])}
        </div>
      ) : (
        <div className="mx-auto w-[210mm] max-w-full rounded-xl bg-white p-8 text-center text-slate-500">No checklist found.</div>
      )}
    </div>
  )
}
