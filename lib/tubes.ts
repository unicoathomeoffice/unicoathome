// Sample collection: which coloured tubes / containers a visit's tests need, worked out from the test names (and the
// H360 item code / department). Built-in tubes and rules live here; an admin's edits are saved in Settings (key
// `testTubes`, Settings → Sample tubes) and laid over them. Client-safe (used by the editor, the cards and the print).
import { z } from 'zod'

export type TubeKey = string
export type Tube = {
  key: TubeKey
  name: string
  /** cap / lid colour */
  cap: string
  /** a second colour band (e.g. the gold of a gel tube); optional */
  band?: string
  /** what is in it, e.g. "K2 EDTA" */
  additive?: string
  volume?: string
  /** order of draw: lower first; containers (urine, stool…) after the blood tubes */
  order: number
  shape: 'tube' | 'bottle' | 'container' | 'swab'
  /** how to handle it, printed under the tube */
  note?: string
  /** WhatsApp colour dot */
  emoji: string
  active: boolean
}

export const BUILTIN_TUBES: Tube[] = [
  { key: 'culture', name: 'Blood culture bottles', cap: '#334155', band: '#7C3AED', additive: 'Aerobic + anaerobic broth', volume: '8–10 ml each', order: 1, shape: 'bottle', note: 'First in the draw. Clean the top with alcohol.', emoji: '⚫', active: true },
  { key: 'citrate', name: 'Light blue · Citrate', cap: '#38BDF8', additive: 'Sodium citrate 3.2%', volume: '2.7 ml', order: 2, shape: 'tube', note: 'Fill exactly to the line. Invert 3–4 times.', emoji: '🔵', active: true },
  { key: 'plain', name: 'Red · Plain', cap: '#DC2626', additive: 'No additive (clot)', volume: '5 ml', order: 3, shape: 'tube', note: 'Let it clot 30 min upright.', emoji: '🔴', active: true },
  { key: 'sst', name: 'Yellow · Gel (SST)', cap: '#F5B301', additive: 'Clot activator + gel', volume: '5 ml', order: 4, shape: 'tube', note: 'Invert 5 times. Clot 30 min upright.', emoji: '🟡', active: true },
  { key: 'heparin', name: 'Green · Heparin', cap: '#16A34A', additive: 'Lithium heparin', volume: '4 ml', order: 5, shape: 'tube', note: 'Invert 8–10 times.', emoji: '🟢', active: true },
  { key: 'edta', name: 'Purple · EDTA', cap: '#8B5CF6', additive: 'K2 EDTA', volume: '3 ml', order: 6, shape: 'tube', note: 'Invert 8–10 times. Do not shake.', emoji: '🟣', active: true },
  { key: 'fluoride', name: 'Grey · Fluoride', cap: '#9CA3AF', additive: 'Sodium fluoride', volume: '2 ml', order: 7, shape: 'tube', note: 'Invert 8–10 times. Note the time.', emoji: '⚪', active: true },
  { key: 'esr', name: 'Black · ESR', cap: '#111827', additive: 'Sodium citrate 3.8%', volume: '1.6 ml', order: 8, shape: 'tube', note: 'Fill to the mark.', emoji: '⚫', active: true },
  { key: 'urine', name: 'Urine container', cap: '#EAB308', additive: 'Clean, dry', volume: '30 ml', order: 20, shape: 'container', note: 'Midstream, first morning if possible.', emoji: '🟨', active: true },
  { key: 'urine_culture', name: 'Sterile urine container (culture)', cap: '#EF4444', additive: 'Sterile', volume: '20 ml', order: 21, shape: 'container', note: 'Clean-catch midstream. Before antibiotics.', emoji: '🟥', active: true },
  { key: 'stool', name: 'Stool container', cap: '#92400E', additive: 'With spoon', volume: 'Pea-size', order: 22, shape: 'container', note: 'Fresh sample; reach the lab within 2 h.', emoji: '🟫', active: true },
  { key: 'sputum', name: 'Sputum container', cap: '#0EA5E9', additive: 'Sterile, wide mouth', volume: '5 ml', order: 23, shape: 'container', note: 'Early morning, deep cough (not saliva).', emoji: '🟦', active: true },
  { key: 'swab', name: 'Swab in transport tube', cap: '#F97316', additive: 'Transport medium', order: 24, shape: 'swab', note: 'Label the site. Keep cool.', emoji: '🟧', active: true },
]

/**
 * a rule: a test whose name contains one of `words` (or whose H360 code is in `codes`) goes into `tube`; 'none' = not a
 * sample. A word matches whole words (a plural 's' is fine); a word ending in * matches any word starting with it
 * ("physio*" → physiotherapy).
 */
export type TubeRule = { id: string; label: string; words: string[]; codes: string[]; tube: TubeKey | 'none'; active: boolean }

const rule = (id: string, tube: TubeKey | 'none', label: string, words: string[]): TubeRule => ({ id, label, words, codes: [], tube, active: true })

export const BUILTIN_TUBE_RULES: TubeRule[] = [
  rule('blood_culture', 'culture', 'Blood culture', ['blood culture', 'blood c/s', 'blood c s', 'b/c']),
  rule('urine_culture', 'urine_culture', 'Urine culture', ['urine culture', 'urine c/s', 'urine c s', 'urine for c/s']),
  rule('esr', 'esr', 'ESR', ['esr']),
  rule('cbc', 'edta', 'CBC / haematology', ['cbc', 'cbc with esr', 'cbc with mp', 'complete blood count', 'hb%', 'haemoglobin', 'hemoglobin', 'platelet', 'wbc', 'tc dc', 'total count', 'pbf', 'peripheral blood film', 'reticulocyte', 'malaria', 'mp', 'hematocrit', 'pcv']),
  rule('hba1c', 'edta', 'HbA1c', ['hba1c', 'glycated', 'glycosylated']),
  rule('blood_group', 'edta', 'Blood group', ['blood group', 'rh typing', 'abo']),
  rule('glucose', 'fluoride', 'Blood sugar', ['fbs', 'rbs', '2habf', '2 hours after breakfast', '2 hrs abf', 'blood sugar', 'glucose', 'ogtt', 'lactate', 'cbg']),
  rule('coag', 'citrate', 'Coagulation', ['pt', 'prothrombin', 'inr', 'aptt', 'd-dimer', 'd dimer', 'fibrinogen', 'coagulation']),
  rule('kidney', 'sst', 'Kidney function', ['creatinine', 'urea', 'bun', 'rft', 'renal function', 'kidney function', 'uric acid', 'electrolyte', 'sodium', 'potassium', 'chloride', 'calcium', 'phosphate', 'magnesium', 'egfr']),
  rule('liver', 'sst', 'Liver function', ['lft', 'liver function', 'sgpt', 'alt', 'sgot', 'ast', 'bilirubin', 'albumin', 'total protein', 'alkaline phosphatase', 'alp', 'ggt', 'amylase', 'lipase']),
  rule('lipid', 'sst', 'Lipid profile', ['lipid', 'cholesterol', 'triglyceride', 'hdl', 'ldl']),
  rule('thyroid', 'sst', 'Thyroid', ['tsh', 't3', 't4', 'ft3', 'ft4', 'thyroid']),
  rule('cardiac', 'sst', 'Cardiac markers', ['troponin', 'ck-mb', 'ckmb', 'cpk', 'ldh', 'nt-probnp', 'bnp']),
  rule('inflam', 'sst', 'CRP / inflammation', ['crp', 'procalcitonin', 'aso', 'ra factor', 'rheumatoid', 'ana', 'anti ccp']),
  rule('vitamins', 'sst', 'Vitamins & iron', ['vitamin d', 'vitamin b12', 'b12', 'folate', 'ferritin', 'iron', 'tibc']),
  rule('hormones', 'sst', 'Hormones', ['beta hcg', 'b-hcg', 'prolactin', 'testosterone', 'cortisol', 'insulin', 'fsh', 'lh', 'estradiol', 'progesterone', 'psa', 'pth']),
  rule('serology', 'sst', 'Serology / viral markers', ['hbsag', 'anti hcv', 'hcv', 'hiv', 'vdrl', 'tpha', 'widal', 'dengue', 'ns1', 'typhidot', 'febrile antigen']),
  rule('urine', 'urine', 'Urine routine', ['urine r/e', 'urine re', 'urine routine', 'urinalysis', 'urine sugar', 'urine albumin', 'acr', 'urine pregnancy', 'urine for', 'urine']),
  rule('stool', 'stool', 'Stool', ['stool', 'faeces', 'fecal', 'occult blood', 'obt']),
  rule('sputum', 'sputum', 'Sputum', ['sputum', 'afb']),
  rule('swab', 'swab', 'Swab / PCR', ['swab', 'rt-pcr', 'rt pcr', 'covid']),
  // not a sample: services, imaging, procedures — never "ask the lab"
  rule('not_sample', 'none', 'Not a sample (imaging, procedures, services)', ['ecg', 'x-ray', 'xray', 'usg', 'ultrasound*', 'echo*', 'ct scan', 'mri', 'dressing*', 'injection*', 'nebuli*', 'physio*', 'rehab*', 'consult*', 'visit*', 'nursing*', 'catheter*', 'cannula*', 'vaccin*', 'home care', 'home healthcare', 'service charge', 'oxygen', 'ng tube', 'suction', 'bp check', 'sample collection', 'collection charge', 'procedure*']),
]

/** an H360 department → tube, when no rule matched the name */
const DEPT_FALLBACK: [RegExp, TubeKey][] = [
  [/haemat|hemat/i, 'edta'],
  [/coag/i, 'citrate'],
  [/biochem|immuno|hormone|serolog|endocrin/i, 'sst'],
]

export type TubeConfig = { tubes: Tube[]; rules: TubeRule[] }

/** Saved edits over the built-ins: a saved tube / rule with a built-in id replaces it; new ones are added. */
export function mergeTubes(saved?: Partial<TubeConfig> | null): TubeConfig {
  const st = (saved?.tubes ?? []) as Tube[]
  const sr = (saved?.rules ?? []) as TubeRule[]
  const bt = new Set(BUILTIN_TUBES.map((t) => t.key))
  const br = new Set(BUILTIN_TUBE_RULES.map((r) => r.id))
  const tubes = [...BUILTIN_TUBES.map((t) => st.find((x) => x.key === t.key) ?? t), ...st.filter((x) => !bt.has(x.key))].sort((a, b) => a.order - b.order)
  // admin rules first (they win over the built-in words), then the built-ins (edited ones in place)
  const custom = sr.filter((x) => !br.has(x.id))
  const rules = [...custom, ...BUILTIN_TUBE_RULES.map((r) => sr.find((x) => x.id === r.id) ?? r)]
  return { tubes, rules }
}

export const isBuiltinTube = (k: string) => BUILTIN_TUBES.some((t) => t.key === k)
export const isBuiltinRule = (id: string) => BUILTIN_TUBE_RULES.some((r) => r.id === id)

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9%/+-]+/g, ' ').replace(/\s+/g, ' ').trim()} `

/** the rule for one test: an exact H360 code first, then the longest matching word, then the department */
export function ruleFor(test: { name: string; code?: string | null; dept?: string | null }, rules: TubeRule[]): { tube: TubeKey | 'none' | null; rule?: TubeRule; how: 'code' | 'word' | 'dept' | 'none' } {
  const active = rules.filter((r) => r.active !== false)
  if (test.code) {
    const byCode = active.find((r) => r.codes?.includes(String(test.code)))
    if (byCode) return { tube: byCode.tube, rule: byCode, how: 'code' }
  }
  const n = norm(test.name)
  let best: { r: TubeRule; len: number } | null = null
  for (const r of active)
    for (const w of r.words ?? []) {
      const stem = String(w).trim().endsWith('*')
      const k = norm(String(w).replace(/\*+$/, '')).trim()
      if (!k) continue
      // whole words (a plural "s" too) · "stem*" = any word starting with the stem
      const hit = stem ? n.includes(` ${k}`) : n.includes(` ${k} `) || n.includes(` ${k}s `) || n.includes(` ${k}es `)
      if (hit && (!best || k.length > best.len)) best = { r, len: k.length }
    }
  if (best) return { tube: best.r.tube, rule: best.r, how: 'word' }
  if (test.dept) for (const [re, t] of DEPT_FALLBACK) if (re.test(test.dept)) return { tube: t, how: 'dept' }
  return { tube: null, how: 'none' }
}

export type TubeNeed = { tube: Tube; tests: string[]; count: number }

/** The tubes a visit needs, in the order of draw, plus the tests no rule knows ("ask the lab"). */
export function tubesFor(tests: { name: string; code?: string | null; dept?: string | null }[], cfg: TubeConfig): { needs: TubeNeed[]; unknown: string[] } {
  const byKey = new Map<string, TubeNeed>()
  const unknown: string[] = []
  const seen = new Set<string>()
  for (const t of tests) {
    const name = String(t.name ?? '').trim()
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    const { tube } = ruleFor(t, cfg.rules)
    if (tube === 'none') continue
    const def = tube ? cfg.tubes.find((x) => x.key === tube && x.active !== false) : null
    if (!def) {
      unknown.push(name)
      continue
    }
    const need = byKey.get(def.key) ?? { tube: def, tests: [], count: 1 }
    need.tests.push(name)
    byKey.set(def.key, need)
  }
  // one gel tube holds about a dozen chemistry tests; past that, a second one
  for (const n of byKey.values()) if (n.tube.key === 'sst' && n.tests.length > 12) n.count = Math.ceil(n.tests.length / 12)
  return { needs: [...byKey.values()].sort((a, b) => a.tube.order - b.tube.order), unknown }
}

/** A request's tests for the tube list: H360 picks (with code / department) and the typed ones. */
export function visitTests(r: { testItems?: { name?: string | null; code?: string | null; dept?: string | null }[] | null; tests?: (string | null)[] | null }) {
  const out: { name: string; code?: string; dept?: string }[] = []
  for (const i of r.testItems ?? []) if (i?.name) out.push({ name: i.name, code: i.code ?? undefined, dept: i.dept ?? undefined })
  for (const t of r.tests ?? []) if (t && !out.some((o) => o.name.toLowerCase() === t.toLowerCase())) out.push({ name: t })
  return out
}

/** "🟣 Purple · EDTA ×1 — CBC, HbA1c" lines for WhatsApp */
export function tubeLines(needs: TubeNeed[], unknown: string[] = []) {
  const lines = needs.map((n) => `${n.tube.emoji} ${n.tube.name}${n.count > 1 ? ` ×${n.count}` : ''} — ${n.tests.join(', ')}`)
  if (unknown.length) lines.push(`❔ Ask the lab — ${unknown.join(', ')}`)
  return lines
}

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A colour like #8B5CF6')
export const TubeInput = z.object({
  key: z.string().trim().min(1).max(30).regex(/^[a-z0-9_]+$/, 'Small letters, numbers, _'),
  name: z.string().trim().min(2).max(60),
  cap: Hex,
  band: Hex.optional(),
  additive: z.string().trim().max(60).optional(),
  volume: z.string().trim().max(30).optional(),
  order: z.number().int().min(0).max(99),
  shape: z.enum(['tube', 'bottle', 'container', 'swab']),
  note: z.string().trim().max(160).optional(),
  emoji: z.string().trim().min(1).max(4),
  active: z.boolean(),
})
export const TubeRuleInput = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(80),
  words: z.array(z.string().trim().min(1).max(60)).max(80),
  codes: z.array(z.string().trim().min(1).max(40)).max(60),
  tube: z.string().trim().min(1).max(30),
  active: z.boolean(),
})
export const TubeConfigInput = z.object({ tubes: z.array(TubeInput).max(40), rules: z.array(TubeRuleInput).max(200) })
