import Link from 'next/link'
import { Suspense, type ReactNode } from 'react'
import { Bell, Plus } from 'lucide-react'
import { HeaderSearch } from './HeaderSearch'
import { AiUsageChip } from '@/components/client/AiUsageChip'
import { getUser } from '@/lib/auth'
import { unreadCount } from '@/lib/unread'
import { can } from '@/lib/constants'
import { UnreadBadge } from '@/components/client'
import { WaDockButton } from '@/components/client/WaReview'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

/**
 * Web admin page frame: 64px top bar (title, crumbs, global search, + New request, bell, avatar)
 * followed by the scrolling content area (padding 24px 32px). Use inside app/(admin)/.
 */
export async function AdminPage({
  title,
  crumbs,
  actions,
  children,
  pad = true,
  className,
  wrap = false,
}: {
  /** the title may take a second line inside the top bar (the bar grows) instead of cutting anything off */
  wrap?: boolean
  title: ReactNode
  crumbs?: ReactNode
  actions?: ReactNode
  children: ReactNode
  pad?: boolean
  className?: string
}) {
  const user = (await getUser())!
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className={cx('flex flex-none items-center gap-4 border-b border-slate-200 bg-white pl-16 pr-4 lg:px-8', wrap ? 'min-h-16 py-2' : 'h-16')}>
        <div className="min-w-0 flex-1">
          {crumbs && <div className="truncate text-[12px] text-slate-500">{crumbs}</div>}
          <h1 className={cx('text-xl font-bold tracking-[-.01em]', !wrap && 'truncate')}>{title}</h1>
        </div>
        {actions}
        {/* live AI use (tokens · cost) for people who may use AI */}
        {can(user, 'ai.use') && <AiUsageChip canManage={can(user, 'settings.manage')} />}
        {/* only the icon; opens over the bar when clicked (or "/") so the page header keeps its room */}
        <HeaderSearch />
        {can(user, 'requests.create') && (
          <Link href="/requests/new" className={btnClass('p', 'md', 'hidden sm:inline-flex')}>
            {/* a wrapping title gets the room: only the + below 1900 px */}
            <Plus size={16} /> <span className={cx(wrap && 'hidden min-[1900px]:inline')}>New request</span>
          </Link>
        )}
        {can(user, 'messages.approve') && (
          <WaDockButton />
        )}
        <Link href="/notifications" className="relative flex size-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700" aria-label="Notifications">
          <Bell size={18} />
          <Suspense fallback={null}>
            <Unread userId={user.id} />
          </Suspense>
        </Link>
        <Link href="/account" className="relative hidden size-10 flex-none items-center justify-center overflow-hidden rounded-full bg-teal text-[13px] font-bold text-white sm:flex" title={user.name}>
          {user.initials}
          {user.photoUrl && <img src={user.photoUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />}
        </Link>
      </header>
      <main className={cx('hc-enter min-h-0 flex-1 overflow-y-auto', pad && 'px-4 py-6 lg:px-8', className)}>{children}</main>
    </div>
  )
}

/** Streams in after the frame has rendered (same cached count the sidebar uses). */
async function Unread({ userId }: { userId: string }) {
  return <UnreadBadge initial={await unreadCount(userId)} className="absolute -right-1.5 -top-1.5" />
}
