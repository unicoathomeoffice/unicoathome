// Cartoon badge per kind of visit — doctor, nursing, physio… — so the board cards and the request page show at a glance
// what the visit is. Art: public/badges/<key>.webp, cut from assets/badges/service-badges-sheet.jpg by
// scripts/slice-badges.ts (BADGE_ORDER = the sheet's order, left to right, top to bottom). Client-safe.

export type BadgeKey =
  | 'doctor'
  | 'nursing'
  | 'injection'
  | 'wound'
  | 'sample'
  | 'physio'
  | 'tube'
  | 'post_op'
  | 'palliative'
  | 'vaccine'
  | 'health_check'
  | 'oxygen'
  | 'ecg'
  | 'general'
  | 'tele'
  | 'car'

/** the 4 × 4 sheet, row by row */
export const BADGE_ORDER: BadgeKey[] = ['doctor', 'nursing', 'injection', 'wound', 'sample', 'physio', 'tube', 'post_op', 'palliative', 'vaccine', 'health_check', 'oxygen', 'ecg', 'general', 'tele', 'car']

export type Badge = { key: BadgeKey; label: string; src: string; ring: string }

/** label shown under the big badge; ring = a colour from the badge's own circle */
const META: Record<BadgeKey, { label: string; ring: string }> = {
  doctor: { label: 'Doctor visit', ring: '#7DB7DE' },
  nursing: { label: 'Nursing care', ring: '#6CC4A4' },
  injection: { label: 'Injection / IV', ring: '#B49BD8' },
  wound: { label: 'Wound dressing', ring: '#F0AE7E' },
  sample: { label: 'Sample collection', ring: '#EE9DB2' },
  physio: { label: 'Physiotherapy', ring: '#F3A766' },
  tube: { label: 'Catheter / NG tube', ring: '#62C3C0' },
  post_op: { label: 'Post-op care', ring: '#EE8B7C' },
  palliative: { label: 'Elderly / palliative', ring: '#B69ED9' },
  vaccine: { label: 'Vaccination', ring: '#E8CF6A' },
  health_check: { label: 'Health check', ring: '#9CCB7C' },
  oxygen: { label: 'Oxygen / nebuliser', ring: '#6FC3E0' },
  ecg: { label: 'ECG at home', ring: '#EE8F8F' },
  general: { label: 'Home visit', ring: '#8DBCE0' },
  tele: { label: 'Tele-consult', ring: '#9C9EDB' },
  car: { label: 'Home care car', ring: '#8FA3BC' },
}

/** service type code → badge */
const BY_CODE: Record<string, BadgeKey> = {
  DOCTOR_VISIT: 'doctor',
  NURSING: 'nursing',
  INJECTION_IV: 'injection',
  WOUND_DRESSING: 'wound',
  SAMPLE_COLLECTION: 'sample',
  PHYSIO: 'physio',
  CATHETER_NG: 'tube',
  NG_TUBE_INSERT: 'tube',
  POST_OP: 'post_op',
  PALLIATIVE: 'palliative',
  VACCINATION: 'vaccine',
  HEALTH_CHECK: 'health_check',
  OXYGEN_NEB: 'oxygen',
  ECG_HOME: 'ecg',
  OTHER: 'general',
}

/** a service added later still gets a fitting badge from words in its code / name */
const BY_WORD: [RegExp, BadgeKey][] = [
  [/physio|exercise|rehab/i, 'physio'],
  [/vaccin|immuni/i, 'vaccine'],
  [/wound|dressing|bandage/i, 'wound'],
  [/\becg\b|ekg|cardio/i, 'ecg'],
  [/oxygen|nebul|o2\b/i, 'oxygen'],
  [/catheter|ng[\s_-]*tube|feeding tube|ryle/i, 'tube'],
  [/post[\s_-]*op|surgery|surgical/i, 'post_op'],
  [/palliat|elderly|geriatric|old age/i, 'palliative'],
  [/inject|\biv\b|infusion|cannula|drip/i, 'injection'],
  [/sample|blood|lab\b|test|pathology/i, 'sample'],
  [/health[\s_-]*check|check[\s_-]*up|screening|package/i, 'health_check'],
  [/tele|video|online consult/i, 'tele'],
  [/doctor|consult|physician|medical officer/i, 'doctor'],
  [/nurs|care\b|attendant/i, 'nursing'],
]

export function badgeKey(code?: string | null, name?: string | null): BadgeKey {
  const c = String(code ?? '').toUpperCase()
  if (BY_CODE[c]) return BY_CODE[c]
  const text = `${c.replace(/_/g, ' ')} ${name ?? ''}`
  for (const [re, k] of BY_WORD) if (re.test(text)) return k
  return 'general'
}

export function badgeFor(code?: string | null, name?: string | null): Badge {
  const key = badgeKey(code, name)
  return { key, src: `/badges/${key}.webp`, ...META[key] }
}

/** one badge per kind (a visit with two nursing services shows the nursing badge once) */
export function badgesFor(services: { code?: string | null; name?: string | null }[] | null | undefined): (Badge & { names: string[] })[] {
  const out: (Badge & { names: string[] })[] = []
  for (const s of services ?? []) {
    const b = badgeFor(s.code, s.name)
    const had = out.find((x) => x.key === b.key)
    if (had) {
      if (s.name) had.names.push(s.name)
    } else out.push({ ...b, names: s.name ? [s.name] : [] })
  }
  return out
}
