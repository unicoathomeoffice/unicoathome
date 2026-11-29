// Vital-sign reference for the visit report: the common vitals a clinician adds with one tap (label + unit), their
// adult normal ranges, and a flag (normal / high / low) for any row the report holds as [label, value, unit].
// Pure functions — used by the report editor (client) and the printed sheet (server).

export type VitalPreset = {
  key: string
  label: string
  unit: string
  /** how the value is typed, shown as the input placeholder */
  hint: string
  /** adult normal range; BP has one for each number */
  range?: [number, number]
  range2?: [number, number]
  /** other spellings a typed label may use */
  alias?: string[]
}

export const VITAL_PRESETS: VitalPreset[] = [
  { key: 'bp', label: 'BP', unit: 'mmHg', hint: '120/80', range: [90, 140], range2: [60, 90], alias: ['bloodpressure', 'bpsystolic'] },
  { key: 'pulse', label: 'Pulse', unit: 'bpm', hint: '72', range: [60, 100], alias: ['hr', 'heartrate', 'pulserate'] },
  { key: 'temp', label: 'Temp', unit: '°C', hint: '36.8', range: [36.1, 37.5], alias: ['temperature'] },
  { key: 'spo2', label: 'SpO₂', unit: '%', hint: '98', range: [95, 100], alias: ['oxygen', 'o2sat', 'saturation'] },
  { key: 'rr', label: 'Resp. rate', unit: '/min', hint: '16', range: [12, 20], alias: ['respirationrate', 'respiratoryrate', 'resprate', 'respiration'] },
  { key: 'rbs', label: 'RBS', unit: 'mmol/L', hint: '6.2', range: [3.9, 7.8], alias: ['randombloodsugar', 'bloodsugar', 'glucose', 'cbg'] },
  { key: 'fbs', label: 'FBS', unit: 'mmol/L', hint: '5.1', range: [3.9, 5.6], alias: ['fastingbloodsugar'] },
  { key: 'weight', label: 'Weight', unit: 'kg', hint: '62.5', alias: ['wt', 'bodyweight'] },
  { key: 'height', label: 'Height', unit: 'cm', hint: '165', alias: ['ht'] },
  { key: 'bmi', label: 'BMI', unit: 'kg/m²', hint: '22.9', range: [18.5, 24.9] },
  { key: 'pain', label: 'Pain score', unit: '/10', hint: '2', range: [0, 3], alias: ['pain', 'painscale'] },
  { key: 'gcs', label: 'GCS', unit: '/15', hint: '15', range: [15, 15], alias: ['glasgowcomascale', 'glasgow'] },
]

/** The quick "common set" a home visit almost always records. */
export const COMMON_VITALS = ['bp', 'pulse', 'temp', 'spo2', 'rr']

const norm = (s: string) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/₂/g, '2')
    .replace(/[^a-z0-9]/g, '')

/** The preset a typed label refers to ("Temperature", "temp", "SpO2" …), if any. */
export function presetFor(label: string): VitalPreset | undefined {
  const n = norm(label)
  if (!n) return undefined
  return VITAL_PRESETS.find((p) => norm(p.label) === n || p.key === n || (p.alias ?? []).includes(n))
}

export type VitalFlag = { status: 'normal' | 'high' | 'low' | 'none'; range: string }

const fmt = (n: number) => String(n)
const num = (s: string) => {
  const m = String(s ?? '').replace(',', '.').match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : NaN
}

/** Is this row's value inside the normal range? Unknown vitals or empty values give status 'none'. */
export function vitalFlag(label: string, value: string, unit = ''): VitalFlag {
  const p = presetFor(label)
  if (!p?.range) return { status: 'none', range: '' }
  if (p.key === 'bp') {
    const range = `${p.range[0]}–${p.range[1]} / ${p.range2![0]}–${p.range2![1]}`
    const [a, b] = String(value ?? '').split('/').map(num)
    if (Number.isNaN(a) && Number.isNaN(b)) return { status: 'none', range }
    const hi = a > p.range[1] || b > p.range2![1]
    const lo = a < p.range[0] || b < p.range2![0]
    return { status: hi ? 'high' : lo ? 'low' : 'normal', range }
  }
  let [lo, hi] = p.range
  // a temperature written in °F
  if (p.key === 'temp' && (/f/i.test(unit) || num(value) > 50)) [lo, hi] = [97, 99.5]
  const range = lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`
  const v = num(value)
  if (Number.isNaN(v)) return { status: 'none', range }
  return { status: v > hi ? 'high' : v < lo ? 'low' : 'normal', range }
}

/** BMI from the weight (kg) and height (cm) rows, when both are there. */
export function bmiFrom(rows: string[][]): number | null {
  const find = (key: string) => rows.find((r) => presetFor(r[0] ?? '')?.key === key)
  const w = num(find('weight')?.[1] ?? '')
  let h = num(find('height')?.[1] ?? '')
  if (!(w > 0) || !(h > 0)) return null
  const hu = find('height')?.[2] ?? ''
  if (/^m$/i.test(hu.trim()) || h < 3) h = h * 100 // height typed in metres
  const bmi = w / (h / 100) ** 2
  return Number.isFinite(bmi) && bmi > 5 && bmi < 100 ? Math.round(bmi * 10) / 10 : null
}

/** Tailwind classes for each flag — shared by the editor and the printed tiles. */
export const FLAG_STYLE: Record<VitalFlag['status'], { tile: string; pill: string; text: string; label: string }> = {
  normal: { tile: 'border-[#BBF7D0] bg-[#F0FDF4]', pill: 'bg-[#DCFCE7] text-[#15803D]', text: 'text-[#15803D]', label: 'Normal' },
  high: { tile: 'border-[#FECACA] bg-[#FEF2F2]', pill: 'bg-[#FEE2E2] text-[#B91C1C]', text: 'text-[#B91C1C]', label: '▲ High' },
  low: { tile: 'border-[#FDE68A] bg-[#FFFBEB]', pill: 'bg-[#FEF3C7] text-[#B45309]', text: 'text-[#B45309]', label: '▼ Low' },
  none: { tile: 'border-slate-200 bg-white', pill: 'bg-slate-100 text-slate-500', text: 'text-slate-500', label: '' },
}
