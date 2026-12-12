import type { Metadata } from 'next'
import { requireWebUser } from '@/lib/auth'
import { getSettings } from '@/lib/settings'
import { mergeTubes } from '@/lib/tubes'
import { AdminPage } from '@/components/admin/AdminPage'
import { TubesEditor } from '@/components/settings/TubesEditor'

export const metadata: Metadata = { title: 'Sample tubes' }

/** Settings → Sample tubes: the coloured tubes / containers and which test goes into which (lib/tubes.ts). */
export default async function TubesPage() {
  await requireWebUser('requests.manage')
  const s = await getSettings()
  return (
    <AdminPage title="Sample tubes" crumbs="Settings">
      <div className="mb-4 rounded-lg bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#166534] ring-1 ring-[#BBF7D0]">
        For sample collection visits the system works out the coloured tubes from the tests (by words in the test name, an H360 item code, or the H360 department) and shows them on the request page, in the phone app (tick each tube when collected), on the printed tube slip with labels, and in the collector&rsquo;s WhatsApp. Tests no rule knows are shown as &ldquo;Ask the lab&rdquo;. Add a rule for them here.
      </div>
      <TubesEditor initial={JSON.parse(JSON.stringify(mergeTubes(s.testTubes)))} />
    </AdminPage>
  )
}
