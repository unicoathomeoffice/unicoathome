// Home care visit checklists — printable paper forms per service (Settings → Visit checklists; print pages under
// /print/checklist). Separate from the short tick list staff tick in the app (ServiceType.checklist): these are the
// full clinical forms a team can carry on paper, fill by pen and use offline.
// Built-in forms live here; an admin's edits are saved in Settings (key `checklistForms`) and laid over them.
//
// What makes them useful at the bedside: measurable answers (scores, sizes, times) instead of vague ticks, choices to
// circle (☐ None ☐ Low ☐ High), tables for what is given or collected (medicines, vitals over time, tubes), and the
// red-flag limits printed on the form so the nurse knows when to call the doctor or an ambulance.
import { z } from 'zod'

/** tick ☐ · yesno ☐Yes ☐No ☐N.A. · text answer line · choice ☐a ☐b ☐c · table (cols × rows to fill) · info (printed note / warning box) */
export type CkKind = 'tick' | 'yesno' | 'text' | 'choice' | 'table' | 'info'
export type CkItem = {
  id: string
  label: string
  kind: CkKind
  unit?: string
  hint?: string
  critical?: boolean
  /** choice: the boxes to tick */
  options?: string[]
  /** table: column headings */
  cols?: string[]
  /** table: empty rows to fill */
  rows?: number
  /** must be answered before check-out (on-screen checklist) */
  required?: boolean
  /** shown only when another Yes/No item of the same form has this answer, e.g. { item: 'red_flag_found', is: 'yes' } */
  showWhen?: { item: string; is: 'yes' | 'no' | 'na' }
  /** answer filled in to start with (text / choice / yesno) */
  default?: string
}
/** who: who fills the section on screen — staff on the visit, admins, or both (default) */
export type CkSection = { id: string; title: string; items: CkItem[]; who?: 'staff' | 'admin' | 'both' }
export type CkForm = {
  id: string
  name: string
  /** service type codes this form is for */
  services: string[]
  /** also for any other service in these categories (Doctor · Nursing · Lab · Physio · Other) that has no form of its own */
  categories: string[]
  /** print the shared sections (before leaving, arrival & safety, vitals & red flags, infection control, leaving the home, handover) */
  common: boolean
  sections: CkSection[]
  active: boolean
  /** print a blank prescription (Rx) page after the checklist — the doctor writes on it at the home */
  rx?: boolean
}

export const CK_CATEGORIES = ['Doctor', 'Nursing', 'Lab', 'Physio', 'Other']
export const COMMON_ID = 'common'
export const GENERAL_ID = 'general'

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40) || 'item'

// tiny builders for the built-in lists: t = tick, yn = Yes / No / N.A., tx = answer line (with a unit), ch = choice,
// tb = table, nb = printed note (critical = red warning box)
const t = (label: string, critical = false): CkItem => ({ id: slug(label), label, kind: 'tick', ...(critical ? { critical } : {}) })
const yn = (label: string, critical = false): CkItem => ({ id: slug(label), label, kind: 'yesno', ...(critical ? { critical } : {}) })
const tx = (label: string, unit = '', hint = ''): CkItem => ({ id: slug(label), label, kind: 'text', ...(unit ? { unit } : {}), ...(hint ? { hint } : {}) })
const ch = (label: string, options: string[], critical = false): CkItem => ({ id: slug(label), label, kind: 'choice', options, ...(critical ? { critical } : {}) })
const tb = (label: string, cols: string[], rows = 3): CkItem => ({ id: slug(label), label, kind: 'table', cols, rows })
const nb = (label: string, critical = false): CkItem => ({ id: slug(label.slice(0, 60)), label, kind: 'info', ...(critical ? { critical } : {}) })
const sec = (title: string, items: CkItem[]): CkSection => ({ id: slug(title), title, items })
const form = (id: string, name: string, services: string[], categories: string[], sections: CkSection[], common = true): CkForm => ({ id, name, services, categories, common, sections, active: true })

// shared pieces
const MEDS_GIVEN = tb('Medicines given', ['Medicine', 'Dose', 'Route', 'Time', 'Batch / expiry', 'Given by'], 4)
const RIGHTS = t('Checked before giving: right patient, medicine, dose, route, time, expiry', true)
const MOBILITY = ch('Mobility', ['Independent', 'Stick / walker', 'Needs 1–2 people', 'Bed-bound'])
const OBSERVED = ch('Observed after the dose', ['15 min', '30 min'], true)

export const BUILTIN_FORMS: CkForm[] = [
  form(
    COMMON_ID,
    'Shared sections (every visit)',
    [],
    [],
    [
      sec('Before leaving the hospital', [
        t('Last visit notes, prescription / discharge summary read', true),
        yn('Condition changed since booking (asked the attendant by phone)'),
        t('Bag packed as per the bag list in the app', true),
        t('Emergency items in the bag: BP machine, pulse oximeter, glucometer, thermometer, gloves, sharps box', true),
        t('Medicines / vaccines / consumables checked: name, dose, expiry'),
        t('Address, landmark and attendant’s phone confirmed'),
        t('ID card, PPE (gloves, mask, apron) and hand rub'),
        tx('Time left the hospital'),
      ]),
      sec('On arrival & safety', [
        tx('Time arrived'),
        t('Introduced self with name, designation and ID card'),
        t('Patient identified with 2 identifiers (name + age / UHID)', true),
        t('Visit explained, consent taken (patient or legal guardian)', true),
        yn('Known allergies', true),
        tx('Allergy details'),
        ch('Home environment', ['Safe', 'Stairs / poor light', 'Pets', 'No space / crowded', 'Aggressive person']),
        yn('Female attendant / chaperone present (intimate care or examination)'),
        t('Patient’s own medicines seen and matched with the prescription'),
      ]),
      sec('Vital signs & red flags', [
        tb('Vital signs', ['Time', 'BP mmHg', 'Pulse /min', 'Resp /min', 'SpO₂ %', 'Temp °F', 'RBS mmol/L', 'Pain /10'], 2),
        ch('Consciousness (AVPU)', ['Alert', 'Responds to voice', 'Responds to pain', 'Unresponsive'], true),
        nb(
          'CALL THE ON-DUTY DOCTOR NOW if: systolic BP < 90 or > 180 · pulse < 50 or > 120 · breathing > 24/min · SpO₂ < 92% (< 88% in COPD) · temperature ≥ 101 °F · blood sugar < 4 or > 20 mmol/L · new confusion or drowsiness · chest pain · heavy bleeding · fall with injury. CALL AN AMBULANCE (999) and stay with the patient if: unconscious or not breathing · fits · stroke signs (face drooping, arm weakness, slurred speech) · severe breathlessness.',
          true,
        ),
        yn('Red flag found', true),
        tx('Called (name) · time · advice given'),
      ]),
      sec('Infection control', [
        t('Hand hygiene before touching the patient and before any clean / sterile task', true),
        t('Hand hygiene after body fluid risk, after touching the patient and the surroundings', true),
        t('Clean surface / tray prepared; sterile items opened only when used'),
        t('Gloves changed between dirty and clean tasks'),
        t('Sharps into the sharps box straight after use — no recapping', true),
        t('Waste separated: sharps box · yellow bag (blood, dressings) · black bag (general) — taken back'),
        t('BP cuff, oximeter, stethoscope wiped with alcohol after use'),
      ]),
      sec('Before leaving the home', [
        t('Patient left safe and comfortable: bed rail up, phone / water / bell in reach'),
        t('Findings and plan explained; attendant repeated it back (teach-back)', true),
        t('Danger signs explained: when to call the hotline or go to emergency', true),
        t('Written advice / prescription copy left with the family'),
        tx('Next visit date & time'),
        ch('Payment', ['Cash', 'bKash / card', 'Due', 'Not needed']),
        tx('Amount collected', 'Tk'),
        t('All waste and sharps packed to take back'),
        tx('Time left the home'),
      ]),
      sec('Handover at the hospital', [
        t('Samples handed to the lab with time and the receiver’s name'),
        t('Visit entered in the app the same day: vitals, notes, photos, checklist', true),
        t('Used consumables noted; equipment cleaned, charged and returned'),
        t('Doctor / coordinator told about any red flag or change of plan'),
        yn('Incident, complaint or near miss'),
        tx('Incident details (also report it in the app)'),
      ]),
    ],
    false,
  ),
  {
    ...form('doctor', "Doctor's consultation", ['DOCTOR_VISIT'], ['Doctor'], [
      sec('History', [
        tx('Main complaint & duration'),
        t('History of present illness (onset, course, what makes it better / worse)'),
        t('Past medical / surgical history'),
        t('Current medicines reconciled with what the patient really takes', true),
        t('Previous reports and prescriptions reviewed'),
        t('Family history'),
        ch('Smoking / tobacco / betel leaf', ['Never', 'Current', 'Former']),
        yn('Hospital admission in the last 3 months'),
      ]),
      sec('Known conditions', [
        t('Diabetes'),
        t('Hypertension'),
        t('Heart disease (IHD / heart failure)'),
        t('Kidney disease (CKD)'),
        t('Asthma / COPD'),
        t('Stroke / neurological disease'),
        t('Thyroid disease'),
        t('Liver disease'),
        t('Cancer'),
        t('Dementia / memory problem'),
        tx('Other conditions'),
      ]),
      sec('Examination', [
        tx('Weight', 'kg'),
        tx('Height', 'cm'),
        tx('Postural BP (lying → standing)', 'mmHg'),
        tx('GCS', '/15'),
        ch('Pallor', ['No', 'Mild', 'Severe']),
        ch('Oedema', ['No', 'Ankle', 'Up to knee', 'Generalised']),
        ch('Jaundice', ['No', 'Yes']),
        ch('Hydration', ['Normal', 'Dry', 'Dehydrated']),
        tx('Heart (CVS)'),
        tx('Chest (RS)'),
        tx('Abdomen'),
        tx('Nervous system (CNS)'),
        tx('Joints / musculoskeletal'),
        tx('Skin / pressure areas'),
      ]),
      sec('Elderly & home assessment', [
        MOBILITY,
        ch('Falls in the last 6 months', ['None', '1', '2 or more']),
        ch('Memory / orientation', ['Normal', 'Forgetful', 'Confused', 'New confusion']),
        ch('Pressure areas', ['Intact', 'Red', 'Sore']),
        ch('Swallowing', ['Normal', 'Difficulty', 'Tube fed']),
        ch('Continence', ['Continent', 'Urine', 'Stool', 'Both']),
        ch('Mood / sleep', ['Good', 'Low mood', 'Poor sleep']),
        tx('Main carer at home'),
      ]),
      sec('Medicine review', [
        t('Allergies rechecked before prescribing', true),
        t('High-risk medicines checked: insulin, warfarin / blood thinners, opioids, digoxin, steroids', true),
        t('Duplicates and interactions checked'),
        t('Doses checked for kidney / liver function and age'),
        t('Stopped / changed medicines written and told to the attendant'),
        ch('Takes medicines regularly', ['Yes', 'Sometimes', 'No']),
      ]),
      sec('Plan', [
        tx('Diagnosis / impression'),
        t('Prescription written (Rx page) / e-Rx sent', true),
        tx('Tests advised'),
        ch('Decision', ['Continue home care', 'Specialist referral', 'Admit to hospital', 'Emergency transfer'], true),
        t('Diet, fluid and activity advice given'),
        t('Red flags explained to patient and attendant', true),
        tx('Follow-up date'),
        ch('Next visit by', ['Doctor', 'Nurse', 'Physiotherapist', 'Tele-consult']),
      ]),
      sec('Communication', [t('Consultant / HOD told the same day if serious'), t('Prescription photo uploaded to the app'), t('Family given a copy of the prescription')]),
    ]),
    rx: true,
  },
  form('nursing', 'Nursing care visit', ['NURSING'], ['Nursing'], [
    sec('Nursing assessment', [
      MOBILITY,
      tx('Pressure risk — Braden score', '/23', '≤ 12 high risk'),
      tx('Fall risk — Morse score', '', '≥ 45 high risk'),
      ch('Skin / pressure areas', ['Intact', 'Redness', 'Sore (stage ___)']),
      ch('Eating & drinking', ['Normal', 'Poor', 'Tube fed', 'Nil by mouth']),
      ch('Bowels', ['Normal', 'Constipated', 'Loose', 'Incontinent']),
      ch('Urine', ['Normal', 'Catheter', 'Incontinent', 'Low output']),
      tx('Last bowel movement (date)'),
    ]),
    sec('Care given', [
      t('Hygiene: bed bath / sponge, mouth, hair, nails'),
      t('Position changed; 2-hourly turning chart explained', true),
      t('Pressure areas checked and protected (heels, sacrum, hips)'),
      t('Feeding / fluids helped; head raised while feeding'),
      t('Catheter / tube / line checked: site, date, working'),
      t('Wound / dressing done (see wound form)'),
      t('Breathing exercises / mobilised safely'),
    ]),
    sec('Medicines', [RIGHTS, MEDS_GIVEN]),
    sec('Intake & output', [tb('Intake & output', ['Time', 'Oral / tube in (ml)', 'IV in (ml)', 'Urine (ml)', 'Other out (ml)'], 3)]),
    sec('Teaching & records', [t('Attendant shown how to turn, feed and keep the patient clean'), t('Teach-back done — attendant showed it back'), t('Turning / intake charts left at the home'), t('Nursing notes written in the app')]),
  ]),
  form('injection_iv', 'Injection / IV infusion', ['INJECTION_IV'], [], [
    sec('Before giving', [
      t('Doctor’s order / prescription seen: medicine, dose, route, frequency', true),
      RIGHTS,
      yn('Allergy to this medicine or a similar one', true),
      t('Anaphylaxis kit at hand: adrenaline 1 mg/ml, syringe, needle', true),
      t('Medicine checked: colour, particles, expiry; diluted as instructed'),
      t('Patient told what is given and why'),
    ]),
    sec('Medicines given', [MEDS_GIVEN]),
    sec('IV line (if used)', [
      tx('Cannula size', 'G'),
      tx('Site'),
      ch('Cannula site (VIP score)', ['0 — healthy', '1 — slight redness', '2+ — remove & re-site'], true),
      tx('Fluid & volume', 'ml'),
      tx('Rate', 'drops/min'),
      tx('Start → end time'),
      t('Line flushed; cannula secured with date, or removed with the tip intact'),
    ]),
    sec('After', [OBSERVED, yn('Any reaction (rash, itching, breathlessness, low BP)', true), tx('Reaction & action taken'), t('Sharps into the sharps box', true), t('Given dose entered in the app')]),
  ]),
  form('wound', 'Wound dressing', ['WOUND_DRESSING'], [], [
    sec('Wound assessment', [
      ch('Wound type', ['Pressure', 'Diabetic foot', 'Surgical', 'Burn', 'Leg ulcer', 'Other']),
      tx('Site'),
      tx('Size L × W × D', 'cm'),
      ch('Wound bed', ['Red (granulation)', 'Yellow (slough)', 'Black (necrotic)', 'Pink (healing)']),
      ch('Exudate amount', ['None', 'Low', 'Moderate', 'High']),
      ch('Exudate type', ['Clear', 'Blood-stained', 'Pus']),
      ch('Skin around', ['Healthy', 'Soggy (macerated)', 'Red / hot', 'Undermined']),
      yn('Bad smell'),
      yn('Signs of infection: spreading redness, heat, pus, fever', true),
      tx('Pain during dressing', '/10'),
    ]),
    sec('Dressing', [
      t('Hand hygiene and clean / sterile technique', true),
      t('Old dressing removed; cleaned with saline / prescribed solution'),
      tx('Dressing used'),
      t('Photo taken with consent: same angle, with a scale'),
      t('Pressure off the wound advised (turning, heel off-loading, footwear)'),
    ]),
    sec('Progress & plan', [ch('Since last visit', ['Better', 'Same', 'Worse — tell the doctor'], true), tx('Next dressing date'), t('Protein-rich diet and blood sugar control advised')]),
  ]),
  form('sample', 'Sample collection', ['SAMPLE_COLLECTION'], ['Lab'], [
    sec('Before collection', [
      t('Lab request checked: tests, patient name, age, UHID', true),
      ch('Fasting', ['Fasting 8–12 h', 'Not fasting', 'Not needed']),
      tx('Last meal time'),
      t('Right tubes ready and in date'),
      nb('Order of draw: blood culture → blue (citrate) → red / yellow (plain, gel) → green (heparin) → purple (EDTA) → grey (fluoride).'),
    ]),
    sec('Collection', [
      tb('Tubes / containers', ['Tube / container', 'Tests', 'Count', 'Labelled at the bedside ✓'], 4),
      tx('Time collected'),
      tx('Site'),
      yn('More than one prick needed'),
      t('Tubes gently inverted (not shaken); pressure 2 min, site dressed'),
      t('Labels matched with the patient before leaving', true),
    ]),
    sec('Transport to the lab', [ch('Kept', ['Room temperature', 'Cool box 2–8 °C', 'Away from light'], true), t('Tubes upright in a closed carrier'), tx('Time handed to the lab'), tx('Received by'), tx('Report expected on')]),
  ]),
  form('physio', 'Physiotherapy session', ['PHYSIO'], ['Physio'], [
    sec('Safety before starting', [
      tx('BP / pulse / SpO₂ before'),
      yn('Stop & tell the doctor: chest pain, new weakness, recent fall / fracture, calf pain or swelling (DVT)', true),
    ]),
    sec('Assessment', [
      tx('Pain before', '/10'),
      tb('Range of movement', ['Joint', 'Movement', 'Today (°)', 'Last visit (°)'], 3),
      tx('Muscle power (MRC)', '/5'),
      MOBILITY,
      tx('Timed Up and Go', 'sec', '> 14 s = fall risk'),
      tx('Goal for this week'),
    ]),
    sec('Treatment given', [t('Exercises: active / passive / resisted'), t('Gait and balance training'), t('Chest physiotherapy / breathing exercises'), t('Transfers: bed ↔ chair ↔ toilet'), tx('Duration', 'min'), tx('Pain after', '/10'), tx('BP / pulse after')]),
    sec('Home programme', [
      t('Exercises shown and the patient did them back', true),
      t('Exercise sheet / video given'),
      t('Attendant taught safe transfers'),
      t('Home hazards advised: loose rugs, bathroom grab bar, lighting'),
      tx('Sessions done / planned'),
      tx('Next session date'),
    ]),
  ]),
  form('catheter_ng', 'Catheter / NG tube care', ['CATHETER_NG', 'NG_TUBE_INSERT'], [], [
    sec('Before', [t('Doctor’s order and reason checked', true), tx('Device & size', 'Fr'), tx('Date inserted / last changed'), yn('Latex allergy')]),
    sec('Urinary catheter', [
      t('Inserted / changed with sterile technique', true),
      tx('Balloon water', 'ml'),
      tx('Urine drained', 'ml'),
      ch('Urine', ['Clear', 'Cloudy', 'Blood', 'Smelly']),
      t('Bag below the bladder, off the floor; catheter fixed to the thigh'),
      yn('Infection signs: fever, pain, cloudy or smelly urine', true),
    ]),
    sec('NG tube', [
      tx('Length mark at the nostril', 'cm'),
      t('Position confirmed before any feed: aspirate pH ≤ 5.5 (or X-ray)', true),
      t('Head raised 30–45° during feeds and 1 hour after', true),
      tx('Feed: type · amount · times'),
      t('Flushed with water before and after feeds / medicines'),
    ]),
    sec('After', [t('Attendant taught daily care and what to watch for'), tx('Next change due')]),
  ]),
  form('post_op', 'Post-operative care', ['POST_OP'], [], [
    sec('Operation', [tx('Operation & date'), tx('Surgeon'), tx('Discharge advice / special instructions')]),
    sec('Surgical site', [
      ch('Wound', ['Clean & dry', 'Ooze', 'Red / hot', 'Opened']),
      yn('Signs of infection: pus, spreading redness, fever', true),
      tx('Drain output (24 h) & colour', 'ml'),
      t('Stitches / clips / drain checked'),
      tx('Pain', '/10'),
    ]),
    sec('Recovery', [
      MOBILITY,
      yn('Calf pain or swelling (DVT)', true),
      yn('Breathlessness or chest pain', true),
      ch('Eating', ['Normal', 'Poor', 'Vomiting']),
      ch('Urine & bowels', ['Normal', 'Not passed urine', 'Constipated']),
      t('Post-op medicines taken: antibiotics, pain relief, blood thinner', true),
    ]),
    sec('Plan', [t('Wound care and bathing taught'), tx('Stitch removal date'), tx('Surgeon review date'), t('Surgeon told the same day about any problem')]),
  ]),
  form('palliative', 'Elderly / palliative care', ['PALLIATIVE'], [], [
    sec('Symptom scores (0 = none, 10 = worst)', [tx('Pain', '/10'), tx('Breathlessness', '/10'), tx('Nausea', '/10'), tx('Tiredness', '/10'), tx('Drowsiness', '/10'), tx('Anxiety', '/10'), tx('Appetite (10 = none)', '/10'), tx('Wellbeing', '/10')]),
    sec('Comfort care', [t('Mouth care and lips moist'), t('Skin care and position changed'), t('Bowels checked (constipation from pain medicines)'), t('Sleep and agitation checked'), t('Emotional / spiritual support offered')]),
    sec('Medicines', [t('Controlled medicines (morphine etc.) counted and recorded', true), MEDS_GIVEN]),
    sec('Family & plans', [
      t('Family counselled and questions answered'),
      t('Goals of care / patient’s wishes discussed'),
      ch('Resuscitation decision documented', ['DNR', 'Full care', 'Not yet discussed']),
      t('Carer strain checked; respite / support offered'),
      tx('Family concerns'),
    ]),
  ]),
  form('vaccination', 'Vaccination', ['VACCINATION'], [], [
    sec('Screening before the vaccine', [
      yn('Fever or acute illness today', true),
      yn('Serious reaction to a vaccine before', true),
      yn('Pregnant'),
      yn('Weak immunity, steroids or chemotherapy'),
      yn('Bleeding disorder or blood thinner'),
    ]),
    sec('Cold chain', [tx('Carrier temperature on arrival', '°C', 'must be 2–8 °C'), t('Vaccine checked: name, expiry, vial monitor (VVM)', true)]),
    sec('Vaccine given', [tb('Vaccine given', ['Vaccine', 'Dose no.', 'Batch', 'Expiry', 'Site', 'Route', 'Time'], 2), t('Anaphylaxis kit at hand', true)]),
    sec('After', [OBSERVED, yn('Any reaction (AEFI)', true), t('Vaccination card / certificate updated'), tx('Next dose date'), t('Advice: paracetamol for fever; a sore arm is normal')]),
  ]),
  form('health_check', 'Health check package', ['HEALTH_CHECK'], [], [
    sec('Measurements', [tx('Height', 'cm'), tx('Weight', 'kg'), tx('BMI', 'kg/m²'), tx('Waist', 'cm'), tx('Vision (if in package)')]),
    sec('Tests', [t('ECG done (see ECG form)'), t('Blood samples collected (see sample form)'), t('Urine sample collected'), tx('Other tests')]),
    sec('Close', [t('Package items all done — none missed', true), t('Report delivery and doctor review explained'), tx('Report expected on')]),
  ]),
  form('oxygen_neb', 'Oxygen / nebulisation', ['OXYGEN_NEB'], [], [
    sec('Before', [
      t('Prescription: flow rate and target SpO₂ checked', true),
      t('Cylinder level / concentrator working; spare available'),
      t('No smoking or open flame; 1.5 m away from heat', true),
      ch('Device', ['Nasal prongs', 'Face mask', 'Nebuliser', 'Concentrator']),
    ]),
    sec('Treatment', [tx('Flow rate', 'L/min'), tx('Nebulised drug & dose'), tx('Duration', 'min'), tx('SpO₂ before → after', '%'), tx('Breathing rate before → after', '/min'), yn('Breathing easier')]),
    sec('After', [t('Humidifier water changed'), t('Mask / nebuliser cleaned and dried'), t('Attendant taught safe oxygen use and when to call')]),
  ]),
  form('ecg', 'ECG at home', ['ECG_HOME'], [], [
    sec('Before', [t('Request checked'), t('Machine charged; paper and electrodes ready'), t('Patient lying flat and relaxed; chest exposed with privacy')]),
    sec('Recording', [t('12 leads placed correctly (V1–V6 positions checked)', true), t('Clean tracing without artefact'), tx('Time recorded'), yn('Chest pain at the time — call the doctor now', true)]),
    sec('After', [t('Tracing labelled: name, age, date, time'), t('Tracing photo sent to the doctor within 15 minutes', true), t('Previous ECG compared (if available)'), yn('Urgent doctor review needed', true)]),
  ]),
  form(GENERAL_ID, 'General home visit', [], ['Other'], [sec('Visit', [tx('Reason for the visit'), t('Service done as requested'), tx('Findings'), tx('Advice given')]), sec('Medicines (if given)', [MEDS_GIVEN])]),
]

const BUILTIN_IDS = new Set(BUILTIN_FORMS.map((f) => f.id))
export const isBuiltin = (id: string) => BUILTIN_IDS.has(id)

/** Saved forms over the built-ins: a built-in keeps its place and can be edited or switched off, never deleted. */
export function mergeForms(saved: CkForm[] | undefined | null): CkForm[] {
  const list = (saved ?? []) as CkForm[]
  const out = BUILTIN_FORMS.map((b) => list.find((s) => s.id === b.id) ?? b)
  for (const s of list) if (!BUILTIN_IDS.has(s.id)) out.push(s)
  return out
}

/** The forms to print for a visit's services: by service code, else by category, else the general form. */
export function formsFor(all: CkForm[], services: { code?: string; category?: string | null }[]): CkForm[] {
  const active = all.filter((f) => f.active && f.id !== COMMON_ID)
  const out: CkForm[] = []
  const add = (f?: CkForm) => f && !out.includes(f) && out.push(f)
  for (const s of services) {
    const byCode = active.find((f) => s.code && f.services.includes(s.code))
    const byCat = byCode ? null : active.find((f) => s.category && f.categories.includes(s.category))
    add(byCode ?? byCat ?? active.find((f) => f.id === GENERAL_ID) ?? undefined)
  }
  if (!out.length) add(active.find((f) => f.id === GENERAL_ID))
  return out
}

const words = z.array(z.string().trim().min(1).max(40)).max(10)
const Item = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1, 'Write the item').max(600),
  kind: z.enum(['tick', 'yesno', 'text', 'choice', 'table', 'info']),
  unit: z.string().trim().max(20).optional(),
  hint: z.string().trim().max(120).optional(),
  critical: z.boolean().optional(),
  options: words.optional(),
  cols: words.optional(),
  rows: z.number().int().min(1).max(12).optional(),
  required: z.boolean().optional(),
  showWhen: z.object({ item: z.string().trim().min(1).max(60), is: z.enum(['yes', 'no', 'na']) }).optional(),
  default: z.string().trim().max(200).optional(),
})
const Section = z.object({ id: z.string().trim().min(1).max(60), title: z.string().trim().min(1, 'Name the section').max(80), items: z.array(Item).max(40), who: z.enum(['staff', 'admin', 'both']).optional() })
export const CkFormInput = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(2, 'Name the checklist').max(80),
  services: z.array(z.string().max(40)).max(40),
  categories: z.array(z.string().max(20)).max(10),
  common: z.boolean(),
  sections: z.array(Section).max(20),
  active: z.boolean(),
  rx: z.boolean().optional(),
})

// ---------------------------------------------------------------- answers (the on-screen checklist)
/** tick → {done, at, by} · yesno → 'yes'|'no'|'na' · text / choice → string · table → rows of cells */
export type CkTick = { done: boolean; at?: string; by?: string }
export type CkValue = CkTick | string | string[][] | null
export type CkAnswers = Record<string, CkValue>

/** "<formId>.<sectionId>.<itemId>" — shared sections use the form id "common" */
export const answerKey = (formId: string, sectionId: string, itemId: string) => `${formId}.${sectionId}.${itemId}`

export type CkEntry = { key: string; form: CkForm; section: CkSection; item: CkItem }
/** Every item a visit's checklist holds: the shared sections (when a form uses them) and each form's own. */
export function checklistEntries(forms: CkForm[], common: CkForm | null): CkEntry[] {
  const out: CkEntry[] = []
  if (common && common.active !== false && forms.some((f) => f.common)) for (const s of common.sections) for (const i of s.items) out.push({ key: answerKey(COMMON_ID, s.id, i.id), form: common, section: s, item: i })
  for (const f of forms) for (const s of f.sections) for (const i of s.items) out.push({ key: answerKey(f.id, s.id, i.id), form: f, section: s, item: i })
  return out
}

/** answered? (info boxes never count) */
export function isAnswered(kind: CkKind, v: CkValue | undefined): boolean {
  if (v == null) return false
  if (kind === 'tick') return !!(v as CkTick).done
  if (kind === 'table') return Array.isArray(v) && (v as string[][]).some((row) => row.some((c) => String(c ?? '').trim()))
  return typeof v === 'string' && v.trim() !== ''
}

/** an item hidden by its "show only when" condition */
export function isHidden(e: CkEntry, answers: CkAnswers): boolean {
  const w = e.item.showWhen
  if (!w) return false
  return answers[answerKey(e.form.id, findSectionOf(e.form, w.item) ?? e.section.id, w.item)] !== w.is
}
const findSectionOf = (f: CkForm, itemId: string) => f.sections.find((s) => s.items.some((i) => i.id === itemId))?.id

/** done / total over the items that count (not info, not hidden); critical ★ and required ones separately */
export function checklistProgress(entries: CkEntry[], answers: CkAnswers) {
  const live = entries.filter((e) => e.item.kind !== 'info' && !isHidden(e, answers))
  const done = live.filter((e) => isAnswered(e.item.kind, answers[e.key]))
  const crit = live.filter((e) => e.item.critical)
  const req = live.filter((e) => e.item.required)
  return {
    done: done.length,
    total: live.length,
    critical: { done: crit.filter((e) => isAnswered(e.item.kind, answers[e.key])).length, total: crit.length },
    requiredMissing: req.filter((e) => !isAnswered(e.item.kind, answers[e.key])).map((e) => e.item.label),
  }
}

/** Check one answer against its item's kind (and options). Returns the cleaned value or throws a message. */
export function cleanAnswer(item: CkItem, v: unknown): CkValue {
  if (v == null || v === '') return null
  switch (item.kind) {
    case 'tick': {
      const t = v as CkTick
      if (typeof t !== 'object' || typeof t.done !== 'boolean') throw new Error(`"${item.label}": tick expected`)
      return { done: t.done, ...(t.at ? { at: String(t.at).slice(0, 40) } : {}), ...(t.by ? { by: String(t.by).slice(0, 80) } : {}) }
    }
    case 'yesno':
      if (!['yes', 'no', 'na'].includes(String(v))) throw new Error(`"${item.label}": Yes, No or N.A.`)
      return String(v)
    case 'choice':
      if (!(item.options ?? []).includes(String(v))) throw new Error(`"${item.label}": pick one of the options`)
      return String(v)
    case 'text':
      return String(v).slice(0, 1000)
    case 'table': {
      if (!Array.isArray(v)) throw new Error(`"${item.label}": table expected`)
      const cols = Math.max(1, item.cols?.length ?? 2)
      return (v as unknown[][]).slice(0, 30).map((row) => Array.from({ length: cols }, (_, k) => String((Array.isArray(row) ? row[k] : '') ?? '').slice(0, 200)))
    }
    default:
      return null
  }
}
