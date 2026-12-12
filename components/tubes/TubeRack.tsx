// The tubes a sample visit needs, drawn as coloured tubes in the order of draw, each with its tests (lib/tubes.ts).
// Server-safe: the request page card, the phone app visit, the printed slip and the Settings preview.
import type { Tube, TubeNeed } from '@/lib/tubes'
import { cx } from '@/lib/format'

/** One tube / bottle / container / swab / slide / syringe in its colour: the cap, the label band and the outline all
 *  carry the tube's colour, so a yellow tube looks yellow at a glance. `h` = drawn height in px. */
export function TubeIcon({ tube, h = 96, done = false }: { tube: Pick<Tube, 'cap' | 'band' | 'shape' | 'key'>; h?: number; done?: boolean }) {
  const c = tube.cap
  const fill = tube.key.startsWith('urine') ? '#FDE68A' : tube.key === 'stool' ? '#D6B38A' : tube.key === 'sputum' || tube.key === 'sterile' ? '#E2E8F0' : tube.key === 'formalin' ? '#CCFBF1' : '#B91C1C'
  const tick = (d: string, w = 4.5) => <path d={d} fill="none" stroke="#16A34A" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
  if (tube.shape === 'container')
    return (
      <svg width={h * 0.62} height={h * 0.62} viewBox="0 0 60 60" aria-hidden>
        <rect x="8" y="5" width="44" height="13" rx="3" fill={c} stroke="#334155" strokeWidth="1.2" />
        <rect x="11" y="18" width="38" height="37" rx="5" fill="#F8FAFC" stroke={c} strokeWidth="2.2" />
        <rect x="12.5" y="37" width="35" height="16.5" rx="4" fill={fill} opacity=".9" />
        <rect x="14" y="22" width="32" height="12" rx="2" fill={c} />
        <line x1="18" y1="26" x2="40" y2="26" stroke="#fff" strokeWidth="1.6" />
        <line x1="18" y1="30" x2="34" y2="30" stroke="#fff" strokeWidth="1.6" />
        {done && tick('M20 45l7 6 13-14', 4)}
      </svg>
    )
  if (tube.shape === 'swab')
    return (
      <svg width={h * 0.3} height={h} viewBox="0 0 30 100" aria-hidden>
        <rect x="8" y="2" width="14" height="16" rx="3" fill={c} stroke="#334155" strokeWidth="1.2" />
        <rect x="10" y="18" width="10" height="72" rx="5" fill="#F8FAFC" stroke={c} strokeWidth="2.2" />
        <rect x="10.5" y="24" width="9" height="20" fill={c} />
        <line x1="15" y1="46" x2="15" y2="76" stroke="#94A3B8" strokeWidth="2" />
        <ellipse cx="15" cy="80" rx="3.5" ry="6" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1.2" />
        {done && tick('M5 62l6 6 13-15', 4)}
      </svg>
    )
  if (tube.shape === 'slide')
    return (
      <svg width={h * 0.7} height={h * 0.5} viewBox="0 0 70 50" aria-hidden>
        <rect x="6" y="14" width="58" height="22" rx="2" fill="#E2E8F0" stroke="#64748B" strokeWidth="1.2" transform="rotate(-8 35 25)" />
        <rect x="4" y="18" width="58" height="22" rx="2" fill="#F8FAFC" stroke={c} strokeWidth="1.8" />
        <rect x="4.9" y="18.9" width="16" height="20.2" fill={c} opacity=".85" />
        <ellipse cx="42" cy="29" rx="10" ry="5" fill="#C4B5FD" opacity=".7" />
        {done && tick('M26 30l6 6 14-14', 4)}
      </svg>
    )
  if (tube.shape === 'syringe')
    return (
      <svg width={h * 0.32} height={h} viewBox="0 0 32 100" aria-hidden>
        <rect x="9" y="2" width="14" height="4" rx="1.5" fill="#334155" />
        <rect x="14" y="6" width="4" height="14" fill="#94A3B8" />
        <rect x="7" y="20" width="18" height="56" rx="2.5" fill="#F8FAFC" stroke={c} strokeWidth="2.2" />
        <rect x="8.2" y="48" width="15.6" height="27" fill="#B91C1C" opacity=".85" />
        <rect x="7" y="26" width="18" height="12" fill={c} />
        <path d="M13 76h6l-1 6h-4z" fill={c} />
        <line x1="16" y1="82" x2="16" y2="98" stroke="#64748B" strokeWidth="1.4" />
        {done && tick('M4 58l7 7 16-18')}
      </svg>
    )
  if (tube.shape === 'bottle')
    return (
      <svg width={h * 0.5} height={h} viewBox="0 0 50 100" aria-hidden>
        <rect x="16" y="2" width="18" height="12" rx="3" fill={c} stroke="#334155" strokeWidth="1.2" />
        <path d="M18 14h14v10l8 8v58a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6V32l8-8z" fill="#F8FAFC" stroke={c} strokeWidth="2.2" />
        <path d="M11.5 64h27v26a4.5 4.5 0 0 1-4.5 4.5H16a4.5 4.5 0 0 1-4.5-4.5z" fill={tube.band ?? fill} opacity=".75" />
        <rect x="13" y="36" width="24" height="20" rx="1.5" fill={c} />
        <line x1="17" y1="42" x2="33" y2="42" stroke="#fff" strokeWidth="1.6" />
        <line x1="17" y1="48" x2="29" y2="48" stroke="#fff" strokeWidth="1.6" />
        {done && tick('M13 74l8 8 16-18')}
      </svg>
    )
  return (
    <svg width={h * 0.32} height={h} viewBox="0 0 32 100" aria-hidden>
      {/* cap with ridges */}
      <rect x="4" y="2" width="24" height="18" rx="3.5" fill={c} stroke="#334155" strokeWidth="1.2" />
      <path d="M8 6v10M12 6v10M16 6v10M20 6v10M24 6v10" stroke="#000" strokeOpacity=".15" strokeWidth="1.4" />
      {tube.band && <rect x="4" y="15" width="24" height="5" fill={tube.band} />}
      {/* glass outlined in the tube's colour */}
      <path d="M6 20h20v66a10 10 0 0 1-20 0z" fill="#F8FAFC" stroke={c} strokeWidth="2.4" />
      <path d="M7.3 60h17.4v26a8.7 8.7 0 0 1-17.4 0z" fill={fill} opacity=".85" />
      {/* the label band in the tube's colour */}
      <rect x="7.3" y="24" width="17.4" height="30" fill={c} />
      <line x1="10" y1="31" x2="22" y2="31" stroke="#fff" strokeWidth="1.6" />
      <line x1="10" y1="37" x2="22" y2="37" stroke="#fff" strokeWidth="1.6" />
      <line x1="10" y1="43" x2="18" y2="43" stroke="#fff" strokeWidth="1.6" />
      {done && tick('M5 70l7 7 15-17')}
    </svg>
  )
}

/** "Which tube is for what": every tube with the tests it is for and how to handle it (switched-off tubes say which
 *  tube is used instead). A native <details>, so it works on the server-rendered pages and in the phone app. */
export function TubeGuide({ tubes, open = false }: { tubes: Tube[]; open?: boolean }) {
  if (!tubes.length) return null
  const name = (k?: string) => tubes.find((t) => t.key === k)?.name ?? k
  return (
    <details open={open} className="group rounded-xl bg-slate-50 ring-1 ring-slate-200">
      <summary className="cursor-pointer list-none px-3 py-2.5 text-[13px] font-semibold text-primary-700 [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">▸</span>
        <span className="hidden group-open:inline">▾</span> Which tube is for what?
      </summary>
      <ul className="flex flex-col divide-y divide-slate-200 px-3 pb-2">
        {tubes.map((t) => (
          <li key={t.key} className={cx('flex gap-3 py-2.5', t.active === false && 'opacity-70')}>
            <span className="flex h-[46px] w-[30px] flex-none items-end justify-center">
              <TubeIcon tube={t} h={44} />
            </span>
            <span className="min-w-0 flex-1 text-[12.5px] leading-snug">
              <b className="text-slate-800">{t.name}</b>
              {t.additive && <span className="text-slate-500"> · {t.additive}</span>}
              {t.active === false ? (
                <span className="block font-semibold text-[#B45309]">Not used here — its tests go in the {name(t.useInstead)}.</span>
              ) : (
                t.use && <span className="block text-slate-700">{t.use}</span>
              )}
              {t.active !== false && t.note && <span className="block italic text-slate-500">{t.note}</span>}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** The rack: tubes in the order of draw with name, ×count, additive and the tests in each; "ask the lab" for the rest. */
export function TubeRack({ needs, unknown = [], size = 'md', done, showNotes = true, fresh = [] }: { needs: TubeNeed[]; unknown?: string[]; size?: 'sm' | 'md' | 'print'; done?: Record<string, boolean>; showNotes?: boolean; /** tubes for tests added during the visit, not collected yet */ fresh?: string[] }) {
  const h = size === 'sm' ? 64 : size === 'print' ? 78 : 92
  if (!needs.length && !unknown.length) return <div className="text-[13px] text-slate-500">No lab tests on this visit.</div>
  return (
    <div className="flex flex-col gap-3">
      <div className={cx('grid gap-2.5', size === 'print' ? 'grid-cols-5' : 'grid-cols-[repeat(auto-fill,minmax(132px,1fr))]')}>
        {needs.map((n, i) => (
          <div key={n.tube.key} className={cx('ck-keep flex flex-col items-center rounded-xl border bg-white px-2 pb-2.5 pt-2 text-center', done?.[n.tube.key] ? 'border-[#86EFAC] bg-[#F0FDF4]' : 'border-slate-200')}>
            <div className="flex w-full items-center justify-between text-[10.5px] font-bold text-slate-400">
              <span>{i + 1}</span>
              {fresh.includes(n.tube.key) && <span className="rounded-full bg-[#F59E0B] px-1.5 text-white">New</span>}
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
          <b className="text-slate-600">Order of draw:</b> left to right, as numbered (blood culture → light blue citrate → red / yellow serum → green heparin → purple EDTA → grey fluoride). Label each tube at the bedside after checking the patient&rsquo;s name and age / UHID.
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
