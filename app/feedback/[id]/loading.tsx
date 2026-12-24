// Painted at once while the feedback page reads the visit (cold start, slow mobile network): the same layout as
// components/comms/FeedbackScreen.tsx with grey placeholders, so the page never opens blank.
export default function Loading() {
  return (
    <div className="h-dvh overflow-hidden bg-white sm:h-auto sm:min-h-dvh sm:bg-gradient-to-b sm:from-primary-50 sm:via-page sm:to-page sm:px-4 sm:py-10" aria-busy="true" aria-label="লোড হচ্ছে">
      <div className="flex h-full flex-col bg-white sm:mx-auto sm:h-auto sm:max-w-[440px] sm:overflow-hidden sm:rounded-[22px] sm:shadow-[0_12px_40px_rgba(15,23,42,0.10)] sm:ring-1 sm:ring-slate-200/60">
        <div className="flex h-[54px] flex-none items-center justify-between px-5 sm:h-[64px] sm:px-6">
          <img src="/logo.svg" alt="Unico Hospitals" width={110} height={36} className="h-8 w-auto sm:h-9" />
          <span className="hc-skeleton h-9 w-[92px] rounded-full" />
        </div>
        <div className="flex-none bg-gradient-to-br from-primary to-[#0B6E9E] px-5 pb-5 pt-4 sm:px-6 sm:pb-6 sm:pt-5">
          <div className="h-4 w-28 rounded bg-white/30" />
          <div className="mt-2.5 h-6 w-44 rounded bg-white/35" />
          <div className="mt-3 h-4 w-64 rounded bg-white/25" />
        </div>
        <div className="min-h-0 flex-1 px-5 pt-5 sm:flex-none sm:px-6">
          <div className="hc-skeleton mx-auto h-3.5 w-40 rounded" />
          <div className="mt-4 flex justify-center gap-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="hc-skeleton size-10 rounded-full" />
            ))}
          </div>
          <div className="hc-skeleton mt-8 h-3.5 w-36 rounded" />
          <div className="hc-skeleton mt-2 h-[84px] w-full rounded-xl" />
        </div>
        <div className="flex-none border-t border-slate-100 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 sm:border-0 sm:px-6 sm:pb-7">
          <div className="h-[52px] w-full rounded-xl bg-primary/40" />
        </div>
      </div>
    </div>
  )
}
