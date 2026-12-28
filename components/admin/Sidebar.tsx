'use client'
import Link, { useLinkStatus } from 'next/link'
import { usePathname } from 'next/navigation'
import { Suspense, use, useEffect, useState } from 'react'
import { CalendarClock, Home, KanbanSquare, Users, UserRound, BarChart3, Mail, Bell, Settings, ChevronDown, LogOut, Smartphone, KeyRound, Menu, X, MapPinned, Receipt, Send, Package, Star, Zap, Wallet } from 'lucide-react'
import { cx } from '@/lib/format'
import { api } from '@/components/client/api'
import { OutboxBadge } from '@/components/client/WaReview'
import { useWarm } from '@/components/client/warm'
import type { Permission } from '@/lib/constants'

/** perms: what the signed-in user holds (custom role included) — computed on the server with permissionsFor() */
type NavUser = { name: string; initials: string; photoUrl?: string; roleLabel: string; perms: Permission[] }

type Perm = Permission | ((perms: Permission[]) => boolean)

const NAV: { href: string; label: string; icon: any; countKey?: string; perm?: Perm; glow?: boolean }[] = [
  { href: '/dashboard', label: 'Dashboard', icon: Home },
  { href: '/requests', label: 'Requests', icon: KanbanSquare, countKey: 'open', perm: 'requests.readAll' },
  { href: '/automation', label: 'Automation', icon: Zap, countKey: 'automation', perm: 'requests.manage', glow: true }, // visit reminders: many visits at once, templates — badge: visits with reminders running
  { href: '/schedules', label: 'Schedules', icon: CalendarClock, perm: 'requests.readAll' }, // repeating visits
  { href: '/live', label: 'Live map', icon: MapPinned, perm: 'requests.readAll' },
  { href: '/patients', label: 'Patients', icon: Users, perm: 'requests.readAll' },
  { href: '/staff', label: 'Staff', icon: UserRound, perm: 'users.read' },
  { href: '/reports', label: 'Reports', icon: BarChart3, perm: 'reports.view' },
  { href: '/dues', label: 'Due bills', icon: Wallet, countKey: 'dues', perm: (p) => p.includes('billing.invoice') || p.includes('reports.view') }, // visits that still owe money: check H360, mark paid
  { href: '/reviews', label: 'Reviews', icon: Star, countKey: 'reviews', perm: (p) => p.includes('reports.view') || p.includes('reviews.manage') }, // patient feedback: follow up, waiting, staff, public
  { href: '/claims', label: 'Claims', icon: Receipt, perm: 'approvals.decide' },
  // the Family Medicine store (stock, sizes & companies, H360 match) — badge: items low or out of stock
  { href: '/store', label: 'Store', icon: Package, countKey: 'store', perm: (p) => p.includes('requests.manage') || p.includes('store.manage') },
  { href: '/messages', label: 'Messages', icon: Mail, perm: (p) => p.includes('requests.readAll') && (p.includes('messages.send') || p.includes('reports.view')) },
  { href: '/outbox', label: 'WhatsApp', icon: Send, countKey: 'outbox', perm: 'messages.approve' }, // messages waiting for approval
  { href: '/notifications', label: 'Notifications', icon: Bell, countKey: 'unread' },
  { href: '/settings', label: 'Settings', icon: Settings },
]

const SETTINGS_HUB: Perm = (p) => p.includes('settings.manage') || p.includes('templates.manage')
const SETTINGS_SUB: { href: string; label: string; perm: Perm }[] = [
  { href: '/settings', label: 'General & integrations', perm: SETTINGS_HUB },
  { href: '/settings/designations', label: 'Designations & departments', perm: 'master.manage' },
  { href: '/settings/services', label: 'Service types', perm: 'requests.manage' },
  { href: '/settings/roles', label: 'Roles & permissions', perm: 'users.manage' },
  { href: '/settings/fleet', label: 'Fleet & drivers', perm: 'transport.manage' },
  { href: '/settings/zones', label: 'Zones, slots & rules', perm: 'requests.manage' },
  { href: '/settings/booking', label: 'Online booking', perm: 'requests.manage' },
  { href: '/settings/approvals', label: 'Approvals', perm: 'approvals.decide' },
  { href: '/settings/templates', label: 'Templates', perm: 'templates.manage' },
  { href: '/settings/report-templates', label: 'Report templates', perm: 'requests.manage' },
  { href: '/settings/checklists', label: 'Visit checklists', perm: 'requests.manage' },
  { href: '/settings/tubes', label: 'Sample tubes', perm: 'requests.manage' },
  { href: '/settings/ai', label: 'AI writing help', perm: 'settings.manage' },
  { href: '/settings/notifications', label: 'Notification rules', perm: SETTINGS_HUB },
  { href: '/settings/message-types', label: 'Message types', perm: SETTINGS_HUB },
  { href: '/settings/maps', label: 'Maps & API usage', perm: SETTINGS_HUB },
  { href: '/audit', label: 'Audit log', perm: 'audit.view' },
]

export function Sidebar({ user, counts }: { user: NavUser; counts: Promise<Record<string, number>> }) {
  const realPath = usePathname()
  // Optimistic: the clicked item lights up at once, before the next page has rendered
  const [clicked, setClicked] = useState<string | null>(null)
  useEffect(() => setClicked(null), [realPath])
  const path = clicked ?? realPath
  const [menu, setMenu] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  // load a page the moment the pointer is on its link — by the click it is ready
  const warm = useWarm()
  const intent = (href: string) => ({ onMouseEnter: () => warm(href), onFocus: () => warm(href), onTouchStart: () => warm(href) })
  // after the first page settles, quietly get the two most used pages ready too
  useEffect(() => {
    const go = () => ['/dashboard', '/requests'].filter((h) => h !== realPath).forEach(warm)
    const w = window as any
    const id = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 2500)
    return () => (w.cancelIdleCallback ? w.cancelIdleCallback(id) : clearTimeout(id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const inSettings = path.startsWith('/settings') || path.startsWith('/audit')
  const active = (href: string) => (href === '/settings' ? inSettings : path === href || path.startsWith(href + '/'))
  const allowed = (perm?: Perm) => !perm || (typeof perm === 'function' ? perm(user.perms) : user.perms.includes(perm))
  const settingsSub = SETTINGS_SUB.filter((s) => allowed(s.perm))
  // Settings shows when any settings page is open to the user; it links to the first one they can use
  const nav = NAV.filter((n) => (n.href === '/settings' ? settingsSub.length > 0 : allowed(n.perm))).map((n) => (n.href === '/settings' ? { ...n, href: settingsSub[0].href } : n))

  const body = (
    // drawn straight on the shell's navy gradient (app/(admin)/layout.tsx); the phone drawer brings its own
    <div className="hc-x flex h-full w-[218px] flex-none flex-col px-2.5 pb-2.5 pt-3.5 text-white lg:pb-3.5">
      <Link href="/dashboard" className="flex items-center px-2 pb-0.5">
        {/* the colour logo is drawn in white straight on the navy sidebar — no white box */}
        <img src="/logo.svg" alt="Unico Hospitals" className="block h-[38px] brightness-0 invert" />
      </Link>
      <nav className="no-scrollbar mt-3 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {nav.map((n) => {
          const on = n.label === 'Settings' ? inSettings : active(n.href)
          return (
            <div key={n.href}>
              <Link
                href={n.href}
                {...intent(n.href)}
                onClick={() => (setMobileOpen(false), setClicked(n.href))}
                className={cx(
                  'flex min-h-[34px] items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium transition-colors',
                  on ? 'bg-[#1553B7] text-white shadow-[0_3px_9px_rgba(2,12,40,0.40)]' : 'text-white/85 hover:bg-white/[.08] hover:text-white',
                )}
              >
                {n.glow ? (
                  <span className="hc-glow-icon flex size-[19px] flex-none items-center justify-center">
                    <n.icon size={17} className="relative text-[#FDE68A]" fill="currentColor" strokeWidth={1.5} />
                  </span>
                ) : (
                  <n.icon size={19} strokeWidth={2} className="flex-none" />
                )}
                <span className="min-w-0 flex-1 truncate">{n.glow ? <span className="hc-glow-text font-semibold">{n.label}</span> : n.label}</span>
                <Pending />
                {n.countKey === 'outbox' ? (
                  <OutboxBadge />
                ) : n.countKey && (
                  <Suspense fallback={null}>
                    <Count counts={counts} k={n.countKey} />
                  </Suspense>
                )}
              </Link>
              {n.label === 'Settings' && inSettings && (
                <div className="my-1 ml-[21px] flex flex-col gap-px border-l border-white/20 pl-2.5">
                  {settingsSub.map((s) => (
                    <Link
                      key={s.href}
                      href={s.href}
                      {...intent(s.href)}
                      onClick={() => (setMobileOpen(false), setClicked(s.href))}
                      className={cx('flex items-center rounded-[8px] px-2 py-1 text-[13px] transition-colors', path === s.href ? 'bg-white/[.16] font-bold text-white' : 'text-white/75 hover:text-white')}
                    >
                      {s.label}
                      <Pending />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>
      {/* the hospital, only where the screen is tall enough to keep the whole menu in view */}
      <img src="/shell/hospital.png" alt="" aria-hidden className="pointer-events-none -mx-2.5 mt-1 hidden w-[218px] max-w-none flex-none [mask-image:linear-gradient(180deg,transparent_0%,#000_38%)] [@media(min-height:880px)]:lg:block" />
      <div className="relative mt-2 flex-none">
        <button onClick={() => setMenu((m) => !m)} className="flex min-h-[50px] w-full items-center gap-2.5 rounded-[13px] bg-[#0E2B5E] px-2 py-1.5 text-left shadow-[0_4px_14px_rgba(2,10,32,0.45)] ring-1 ring-white/10" aria-expanded={menu}>
          <span className="relative flex-none">
            <span className="relative flex size-9 items-center justify-center overflow-hidden rounded-full bg-[#C3DFFC] text-[13px] font-extrabold text-[#0A5BC4]">
              {user.initials}
              {user.photoUrl && <img src={user.photoUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />}
            </span>
            <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-[#0E2B5E] bg-[#2BD576]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-bold text-white">{user.name}</span>
            <span className="block truncate text-[12.5px] text-white/75">{user.roleLabel}</span>
          </span>
          <ChevronDown size={15} strokeWidth={2.6} className={cx('flex-none text-white/80 transition-transform', menu && 'rotate-180')} />
        </button>
        {menu && (
          <div className="absolute bottom-[calc(100%+6px)] left-0 right-0 overflow-hidden rounded-[12px] bg-white py-1 text-[13.5px] font-medium text-[#14284F] shadow-xl">
            <Link href="/m" className="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-[#EEF4FD]">
              <Smartphone size={17} /> Open field app
            </Link>
            <Link href="/account" className="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-[#EEF4FD]">
              <KeyRound size={17} /> Account & password
            </Link>
            <button
              onClick={async () => {
                await api('/auth/logout', { body: {} }).catch(() => {})
                window.location.href = '/login'
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[#B30F1D] hover:bg-[#FDE8EA]"
            >
              <LogOut size={17} /> Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <>
      <div className="relative hidden h-dvh lg:block">{body}</div>
      <button onClick={() => setMobileOpen(true)} className="fixed left-3 top-2.5 z-40 flex size-10 items-center justify-center rounded-full bg-[#081F49] text-white shadow lg:hidden" aria-label="Menu">
        <Menu size={21} />
      </button>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="hc-shell-bg h-full">{body}</div>
          <button className="flex-1 bg-slate-900/40" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X className="ml-3 mt-3 text-white" />
          </button>
        </div>
      )}
    </>
  )
}

/** Badge that appears once the layout's count query resolves (the nav itself never waits for it). */
function Count({ counts, k }: { counts: Promise<Record<string, number>>; k: string }) {
  const count = use(counts)[k] ?? 0
  if (count <= 0) return null
  // round badges as in the design: red for things waiting, green for reminders that are running
  return (
    <span className={cx('flex h-[19px] min-w-[19px] flex-none items-center justify-center rounded-full px-1.5 text-[11.5px] font-bold text-white', k === 'automation' ? 'bg-[#16A34A]' : k === 'open' ? 'bg-white/20' : 'bg-[#E3061F]')} title={k === 'automation' ? 'Visits with reminders running' : undefined}>
      {count}
    </span>
  )
}

/** Spinner inside the clicked link until the next page starts rendering — instant feedback on slow networks. */
function Pending() {
  const { pending } = useLinkStatus()
  return <span aria-hidden className={cx('ml-auto size-3 flex-none rounded-full border-2 border-white/30 border-t-white transition-opacity', pending ? 'animate-spin opacity-100' : 'opacity-0')} />
}
