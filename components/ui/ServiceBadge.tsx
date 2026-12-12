// Cartoon badge of the kind of visit (lib/service-badges.ts) — board cards, the requests table and the request page.
// Server-safe. Two kinds at most are drawn (overlapping), with "+n" for more.
import { badgesFor } from '@/lib/service-badges'
import { cx } from '@/lib/format'

type Svc = { code?: string | null; name?: string | null }
const PX = { sm: 26, md: 42, lg: 84 } as const

export function ServiceBadges({ services, size = 'md', label = false, className }: { services: Svc[] | null | undefined; size?: keyof typeof PX; label?: boolean; className?: string }) {
  const all = badgesFor(services)
  if (!all.length) return null
  const shown = all.slice(0, 2)
  const more = all.length - shown.length
  const px = PX[size]
  const ring = size === 'lg' ? 4 : size === 'md' ? 2.5 : 1.5
  const title = all.map((b) => b.names.join(', ') || b.label).join(' · ')
  return (
    <div className={cx('flex flex-none flex-col items-center', className)} title={title}>
      <div className="flex items-center">
        {shown.map((b, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={b.key}
            src={b.src}
            alt={b.label}
            width={px}
            height={px}
            loading="lazy"
            draggable={false}
            className="flex-none rounded-full bg-white object-cover"
            style={{ width: px, height: px, marginLeft: i ? -Math.round(px * 0.32) : 0, boxShadow: `0 0 0 ${ring}px #fff, 0 0 0 ${ring + 1}px ${b.ring}55, 0 2px 6px rgba(15,23,42,.14)`, zIndex: shown.length - i }}
          />
        ))}
        {more > 0 && (
          <span className="-ml-2 flex flex-none items-center justify-center rounded-full bg-slate-700 font-bold text-white ring-2 ring-white" style={{ width: Math.round(px * 0.5), height: Math.round(px * 0.5), fontSize: Math.max(9, Math.round(px * 0.2)) }}>
            +{more}
          </span>
        )}
      </div>
      {label && (
        <div className="mt-2 max-w-[150px] text-center text-[11.5px] font-semibold leading-[14px] text-slate-600">
          {shown.map((b) => b.label).join(' + ')}
          {more > 0 ? ` +${more}` : ''}
        </div>
      )}
    </div>
  )
}
