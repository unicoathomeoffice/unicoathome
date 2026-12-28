/** Animated Unico mark (the four petals of the logo bloom in turn, a ring sweeps round) — the page preloader.
 *  Server-safe (CSS only, app/globals.css .hc-loader*); no patient or account data. */
const PETALS: { d: string; fill: string }[] = [
  { d: 'M25.519,21.607A18.347,18.347,0,0,0,34.352,12.8C36.742,7.25,35.567.727,35.567.727a8.918,8.918,0,0,1-5.552.812C26.45,1.09,25.519,0,25.519,0s-.931,1.1-4.5,1.538A8.87,8.87,0,0,1,15.47.727S14.295,7.25,16.685,12.8a18.347,18.347,0,0,0,8.834,8.805Z', fill: '#0090CA' },
  { d: 'M21.607,22.635A18.347,18.347,0,0,0,12.8,13.8C7.25,11.411.727,12.586.727,12.586a8.918,8.918,0,0,1,.812,5.552C1.09,21.7,0,22.635,0,22.635s1.1.931,1.538,4.5a8.87,8.87,0,0,1-.812,5.552S7.25,33.858,12.8,31.468a18.321,18.321,0,0,0,8.805-8.834Z', fill: '#3AB5A7' },
  { d: 'M25.519,23.663a18.347,18.347,0,0,0-8.834,8.805c-2.39,5.552-1.215,12.075-1.215,12.075a8.918,8.918,0,0,1,5.552-.812c3.565.443,4.5,1.538,4.5,1.538s.931-1.1,4.5-1.538a8.918,8.918,0,0,1,5.552.812s1.175-6.523-1.215-12.075a18.347,18.347,0,0,0-8.834-8.805Z', fill: '#0090CA' },
  { d: 'M51.163,22.635s-1.1-.931-1.538-4.5a8.87,8.87,0,0,1,.812-5.552S43.912,11.411,38.36,13.8a18.347,18.347,0,0,0-8.805,8.834,18.347,18.347,0,0,0,8.805,8.834c5.552,2.39,12.075,1.215,12.075,1.215a8.918,8.918,0,0,1-.812-5.552c.443-3.565,1.538-4.5,1.538-4.5Z', fill: '#3AB5A7' },
]

export function UnicoLoader({ size = 64, label = 'Unico HomeCare', tone = 'light', className }: { size?: number; label?: string | null; tone?: 'light' | 'dark'; className?: string }) {
  return (
    <div className={`hc-loader flex flex-col items-center gap-3 ${className ?? ''}`} data-tone={tone}>
      <div className="relative" style={{ width: size * 1.6, height: size * 1.6 }}>
        <svg viewBox="0 0 100 100" className="hc-loader-ring absolute inset-0 size-full" aria-hidden>
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="2.2" className="hc-loader-track" />
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="70 220" className="hc-loader-arc" />
        </svg>
        <svg viewBox="-2 -4 55.2 53.3" className="hc-loader-mark absolute" style={{ left: '50%', top: '50%', width: size, height: size, transform: 'translate(-50%, -50%)' }} aria-hidden>
          {PETALS.map((p, i) => (
            <path key={i} d={p.d} fill={p.fill} className="hc-petal" style={{ animationDelay: `${i * 0.14}s` }} />
          ))}
        </svg>
      </div>
      {label && <div className="hc-loader-label text-[13px] font-semibold tracking-[0.02em]">{label}</div>}
    </div>
  )
}
