'use client'
// Link tabs that answer the click at once: the pressed tab lights up immediately and shows a small spinner while
// its content is on the way, and a tab is fetched the moment the pointer rests on it (so it is ready by the click).
import Link, { useLinkStatus } from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '@/lib/format'

export type TabItem = { key: string; label: ReactNode; href: string; count?: number; icon?: ReactNode }

export function TabBar({ items, active, className, look = 'line' }: { items: TabItem[]; active: string; className?: string; look?: 'line' | 'pill' }) {
  const router = useRouter()
  const [clicked, setClicked] = useState<string | null>(null)
  useEffect(() => setClicked(null), [active])
  const cur = clicked ?? active
  const warmed = useRef(new Map<string, number>())
  const warm = (href: string) => {
    const t = warmed.current.get(href)
    if (t && Date.now() - t < 20_000) return
    warmed.current.set(href, Date.now())
    try {
      router.prefetch(href)
    } catch {}
  }
  const pill = look === 'pill'
  return (
    <div
      className={cx(
        'no-scrollbar flex',
        // pill look: a white, tight bar. It never cuts a tab off: from tablet width the tabs wrap onto a second line,
        // on a phone the bar scrolls sideways
        pill ? 'hc-x gap-0.5 overflow-x-auto rounded-[12px] bg-white p-[3px] shadow-[0_2px_8px_rgba(40,90,160,0.12)] ring-1 ring-[#DCE8F8] sm:flex-wrap sm:overflow-visible' : 'gap-1 overflow-x-auto border-b border-slate-200',
        className,
      )}
    >
      {items.map((t) => {
        const on = t.key === cur
        return (
          <Link
            key={t.key}
            href={t.href}
            scroll={false}
            onMouseEnter={() => warm(t.href)}
            onFocus={() => warm(t.href)}
            onTouchStart={() => warm(t.href)}
            onClick={() => setClicked(t.key)}
            aria-current={on ? 'page' : undefined}
            className={
              pill
                ? cx('flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-[13px] font-semibold transition-colors', on ? 'bg-[#0561D2] text-white shadow-[0_2px_6px_rgba(5,97,210,0.28)]' : 'text-[#14284F] hover:bg-[#EAF2FE]')
                : cx('-mb-px flex h-10 items-center gap-1.5 whitespace-nowrap px-3.5 text-sm font-semibold', on ? 'border-b-2 border-primary text-primary-700' : 'text-slate-500 hover:text-slate-700')
            }
          >
            {t.icon && <span className={cx('flex flex-none', pill && !on && 'text-[#0A5BC4]')}>{t.icon}</span>}
            {t.label}
            {t.count != null && (
              <span className={cx('rounded-full px-1.5 text-[11px] font-bold', pill ? (on ? 'bg-white/25 text-white' : 'bg-[#C6DFFC] text-[#0A4FB0]') : 'bg-slate-100 text-slate-600')}>{t.count}</span>
            )}
            <Busy light={pill && on} />
          </Link>
        )
      })}
    </div>
  )
}

/** spinner inside the pressed tab until its content starts to show (takes no room otherwise) */
function Busy({ light }: { light: boolean }) {
  const { pending } = useLinkStatus()
  if (!pending) return null
  return <span aria-hidden className={cx('size-3 flex-none animate-spin rounded-full border-2', light ? 'border-white/40 border-t-white' : 'border-slate-300 border-t-primary')} />
}
