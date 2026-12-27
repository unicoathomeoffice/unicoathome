import Link from 'next/link'
import { Suspense, type ReactNode } from 'react'
import { Bell, ChevronDown, Plus } from 'lucide-react'
import { HeaderSearch } from './HeaderSearch'
import { AiUsageChip } from '@/components/client/AiUsageChip'
import { getUser, type SessionUser } from '@/lib/auth'
import { unreadCount } from '@/lib/unread'
import { ROLE_LABEL, can } from '@/lib/constants'
import { UnreadBadge } from '@/components/client'
import { WaDockButton } from '@/components/client/WaReview'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

/**
 * Web admin page frame: the light, rounded page panel with a 58px header (title, crumbs, global search,
 * + New request, bell, who is signed in) followed by the scrolling content area. Use inside app/(admin)/.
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
    <AdminFrame user={user} title={title} crumbs={crumbs} actions={actions} pad={pad} className={className} wrap={wrap}>
      {children}
    </AdminFrame>
  )
}

/** The frame itself, for a known user (AdminPage looks the signed-in one up). */
export function AdminFrame({
  user,
  title,
  crumbs,
  actions,
  children,
  pad = true,
  className,
  wrap = false,
}: {
  user: SessionUser
  wrap?: boolean
  title: ReactNode
  crumbs?: ReactNode
  actions?: ReactNode
  children: ReactNode
  pad?: boolean
  className?: string
}) {
  const roleLabel = user.designation ?? ROLE_LABEL[user.role]
  return (
    // the page panel: light, rounded on the sidebar's side, the waves showing under it
    <div className="hc-panel relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:mb-3.5 lg:rounded-l-[24px]">
      <header className={cx('hc-x relative flex flex-none items-center gap-2.5 pl-16 pr-3 lg:pl-[18px] lg:pr-3.5', wrap ? 'min-h-[58px] flex-wrap py-1.5' : 'h-[58px]')}>
        <div className="min-w-0 flex-1">
          {crumbs && <div className="truncate text-[12px] font-medium leading-[15px] text-[#48608A]">{crumbs}</div>}
          <h1 className={cx('text-[20px] font-extrabold leading-tight', !wrap && 'truncate')}>{title}</h1>
        </div>
        {actions}
        {/* live AI use (tokens · cost) for people who may use AI */}
        {can(user, 'ai.use') && <AiUsageChip canManage={can(user, 'settings.manage')} />}
        {/* only the icon; opens over the bar when clicked (or "/") so the page header keeps its room */}
        <HeaderSearch />
        {can(user, 'requests.create') && (
          <Link href="/requests/new" className="hidden h-9 flex-none items-center gap-1.5 rounded-full bg-[#0561D2] px-3.5 text-[13.5px] font-semibold text-white hover:bg-[#0A4FB0] sm:inline-flex">
            {/* a wrapping title gets the room: only the + below 1900 px */}
            <Plus size={16} strokeWidth={2.6} /> <span className={cx(wrap && 'hidden min-[1900px]:inline')}>New request</span>
          </Link>
        )}
        {can(user, 'messages.approve') && <WaDockButton className="!size-[38px] !rounded-full !border-0 bg-white !text-[#33476B] ring-1 ring-[#DDE5F0]" />}
        <Link href="/notifications" className="relative flex size-[38px] flex-none items-center justify-center rounded-full bg-white text-[#33476B] ring-1 ring-[#DDE5F0] hover:bg-[#F7F9FC] hover:text-[#0C1B3F]" aria-label="Notifications">
          <Bell size={19} strokeWidth={2.2} />
          <Suspense fallback={null}>
            <Unread userId={user.id} />
          </Suspense>
        </Link>
        <span className="hidden h-6 w-px flex-none bg-[#D3DCEA] sm:block" aria-hidden />
        {/* who is signed in: the full pill on wide screens, the photo alone below */}
        <Link href="/account" className={cx('hidden min-h-[44px] flex-none items-center gap-2 rounded-[12px] bg-white py-1 pl-1.5 pr-3 ring-1 ring-[#DDE5F0] hover:bg-[#F7F9FC]', wrap ? 'min-[1800px]:flex' : '2xl:flex')} title="Account & password">
          <span className="relative flex size-9 flex-none items-center justify-center overflow-hidden rounded-full bg-[#E4ECF8] text-[13px] font-bold text-[#1B4E9B]">
            {user.initials}
            {user.photoUrl && <img src={user.photoUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />}
          </span>
          <span className="min-w-0">
            <span className="block max-w-[170px] truncate text-[13.5px] font-bold leading-[17px]">{user.name}</span>
            <span className="flex items-center gap-1.5 text-[12.5px] font-medium leading-[16px] text-[#48608A]">
              <span className="max-w-[160px] truncate">{roleLabel}</span>
              <ChevronDown size={13} strokeWidth={3} className="flex-none text-[#14408A]" />
            </span>
          </span>
        </Link>
        <Link href="/account" className={cx('relative hidden size-[38px] flex-none items-center justify-center overflow-hidden rounded-full bg-[#E4ECF8] text-[13px] font-bold text-[#1B4E9B] sm:flex', wrap ? 'min-[1800px]:hidden' : '2xl:hidden')} title={user.name}>
          {user.initials}
          {user.photoUrl && <img src={user.photoUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />}
        </Link>
      </header>
      <main className={cx('hc-enter relative min-h-0 flex-1 overflow-y-auto', pad && 'px-4 pb-5 pt-1.5 lg:pl-[18px] lg:pr-3.5', className)}>{children}</main>
    </div>
  )
}

/** Streams in after the frame has rendered (same cached count the sidebar uses). */
async function Unread({ userId }: { userId: string }) {
  return <UnreadBadge initial={await unreadCount(userId)} className="absolute -right-1.5 -top-1.5" />
}
