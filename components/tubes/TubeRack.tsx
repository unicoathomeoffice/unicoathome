// The tubes a sample visit needs, drawn as coloured tubes in the order of draw, each with its tests (lib/tubes.ts).
// Server-safe: the request page card, the phone app visit, the printed slip and the Settings preview.
import type { Tube, TubeNeed } from '@/lib/tubes'
import { cx } from '@/lib/format'

/** One tube / bottle / container / swab, cap in its colour. `h` = drawn height in px. */
export function TubeIcon({ tube, h = 96, done = false }: { tube: Pick<Tube, 'cap' | 'band' | 'shape' | 'key'>; h?: number; done?: boolean }) {
  const blood = tube.shape === 'tube' || tube.shape === 'bottle'
  const fill = tube.key.startsWith('urine') ? '#FDE68A' : tube.key === 'stool' ? '#D6B38A' : tube.key === 'sputum' ? '#E2E8F0' : blood ? '#B91C1C' : '#E2E8F0'
  const stroke = '#475569'
  if (tube.shape === 'container')
    return (
      <svg width={h * 0.62} height={h * 0.62} viewBox="0 0 60 60" aria-hidden>
        <rect x="8" y="6" width="44" height="12" rx="3" fill={tube.cap} stroke={stroke} strokeWidth="1.5" />
        <rect x="11" y="18" width="38" height="36" rx="5" fill="#F8FAFC" stroke={stroke} strokeWidth="1.5" />
        <rect x="12.5" y="34" width="35" height="18.5" rx="4" fill={fill} opacity=".85" />
        <rect x="16" y="23" width="28" height="9" rx="1.5" fill="#fff" stroke="#CBD5E1" strokeWidth="1" />
        {done && <path d="M20 44l7 6 13-14" fill="none" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    )
  if (tube.shape === 'swab')
    return (
      <svg width={h * 0.3} height={h} viewBox="0 0 30 100" aria-hidden>
        <rect x="9" y="2" width="12" height="16" rx="3" fill={tube.cap} stroke={stroke} strokeWidth="1.5" />
        <rect x="10" y="18" width="10" height="70" rx="5" fill="#F8FAFC" stroke={stroke} strokeWidth="1.5" />
        <line x1="15" y1="20" x2="15" y2="74" stroke="#94A3B8" strokeWidth="2" />
        <ellipse cx="15" cy="78" rx="3.5" ry="6" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1.2" />
        {done && <path d="M6 60l6 6 12-14" fill="none" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    )
  if (tube.shape === 'bottle')
    return (
      <svg width={h * 0.5} height={h} viewBox="0 0 50 100" aria-hidden>
        <rect x="16" y="2" width="18" height="12" rx="3" fill={tube.cap} stroke={stroke} strokeWidth="1.5" />
        <path d="M18 14h14v10l8 8v58a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6V32l8-8z" fill="#F8FAFC" stroke={stroke} strokeWidth="1.5" />
        <path d="M11.5 62h27v28a4.5 4.5 0 0 1-4.5 4.5H16a4.5 4.5 0 0 1-4.5-4.5z" fill={tube.band ?? fill} opacity=".75" />
        <rect x="14" y="38" width="22" height="18" rx="1.5" fill="#fff" stroke="#CBD5E1" strokeWidth="1" />
        {done && <path d="M13 72l8 8 16-18" fill="none" stroke="#16A34A" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    )
  return (
    <svg width={h * 0.32} height={h} viewBox="0 0 32 100" aria-hidden>
      {/* cap with ridges */}
      <rect x="4" y="2" width="24" height="18" rx="3.5" fill={tube.cap} stroke={stroke} strokeWidth="1.5" />
      <path d="M8 6v10M12 6v10M16 6v10M20 6v10M24 6v10" stroke="#000" strokeOpacity=".15" strokeWidth="1.4" />
      {tube.band && <rect x="4" y="15" width="24" height="5" fill={tube.band} />}
      {/* glass */}
      <path d="M6 20h20v66a10 10 0 0 1-20 0z" fill="#F8FAFC" stroke={stroke} strokeWidth="1.5" />
      <path d="M7.2 58h17.6v28a8.8 8.8 0 0 1-17.6 0z" fill={fill} opacity=".85" />
      <rect x="7.5" y="27" width="17" height="24" rx="1.5" fill="#fff" stroke="#CBD5E1" strokeWidth="1" />
      <line x1="10" y1="33" x2="22" y2="33" stroke="#CBD5E1" strokeWidth="1.2" />
      <line x1="10" y1="38" x2="22" y2="38" stroke="#CBD5E1" strokeWidth="1.2" />
      <line x1="10" y1="43" x2="18" y2="43" stroke="#CBD5E1" strokeWidth="1.2" />
      {done && <path d="M5 70l7 7 15-17" fill="none" stroke="#16A34A" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

/** The rack: tubes in the order of draw with name, ×count, additive and the tests in each; "ask the lab" for the rest. */
export function TubeRack({ needs, unknown = [], size = 'md', done, showNotes = true }: { needs: TubeNeed[]; unknown?: string[]; size?: 'sm' | 'md' | 'print'; done?: Record<string, boolean>; showNotes?: boolean }) {
  const h = size === 'sm' ? 64 : size === 'print' ? 78 : 92
  if (!needs.length && !unknown.length) return <div className="text-[13px] text-slate-500">No lab tests on this visit.</div>
  return (
    <div className="flex flex-col gap-3">
      <div className={cx('grid gap-2.5', size === 'print' ? 'grid-cols-5' : 'grid-cols-[repeat(auto-fill,minmax(132px,1fr))]')}>
        {needs.map((n, i) => (
          <div key={n.tube.key} className={cx('ck-keep flex flex-col items-center rounded-xl border bg-white px-2 pb-2.5 pt-2 text-center', done?.[n.tube.key] ? 'border-[#86EFAC] bg-[#F0FDF4]' : 'border-slate-200')}>
            <div className="flex w-full items-center justify-between text-[10.5px] font-bold text-slate-400">
              <span>{i + 1}</span>
              {n.count > 1 && <span className="rounded-full bg-slate-800 px-1.5 text-white">×{n.count}</span>}
            </div>
            <div className="flex items-end" style={{ height: h }}>
              <TubeIcon tube={n.tube} h={h} done={!!done?.[n.tube.key]} />
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="size-2.5 flex-none rounded-full ring-1 ring-black/10" style={{ background: n.tube.cap }} />
              <span className={cx('font-bold leading-tight', size === 'print' ? 'text-[10.5px]' : 'text-[12.5px]')}>{n.tube.name}</span>
            </div>
            {(n.tube.additive || n.tube.volume) && <div className="text-[10.5px] text-slate-500">{[n.tube.additive, n.tube.volume].filter(Boolean).join(' · ')}</div>}
            <div className={cx('mt-1 font-medium leading-snug text-slate-700', size === 'print' ? 'text-[10px]' : 'text-[11.5px]')}>{n.tests.join(', ')}</div>
            {showNotes && n.tube.note && <div className="mt-1 text-[10px] italic leading-snug text-slate-500">{n.tube.note}</div>}
          </div>
        ))}
      </div>
      {needs.some((n) => n.tube.shape === 'tube' || n.tube.shape === 'bottle') && (
        <div className="text-[11px] text-slate-500">
          <b className="text-slate-600">Order of draw:</b> left to right, as numbered. Label each tube at the bedside after checking the patient&rsquo;s name and age / UHID.
        </div>
      )}
      {unknown.length > 0 && (
        <div className="rounded-lg bg-[#FEF3C7] px-3 py-2 text-[12px] text-[#92400E] ring-1 ring-[#FDE68A]">
          <b>Ask the lab which tube:</b> {unknown.join(', ')}
        </div>
      )}
    </div>
  )
}
