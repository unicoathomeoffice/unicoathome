'use client'
// Top bar search: only the icon until clicked (or "/" is pressed), then it opens over the bar — so the page header
// (request countdowns, car pick-up timer) keeps its room. Enter searches; Esc or clicking away closes it when empty.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, X } from 'lucide-react'
import { cx } from '@/lib/format'

export function HeaderSearch() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])
  // "/" opens it from anywhere on the page (not while typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      e.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const close = () => {
    setOpen(false)
    setQ('')
  }

  return (
    <div className="relative flex-none">
      <button type="button" onClick={() => setOpen(true)} className={cx('flex size-[38px] items-center justify-center rounded-full bg-white text-[#33476B] ring-1 ring-[#DDE5F0] hover:bg-[#F7F9FC] hover:text-[#0C1B3F]', open && 'invisible')} aria-label="Search" title="Search phone, UHID or request no ( / )">
        <Search size={18} />
      </button>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const v = q.trim()
            if (!v) return
            router.push(`/search?q=${encodeURIComponent(v)}`)
            close()
          }}
          className="absolute right-0 top-0 z-40 flex h-[38px] w-[min(360px,calc(100vw-96px))] items-center gap-2 rounded-full border border-[#0561D2] bg-white px-4 text-sm shadow-[0_8px_24px_rgba(15,23,42,.12)]"
        >
          <Search size={18} className="flex-none text-slate-500" />
          <input
            ref={input}
            name="q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && close()}
            onBlur={() => !q.trim() && close()}
            placeholder="Search phone, UHID or request no"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-400"
          />
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={close} className="flex size-6 flex-none items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close search">
            <X size={15} />
          </button>
        </form>
      )}
    </div>
  )
}
