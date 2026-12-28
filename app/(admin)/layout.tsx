import { requireWebUser } from '@/lib/auth'
import { sidebarCounts } from '@/lib/counts'
import { unreadCount } from '@/lib/unread'
import { ROLE_LABEL, permissionsFor } from '@/lib/constants'
import { Sidebar } from '@/components/admin/Sidebar'
import { WaReviewProvider } from '@/components/client/WaReview'
import { RouteFreshness } from '@/components/admin/RouteFreshness'
import { can } from '@/lib/constants'
import { getSettings } from '@/lib/settings'
import { AiProvider } from '@/components/client/AiAssist'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireWebUser()
  // Not awaited: the sidebar and page render straight away and the two badges stream in when the counts arrive.
  // the shared badges are cached 20 s (lib/counts.ts); the unread count is the user's own
  const counts = Promise.all([sidebarCounts(), unreadCount(user.id)]).then(([c, unread]) => ({ open: c.open, store: c.store, reviews: c.reviews, automation: c.automation, dues: c.dues, unread }))
  // admins approve every WhatsApp: the "Review & send" window opens after any click that created messages
  const settings = await getSettings()
  const review = can(user, 'messages.approve') && settings.whatsapp.approval !== 'OFF'
  // AI writing help on text boxes: only for roles with 'ai.use', and only when it is switched on (Settings → AI)
  const ai = { enabled: can(user, 'ai.use') && settings.ai.enabled !== false, prices: { input: settings.ai.prices.input, output: settings.ai.prices.output }, bdtPerUsd: settings.ai.bdtPerUsd, off: settings.ai.off ?? [], canManage: can(user, 'settings.manage') }
  return (
    <AiProvider value={ai}>
    <div className="hc-shell-bg relative flex h-dvh overflow-hidden">
      {/* the waves along the bottom edge, behind the sidebar and under the page panel */}
      <svg aria-hidden viewBox="0 0 1672 90" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 left-0 hidden h-[54px] w-full lg:block">
        <path d="M0 58C70 30 130 42 230 60C330 78 420 20 560 40C700 60 760 90 900 60L1672 0V90H0Z" fill="#123A78" />
        <path d="M0 58C70 30 130 42 230 60C300 74 350 66 400 58L460 90H0Z" fill="#1A4F96" />
        <path d="M560 90C760 50 1000 30 1672 26V90Z" fill="#0F3168" />
      </svg>
      <RouteFreshness />
      <Sidebar user={{ name: user.name, initials: user.initials, photoUrl: user.photoUrl, perms: permissionsFor(user), roleLabel: user.designation ?? ROLE_LABEL[user.role] }} counts={counts} />
      {children}
      {/* the WhatsApp dock: a right sidebar on wide screens */}
      {review && <WaReviewProvider />}
    </div>
    </AiProvider>
  )
}
