import Link from 'next/link'
import { SearchX } from 'lucide-react'
import { AdminPage } from '@/components/admin/AdminPage'

/** Shown inside the admin frame when a page calls notFound(): a visit that was deleted, a wrong link, no access. */
export default function AdminNotFound() {
  return (
    <AdminPage title="Not here any more">
      <div className="hc-x mx-auto mt-10 max-w-[460px] rounded-[13px] bg-[#F8FBFF] px-6 py-8 text-center shadow-[0_5px_16px_rgba(40,90,160,0.16)]">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#D2E5FD] text-[#0A5BC4]">
          <SearchX size={26} />
        </span>
        <h2 className="mt-3 text-[18px] font-bold">This page is not here</h2>
        <p className="mt-1.5 text-[13.5px] leading-[20px] text-[#48608A]">The visit, patient or page you opened does not exist any more. It may have been deleted, or the link is not complete.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link href="/requests" className="inline-flex h-10 items-center rounded-full bg-[#0561D2] px-5 text-[14px] font-bold text-white hover:bg-[#0A4FB0]">
            Go to Requests
          </Link>
          <Link href="/dashboard" className="inline-flex h-10 items-center rounded-full border border-[#C9DCF6] bg-[#EAF2FE] px-5 text-[14px] font-bold text-[#14284F] hover:bg-[#DCE9FC]">
            Dashboard
          </Link>
        </div>
      </div>
    </AdminPage>
  )
}
