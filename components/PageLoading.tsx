import { UnicoLoader } from './UnicoLoader'

/** Shared streaming fallback; contains no patient or account data. Shown the instant a navigation starts: the animated
 *  Unico mark (it fades in after 150 ms, so a fast page never flashes it) over a faint outline of the page. */
export function PageLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="hc-enter relative w-full flex-1 p-5 md:p-8">
      <span className="sr-only">Loading page…</span>
      <div aria-hidden="true" className="space-y-5 opacity-50">
        <div className="hc-skeleton h-7 w-40 rounded" />
        <div className="grid grid-cols-2 gap-3">
          <div className="hc-skeleton h-24 rounded-xl" />
          <div className="hc-skeleton h-24 rounded-xl" />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="hc-skeleton h-24 rounded-xl" style={{ animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-start justify-center pt-[18vh]">
        <div className="rounded-3xl bg-white/85 px-10 py-7 shadow-[0_12px_40px_rgba(12,27,63,.12)] ring-1 ring-[#DDE5F0] backdrop-blur-sm">
          <UnicoLoader size={58} />
        </div>
      </div>
    </div>
  )
}
