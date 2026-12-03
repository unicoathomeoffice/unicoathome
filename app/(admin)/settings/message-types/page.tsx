import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireWebUser } from '@/lib/auth'
import { getSettings } from '@/lib/settings'
import { canOpenSettings } from '@/lib/constants'
import { hodConfig } from '@/lib/services/hod'
import { quickTypes, BUILTIN_IDS } from '@/lib/services/quick-messages'
import { AdminPage } from '@/components/admin/AdminPage'
import { MessageTypes, GroupLines } from '@/components/settings/MessageTypes'

export const metadata: Metadata = { title: 'Message types' }

/** Settings → Message types: the ready messages of "Send a message", and the group message's extra lines. */
export default async function MessageTypesPage() {
  const user = await requireWebUser()
  if (!canOpenSettings(user)) redirect('/dashboard?denied=1')
  const [s, types] = await Promise.all([getSettings(), quickTypes()])
  const { groups } = hodConfig(s.hodAlerts as any)
  return (
    <AdminPage title="Message types" crumbs="Settings">
      <div className="mb-4 max-w-[1000px] rounded-lg bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#166534] ring-1 ring-[#BBF7D0]">
        <b>Send a message</b> (request page, WhatsApp page, phone app) offers these ready texts. The sender picks the people, can edit the text, and every message waits in WhatsApp for approval. The request number is never shown.
      </div>
      <div className="max-w-[1000px]">
        <MessageTypes initial={JSON.parse(JSON.stringify(types))} builtin={[...BUILTIN_IDS]} groups={groups.filter((g: any) => g.active !== false).map((g: any) => ({ id: g.id, name: g.name }))} />
      </div>
      <div id="group-lines" className="mt-5 max-w-[1000px] scroll-mt-4">
        <GroupLines initial={JSON.parse(JSON.stringify(s.groupMessage?.lines ?? []))} />
      </div>
    </AdminPage>
  )
}
