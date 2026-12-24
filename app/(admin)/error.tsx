'use client' // error boundaries must be client components
import Link from 'next/link'
import { useEffect } from 'react'
import { TriangleAlert } from 'lucide-react'

/** Shown inside the admin frame when a page fails while loading: a readable card on the light panel, with "Try again". */
export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])
  return (
    <div className="hc-panel relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-4 lg:mb-3.5 lg:rounded-l-[24px]">
      <div className="hc-x mx-auto mt-24 w-full max-w-[460px] rounded-[13px] bg-[#F8FBFF] px-6 py-8 text-center shadow-[0_5px_16px_rgba(40,90,160,0.16)]">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#FDE8EA] text-[#B30F1D]">
          <TriangleAlert size={26} />
        </span>
        <h2 className="mt-3 text-[18px] font-bold">This page could not be loaded</h2>
        <p className="mt-1.5 text-[13.5px] leading-[20px] text-[#48608A]">Something went wrong while opening it. Your data is safe. Try again, and tell the admin if it keeps happening.</p>
        {error?.digest && <p className="mt-2 text-[12px] text-[#7C8DAA]">Reference: {error.digest}</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => retry()} className="inline-flex h-10 items-center rounded-full bg-[#0561D2] px-5 text-[14px] font-bold text-white hover:bg-[#0A4FB0]">
            Try again
          </button>
          <Link href="/dashboard" className="inline-flex h-10 items-center rounded-full border border-[#C9DCF6] bg-[#EAF2FE] px-5 text-[14px] font-bold text-[#14284F] hover:bg-[#DCE9FC]">
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  )
}
