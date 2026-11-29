import { requireWebUser } from '@/lib/auth'
import { sidebarCounts } from '@/lib/counts'
import { unreadCount } from '@/lib/unread'
import { ROLE_LABEL, permissionsFor } from '@/lib/constants'
import { Sidebar } from '@/components/admin/Sidebar'
import { WaReviewProvider } from '@/components/client/WaReview'
import { RouteFreshness } from '@/components/admin/RouteFreshness'
import { can } from '@/lib/constants'
import { getSettings } from '@/lib/settings'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireWebUser()
  // Not awaited: the sidebar and page render straight away and the two badges stream in when the counts arrive.
  // the shared badges are cached 20 s (lib/counts.ts); the unread count is the user's own
  const counts = Promise.all([sidebarCounts(), unreadCount(user.id)]).then(([c, unread]) => ({ open: c.open, store: c.store, unread }))
  // admins approve every WhatsApp: the "Review & send" window opens after any click that created messages
  const review = can(user, 'messages.approve') && (await getSettings()).whatsapp.approval !== 'OFF'
  return (
    <div className="flex h-dvh overflow-hidden bg-page">
      <RouteFreshness />
      <Sidebar user={{ name: user.name, initials: user.initials, photoUrl: user.photoUrl, perms: permissionsFor(user), roleLabel: user.designation ?? ROLE_LABEL[user.role] }} counts={counts} />
      {children}
      {/* the WhatsApp dock: a right sidebar on wide screens */}
      {review && <WaReviewProvider />}
    </div>
  )
}
