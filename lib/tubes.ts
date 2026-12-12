// Sample collection: which coloured tubes / containers a visit's tests need, worked out from the test names (and the
// H360 item code / department). Built-in tubes and rules live here; an admin's edits are saved in Settings (key
// `testTubes`, Settings → Sample tubes) and laid over them. Client-safe (used by the editor, the cards and the print).
import { z } from 'zod'
import { H360_LAB_BY_CODE, H360_LAB_BY_NAME } from './tubes-h360'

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
  shape: 'tube' | 'bottle' | 'container' | 'swab' | 'slide' | 'syringe'
  /** how to handle it, printed under the tube */
  note?: string
  /** WhatsApp colour dot */
  emoji: string
  active: boolean
  /** which tests this tube is for — the "Which tube is for what" guide */
  use?: string
  /** switched off (not stocked here): its tests go into this tube instead — e.g. no yellow gel tube, use the red plain one */
  useInstead?: TubeKey
}

export const BUILTIN_TUBES: Tube[] = [
  { key: 'culture', name: 'Blood culture bottles', cap: '#334155', band: '#7C3AED', additive: 'Aerobic + anaerobic broth', volume: '8–10 ml each', order: 1, shape: 'bottle', note: 'First in the draw. Clean the top with alcohol.', emoji: '⚫', use: 'Blood culture (sepsis, fever with chills). Draw before antibiotics: one aerobic + one anaerobic bottle, always first.', active: true },
  { key: 'citrate', name: 'Light blue · Citrate', cap: '#38BDF8', additive: 'Sodium citrate 3.2%', volume: '2.7 ml', order: 2, shape: 'tube', note: 'Fill exactly to the line. Invert 3–4 times.', emoji: '🔵', use: 'Clotting tests: PT / INR, APTT, D-dimer, fibrinogen.', active: true },
  { key: 'plain', name: 'Red · Plain', cap: '#DC2626', additive: 'No additive (clot)', volume: '5 ml', order: 3, shape: 'tube', note: 'Let it clot 30 min upright.', emoji: '🔴', use: 'All serum tests: liver (LFT), kidney (creatinine, urea, electrolytes), lipids, thyroid, vitamins, hormones, CRP, serology (HBsAg, HCV, HIV, dengue).', active: true },
  { key: 'sst', name: 'Yellow · Gel (SST)', cap: '#F5B301', additive: 'Clot activator + gel', volume: '5 ml', order: 4, shape: 'tube', note: 'Invert 5 times. Clot 30 min upright.', emoji: '🟡', use: 'The same serum tests as the red tube — only where gel tubes are stocked.', active: false, useInstead: 'plain' }, // not stocked: serum tests go in the red tube
  { key: 'heparin', name: 'Green · Heparin', cap: '#16A34A', additive: 'Lithium heparin', volume: '4 ml', order: 5, shape: 'tube', note: 'Invert 8–10 times.', emoji: '🟢', use: 'Only when the lab asks: karyotype / chromosome study, QuantiFERON, point-of-care tests. Blood gas uses the heparin syringe, not this tube.', active: true },
  { key: 'edta', name: 'Purple · EDTA', cap: '#8B5CF6', additive: 'K2 EDTA', volume: '3 ml', order: 6, shape: 'tube', note: 'Invert 8–10 times. Do not shake.', emoji: '🟣', use: 'Haematology: CBC (with ESR), HbA1c, blood group & Rh, cross-match, blood film / malaria, G6PD, ammonia, PCR / viral load.', active: true },
  { key: 'fluoride', name: 'Grey · Fluoride', cap: '#9CA3AF', additive: 'Sodium fluoride', volume: '2 ml', order: 7, shape: 'tube', note: 'Invert 8–10 times. Note the time.', emoji: '⚪', use: 'Blood sugar: fasting, random, 2 h after breakfast, OGTT; lactate.', active: true },
  { key: 'esr', name: 'Black · ESR', cap: '#111827', additive: 'Sodium citrate 3.8%', volume: '1.6 ml', order: 8, shape: 'tube', note: 'Fill to the mark.', emoji: '⚫', use: 'Only for an ESR on its own (Westergren) when the lab asks. ‘CBC with ESR’ goes in the purple EDTA tube — no black tube needed.', active: true },
  { key: 'urine', name: 'Urine container', cap: '#EAB308', additive: 'Clean, dry', volume: '30 ml', order: 20, shape: 'container', note: 'Midstream, first morning if possible.', emoji: '🟨', use: 'Urine routine (R/E), spot urine, microalbumin / ACR, pregnancy test, drug screen.', active: true },
  { key: 'urine_culture', name: 'Sterile urine container (culture)', cap: '#EF4444', additive: 'Sterile', volume: '20 ml', order: 21, shape: 'container', note: 'Clean-catch midstream. Before antibiotics.', emoji: '🟥', use: 'Urine culture & sensitivity (C/S).', active: true },
  { key: 'stool', name: 'Stool container', cap: '#92400E', additive: 'With spoon', volume: 'Pea-size', order: 22, shape: 'container', note: 'Fresh sample; reach the lab within 2 h.', emoji: '🟫', use: 'Stool routine, occult blood (OBT), stool culture.', active: true },
  { key: 'sputum', name: 'Sputum container', cap: '#0EA5E9', additive: 'Sterile, wide mouth', volume: '5 ml', order: 23, shape: 'container', note: 'Early morning, deep cough (not saliva).', emoji: '🟦', use: 'Sputum for AFB / TB (GeneXpert) and sputum culture.', active: true },
  { key: 'swab', name: 'Swab in transport tube', cap: '#F97316', additive: 'Transport medium', order: 24, shape: 'swab', note: 'Label the site. Keep cool.', emoji: '🟧', use: 'Throat, nasal, wound or vaginal swabs; COVID / respiratory PCR; HPV.', active: true },
  { key: 'urine24', name: '24-hour urine bottle', cap: '#CA8A04', additive: 'Clean bottle (preservative if the lab gives one)', volume: '2–3 L', order: 25, shape: 'container', note: 'Discard the first morning urine, then collect every drop for 24 h. Keep cool.', emoji: '🟨', use: '24-hour urine protein, creatinine clearance and other 24-hour tests.', active: true },
  { key: 'sterile', name: 'Sterile container (fluid / pus / tissue)', cap: '#DC2626', additive: 'Sterile, screw cap', volume: '5–20 ml', order: 26, shape: 'container', note: 'Collected by the doctor. Label the site. To the lab within 1 h.', emoji: '🟥', use: 'Body fluids (pleural, ascitic, CSF, joint), pus, catheter tips — collected by a doctor.', active: true },
  { key: 'formalin', name: 'Formalin jar (biopsy / tissue)', cap: '#0D9488', additive: '10% formalin', volume: '10× the tissue', order: 27, shape: 'container', note: 'Tissue fully covered by formalin. Never freeze.', emoji: '🟩', use: 'Biopsy / tissue for histopathology.', active: true },
  { key: 'slide', name: 'Glass slides (fixed)', cap: '#64748B', additive: 'Fixative / air-dried', volume: '2–4 slides', order: 28, shape: 'slide', note: 'Write the name on the frosted end in pencil.', emoji: '⬜', use: 'Blood film when the lab asks, FNAC and other cytology smears. Pap smear has its own kit.', active: true },
  { key: 'abg', name: 'Heparin syringe (blood gas)', cap: '#16A34A', additive: 'Heparinised syringe', volume: '1 ml', order: 29, shape: 'syringe', note: 'No air bubbles. Cap at once; to the lab on ice within 15 min.', emoji: '💉', use: 'Arterial blood gas (ABG).', active: true },
  { key: 'pap', name: 'Pap smear kit', cap: '#DB2777', additive: 'Slides + 95% alcohol or spray fixative', volume: '2 slides', order: 30, shape: 'slide', note: 'Carry: sterile speculum (right size), Ayre spatula + cytobrush, 2 frosted slides, slide jar with 95% alcohol or spray fixative, gloves, torch. Smear thinly and fix within 10 seconds — never let it dry. Not during menses. Name on the frosted end in pencil.', emoji: '🩷', use: 'Pap smear (cervical cytology): by a doctor / trained nurse, with consent and a female chaperone.', active: true },
]

/**
 * a rule: a test whose name contains one of `words` (or whose H360 code is in `codes`) goes into `tube`; 'none' = not a
 * sample. A word matches whole words (a plural 's' is fine); a word ending in * matches any word starting with it
 * ("physio*" → physiotherapy). `first`: a SPECIMEN rule (urine, CSF, tissue, swab…) — checked before the analyte rules,
 * so "Urinary Sodium" is a urine test, not a blood one. `custom`: an admin's own rule (set by mergeTubes).
 */
export type TubeRule = { id: string; label: string; words: string[]; codes: string[]; tube: TubeKey | 'none'; active: boolean; first?: boolean; custom?: boolean; rank?: number; top?: boolean }

const rule = (id: string, tube: TubeKey | 'none', label: string, words: string[], first = false, rank = 0): TubeRule => ({ id, label, words, codes: [], tube, active: true, ...(first ? { first } : {}), ...(rank ? { rank } : {}) })

export const BUILTIN_TUBE_RULES: TubeRule[] = [
  // ---- specimens first: what is collected decides the container
  rule('blood_culture', 'culture', 'Blood culture', ['blood culture', 'blood c/s', 'blood for c/s', 'blood c s', 'b/c', 'bone marrow for c/s', 'sepsis panel'], true),
  rule('urine_culture', 'urine_culture', 'Urine culture', ['urine culture', 'urine c/s', 'urine c s', 'urine for c/s'], true),
  rule('urine24', 'urine24', '24-hour urine', ['24 hours urine', '24 hrs urine', '24 hour urine', '24 hours urinary', 'urinary 24 hour', '24 hrs', '24 hours', '24 hour', 'creatinine clearance', 'ccr'], true, 2),
  rule('urine', 'urine', 'Urine', ['urine', 'urinary*', 'urinalysis', 'spot urine', 'acr', 'albumin creatinine ratio', 'protein creatinine ratio', 'microalbumin', 'bence jones', 'pregnancy test', 'urine pregnancy', 'urine combo', 'amphetamine*', 'benzodiazepine*', 'cannabinoid*', 'cocaine', 'opiate*', 'barbiturate*', 'ict for alcohol'], true),
  rule('stool', 'stool', 'Stool', ['stool', 'faeces', 'fecal', 'faecal', 'occult blood', 'obt', 'calprotectin', 'clostridium difficile', 'vibrio cholerae', 'gastrointestinal panel', 'gi panel'], true),
  rule('sputum', 'sputum', 'Sputum', ['sputum', 'cough for c/s', 'afb/tb culture', 'tb culture', 'genexpert mtb', 'mtb/rif', 'mtb/mdr'], true),
  rule('blood_pcr', 'edta', 'Blood PCR named like a swab test', ['zika', 'dengue/zika', 'chikungunya/ dengue', 'chikungunya/dengue'], true, 2),
  rule('swab', 'swab', 'Swab / PCR', ['swab', 'covid*', 'adeno virus', 'adenovirus', 'hsv-1', 'hsv-2', 'vzv pcr', 'discharge', 'urethral smear', 'prostatic smear', 'valval smear', 'vaginal smear', 'endometrial sample', 'rt-pcr', 'rt pcr', 'covid', 'respiratory panel', 'eye infection panel', 'hpv', 'human papiloma*', 'human papilloma*'], true),
  rule('sterile', 'sterile', 'Body fluid / pus / tissue (sterile)', ['csf', 'ascitic', 'pleural', 'synovial', 'pericardial', 'peritoneal', 'joint fluid', 'body fluid', 'cystic fluid', 'hemorrhagic fluid', 'bile for', 'pus', 'tissue for', '- tissue', 'bal', 'bronchoalveolar', 'tracheal aspirate', 'tracheal tube', 'tip', 'tip for c/s', 'femoral catheter', 'semen', 'cervical node', 'lymph node', 'pneumocystis*', 'pneumocystistis*', 'skin scraping*', 'hair plucking', 'nail clipping', 'nipple fluid', 'meningitis', 'neuro 9'], true),
  rule('histo', 'formalin', 'Biopsy / histopathology (formalin)', ['histopath*', 'biopsy', 'block and slide', 'frozen section', 'specimen uterus', 'immunohistochemistry*', 'per block', 'core biopsy'], true),
  // Pap smear has its own kit (speculum, spatula, brush, fixative) — wins over the H360 catalog's 'slides'
  { ...rule('pap', 'pap', 'Pap smear (cervical cytology)', ['paps', 'pap smear', 'paps smear', 'pap test', 'cervical smear', 'cervical cytology', 'liquid based cytology', 'lbc'], true, 3), top: true },
  rule('cyto', 'slide', 'Cytology (slides)', ['fnac', 'nipple discharge cytology', 'ct guided fnac', 'usg guided fnac', 'cytology', 'cytopathology*', 'per slide'], true),
  rule('abg', 'abg', 'Blood gas (heparin syringe)', ['abg', 'arterial blood gas*', 'blood gas*', 'cg4+', 'cg8+', 'chem8+', 'eg7', 'g3+'], true),
  rule('blood_product', 'none', 'Blood products & procedures (not a sample)', ['prbc', 'packed cell', 'ffp', 'fresh frozen plasma', 'cryo precipitate', 'whole blood', 'platelet apheresis', 'aphaeretic platelet', 'aphaeretic*', 'platelet concentrate', 'platelet rich plasma', 'irradiation*', 'blood letting', 'plasma exchange', 'screening panel (donor)'], true),
  rule('ipc', 'none', 'Infection control & skin tests (not a sample)', ['mantoux*', 'efficacy testing', 'autoclaved*', 'bacteriological surveillance', 'sterility testing', 'bt', 'ct', 'bleeding time', 'clotting time'], true),
  rule('serum_first', 'sst', 'Serum tests named like a specimen', ['tissue transglutaminase', 'transglutaminase', 'serum bile acid', 'serum nmo', 'anti mog (serum)'], true),
  // ---- analytes (blood)
  rule('esr', 'esr', 'ESR', ['esr']),
  rule('cbc', 'edta', 'CBC / haematology', ['cbc', 'cbc esr', 'cbc & esr', 'cbc, esr', 'cbc with esr', 'cbc with mp', 'complete blood count', 'hb%', 'haemoglobin', 'hemoglobin', 'hb & hct', 'platelet', 'platelet count', 'wbc', 'tc dc', 'tc,dc', 'total count', 'pbf', 'blood film', 'peripheral blood film', 'reticulocyte*', 'malaria*', 'mp', 'hematocrit', 'pcv', 'eosinophil count', 'immature platelet', 'hb electrophoresis', 'bone marrow*', 'flow cytometry*', 'immunophenotyping*']),
  rule('hba1c', 'edta', 'HbA1c', ['hba1c', 'glycated', 'glycosylated']),
  rule('blood_group', 'edta', 'Blood group / cross match / Coombs', ['blood group*', 'rh typing', 'rh factor', 'abo', 'cross matching', 'coomb*', 'coom*', 'rh antibody']),
  rule('edta_special', 'edta', 'Plasma tests on EDTA (G6PD, ammonia, hormones, drug levels)', ['g6pd', 'glucose 6 phosphate*', 'ammonia', 'acth', 'plasma metanephrine*', 'plasma renin*', 'renin*', 'tacrolimus', 'cyclosporin*', 'factor v leiden', 'vitamin b1', 'thiamine', 'vitamin b6', 'homocysteine']),
  rule('molecular', 'edta', 'PCR / DNA / genetic tests (blood)', ['dna', 'rna', 'pcr', 'genotyp*', 'bcr', 'abl', 'jak2', 'jak-2', 'calr', 'mpn*', 'pml', 'kras', 'nras', 'braf', 'egfr (del', 't790m', 'ret', 'ros 1', 'met', 'brca', 'hla-b27', 'hla b27', 'mody', 'genexpert for hiv', 'viral load', 'hiv-1', 'zika', 'leptospira dna']),
  rule('heparin', 'heparin', 'Heparin (karyotype, QuantiFERON, POCT)', ['karyotype', 'chromosome analysis', 'cytogenetics', 'quantiferon*', 'ctnl', 'ctni', '(poct)']),
  rule('glucose', 'fluoride', 'Blood sugar', ['fbs', 'rbs', '2habf', '2 hours after breakfast', '2 hrs abf', 'blood sugar', 'glucose', 'plasma glucose', 'ogtt*', 'lactate', 'cbg', 'alcohol']),
  rule('coag', 'citrate', 'Coagulation', ['pt', 'pt/inr', 'pt-inr', 'pt & inr', 'prothrombin', 'prothrombin time', 'inr', 'aptt', 'd-dimer', 'd dimer', 'fibrinogen', 'coagulation', 'protein c', 'protein s', 'factor*', 'lupus anticoagulant', 'lupas anticoagulant', 'thrombin time', 'anti thrombin', 'antithrombin', 'fdp', 'von willebrand*', 'vwf']),
  rule('kidney', 'sst', 'Kidney function', ['creatinine', 'urea', 'bun', 'rft', 'renal function', 'kidney function', 'uric acid', 'electrolyte', 'sodium', 'potassium', 'chloride', 'calcium', 'phosphate', 'magnesium', 'egfr']),
  rule('liver', 'sst', 'Liver function', ['lft', 'liver function', 'sgpt', 'alt', 'sgot', 'ast', 'bilirubin', 'albumin', 'total protein', 'alkaline phosphatase', 'alp', 'ggt', 'amylase', 'lipase']),
  rule('lipid', 'sst', 'Lipid profile', ['lipid', 'cholesterol', 'triglyceride', 'hdl', 'ldl']),
  rule('thyroid', 'sst', 'Thyroid', ['tsh', 't3', 't4', 'ft3', 'ft4', 'thyroid']),
  rule('cardiac', 'sst', 'Cardiac markers', ['troponin', 'ck-mb', 'ckmb', 'cpk', 'ldh', 'nt-probnp', 'bnp']),
  rule('inflam', 'sst', 'CRP / inflammation', ['crp', 'procalcitonin', 'aso', 'ra factor', 'rheumatoid', 'ana', 'anti ccp']),
  rule('vitamins', 'sst', 'Vitamins & iron', ['vitamin d', 'vitamin b12', 'b12', 'folate', 'ferritin', 'iron', 'tibc', 'transferrin*', 'iron profile']),
  rule('hormones', 'sst', 'Hormones', ['beta hcg', 'b-hcg', 'prolactin', 'testosterone', 'cortisol', 'insulin', 'fsh', 'lh', 'estradiol', 'progesterone', 'psa', 'pth']),
  rule('serology', 'sst', 'Serology / viral markers', ['hbsag', 'anti hcv', 'hcv', 'hiv', 'vdrl', 'tpha', 'widal', 'dengue', 'ns1', 'typhidot', 'febrile antigen', 'kala azar', 'kala-azar', 'pivka*', 'des-gamma*', 'des gamma*', 'protein electrophoresis', 'anti ds dna', 'ds dna']),
  // not a sample: services, imaging, procedures — never "ask the lab"
  rule('not_sample', 'none', 'Not a sample (imaging, procedures, services)', ['ecg', 'x-ray', 'xray', 'usg', 'ultrasound*', 'echo*', 'ct scan', 'mri', 'dressing*', 'injection*', 'nebuli*', 'physio*', 'rehab*', 'consult*', 'visit*', 'nursing*', 'catheter*', 'cannula*', 'vaccin*', 'home care', 'home healthcare', 'service charge', 'oxygen', 'ng tube', 'suction', 'bp check', 'sample collection', 'collection charge', 'procedure*', 'bmd', 'bone mineral density', 'dexa', 'mammogra*', 'diet*', 'counsel*', 'breakfast', 'lunch', 'package*', 'checkup', 'check up', 'health check*', 'endoscop*', 'colonoscop*', 'spirometry', 'pft', 'eeg', 'emg', 'ncs', 'doppler', 'audiometry', 'dental*', 'eye test', 'vision test', 'registration*', 'fee', 'charge', 'admission*', 'bed charge', 'ambulance', 'transport*']),
]

/** an H360 department → tube, when no rule matched the name */
const DEPT_FALLBACK: [RegExp, TubeKey][] = [
  [/immunohisto|histopath/i, 'formalin'],
  [/cyto/i, 'slide'],
  [/haemat|hemat|molecular|flowcyto|transfusion/i, 'edta'],
  [/coag/i, 'citrate'],
  [/emergency/i, 'heparin'],
  [/microbio/i, 'sterile'],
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
  const custom = sr.filter((x) => !br.has(x.id)).map((x) => ({ ...x, custom: true }))
  const rules = [...custom, ...BUILTIN_TUBE_RULES.map((r) => sr.find((x) => x.id === r.id) ?? r)]
  return { tubes, rules }
}

export const isBuiltinTube = (k: string) => BUILTIN_TUBES.some((t) => t.key === k)
export const isBuiltinRule = (id: string) => BUILTIN_TUBE_RULES.some((r) => r.id === id)

// "MTB DNA -Pericardial Fluid" → "mtb dna pericardial fluid" (a loose dash is a separator; "d-dimer" keeps its dash)
const norm = (s: string) => ` ${s.toLowerCase().replace(/&amp;/g, '&').replace(/[^a-z0-9%/+-]+/g, ' ').replace(/(^|\s)-+|-+(\s|$)/g, ' ').replace(/\s+/g, ' ').trim()} `

/** the longest matching word among these rules */
function bestWord(n: string, rules: TubeRule[]): TubeRule | null {
  let best: { r: TubeRule; len: number; rank: number } | null = null
  for (const r of rules)
    for (const w of r.words ?? []) {
      const stem = String(w).trim().endsWith('*')
      const k = norm(String(w).replace(/\*+$/, '')).trim()
      if (!k) continue
      // whole words (a plural "s" too) · "stem*" = any word starting with the stem
      const hit = stem ? n.includes(` ${k}`) : n.includes(` ${k} `) || n.includes(` ${k}s `) || n.includes(` ${k}es `)
      // a higher rank wins (24-hour urine over urine); then the longest word
      const rank = r.rank ?? 0
      if (hit && (!best || rank > best.rank || (rank === best.rank && k.length > best.len))) best = { r, len: k.length, rank }
    }
  return best?.r ?? null
}

/**
 * The tube for one test. Order: an admin's rule (H360 code, then words) → the H360 lab catalog (every lab item by code
 * and name, lib/tubes-h360.ts) → specimen words (urine, CSF, tissue, swab…) → analyte words (CBC, creatinine…) → the
 * H360 department.
 */
export function ruleFor(test: { name: string; code?: string | null; dept?: string | null }, rules: TubeRule[], opts: { noCatalog?: boolean } = {}): { tube: TubeKey | 'none' | null; rule?: TubeRule; how: 'code' | 'word' | 'catalog' | 'dept' | 'none' } {
  const active = rules.filter((r) => r.active !== false)
  const code = String(test.code ?? '').trim()
  if (code) {
    const byCode = active.find((r) => r.codes?.includes(code))
    if (byCode) return { tube: byCode.tube, rule: byCode, how: 'code' }
  }
  const n = norm(test.name)
  const own = bestWord(n, active.filter((r) => r.custom))
  if (own) return { tube: own.tube, rule: own, how: 'word' }
  // a few built-ins know better than the catalog (Pap smear → its kit, not plain slides)
  const top = bestWord(n, active.filter((r) => r.top && !r.custom))
  if (top) return { tube: top.tube, rule: top, how: 'word' }
  const cat = opts.noCatalog ? null : (code && H360_LAB_BY_CODE[code]) || H360_LAB_BY_NAME[n.trim()]
  if (cat) return { tube: cat, how: 'catalog' }
  const spec = bestWord(n, active.filter((r) => r.first && !r.custom))
  if (spec) return { tube: spec.tube, rule: spec, how: 'word' }
  const an = bestWord(n, active.filter((r) => !r.first && !r.custom))
  if (an) return { tube: an.tube, rule: an, how: 'word' }
  if (test.dept) for (const [re, t] of DEPT_FALLBACK) if (re.test(test.dept)) return { tube: t, how: 'dept' }
  return { tube: null, how: 'none' }
}

/** the same name normalisation the catalog table uses */
export const tubeNameKey = (s: string) => norm(s).trim()

export type TubeNeed = { tube: Tube; tests: string[]; count: number }

/** The tube actually used: a switched-off tube hands over to its "use instead" tube (a short chain at most). */
export function useTube(key: TubeKey, tubes: Tube[]): Tube | null {
  let t = tubes.find((x) => x.key === key)
  for (let i = 0; t && t.active === false && i < 3; i++) t = t.useInstead ? tubes.find((x) => x.key === t!.useInstead) : undefined
  return t && t.active !== false ? t : null
}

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
    const def = tube ? useTube(tube, cfg.tubes) : null
    if (!def) {
      unknown.push(name)
      continue
    }
    const need = byKey.get(def.key) ?? { tube: def, tests: [], count: 1 }
    need.tests.push(name)
    byKey.set(def.key, need)
  }
  // one serum tube (gel or plain) holds about a dozen chemistry tests; past that, a second one
  for (const n of byKey.values()) if ((n.tube.key === 'sst' || n.tube.key === 'plain') && n.tests.length > 12) n.count = Math.ceil(n.tests.length / 12)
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
  shape: z.enum(['tube', 'bottle', 'container', 'swab', 'slide', 'syringe']),
  note: z.string().trim().max(400).optional(),
  emoji: z.string().trim().min(1).max(4),
  active: z.boolean(),
  use: z.string().trim().max(240).optional(),
  useInstead: z.string().trim().max(30).optional(),
})
export const TubeRuleInput = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(80),
  words: z.array(z.string().trim().min(1).max(60)).max(80),
  codes: z.array(z.string().trim().min(1).max(40)).max(60),
  tube: z.string().trim().min(1).max(30),
  active: z.boolean(),
  // kept when a built-in rule is edited
  first: z.boolean().optional(),
  rank: z.number().int().min(0).max(9).optional(),
  top: z.boolean().optional(),
})
export const TubeConfigInput = z.object({ tubes: z.array(TubeInput).max(40), rules: z.array(TubeRuleInput).max(200) })
