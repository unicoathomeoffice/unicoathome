// Home care visit checklists — printable paper forms per service (Settings → Visit checklists; print pages under
// /print/checklist). Separate from the short tick list staff tick in the app (ServiceType.checklist): these are the
// full clinical forms a team can carry on paper, fill by pen and use offline.
// Built-in forms live here; an admin's edits are saved in Settings (key `checklistForms`) and laid over them.
import { z } from 'zod'

export type CkKind = 'tick' | 'yesno' | 'text'
export type CkItem = { id: string; label: string; kind: CkKind; unit?: string; hint?: string; critical?: boolean }
export type CkSection = { id: string; title: string; items: CkItem[] }
export type CkForm = {
  id: string
  name: string
  /** service type codes this form is for */
  services: string[]
  /** also for any other service in these categories (Doctor · Nursing · Lab · Physio · Other) that has no form of its own */
  categories: string[]
  /** print the shared sections (before leaving, arrival & safety, infection control, leaving the home, handover) */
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

// tiny builders for the built-in lists: t = tick, yn = Yes / No / N.A., tx = answer line (with a unit)
const t = (label: string, critical = false): CkItem => ({ id: slug(label), label, kind: 'tick', ...(critical ? { critical } : {}) })
const yn = (label: string, critical = false): CkItem => ({ id: slug(label), label, kind: 'yesno', ...(critical ? { critical } : {}) })
const tx = (label: string, unit = '', hint = ''): CkItem => ({ id: slug(label), label, kind: 'text', ...(unit ? { unit } : {}), ...(hint ? { hint } : {}) })
const sec = (title: string, items: CkItem[]): CkSection => ({ id: slug(title), title, items })
const form = (id: string, name: string, services: string[], categories: string[], sections: CkSection[], common = true): CkForm => ({ id, name, services, categories, common, sections, active: true })

const vitals = (extra: CkItem[] = []) =>
  sec('Vital signs', [tx('Blood pressure', 'mmHg'), tx('Pulse', '/min'), tx('Temperature', '°F'), tx('SpO₂', '%'), tx('Respiratory rate', '/min'), ...extra])

export const BUILTIN_FORMS: CkForm[] = [
  form(
    COMMON_ID,
    'Shared sections (every visit)',
    [],
    [],
    [
      sec('Before leaving the hospital', [
        t('Visit confirmed with patient / attendant by phone'),
        t('Address, landmark and route checked'),
        t('Bag packed as per the bag list', true),
        t('Medicines / vaccines / tests checked against the request'),
        t('ID card worn'),
        t('PPE: gloves, mask, apron, hand rub'),
        t('Phone charged · app opened · journey started'),
      ]),
      sec('On arrival & safety', [
        t('Introduced self, showed ID card'),
        t('Patient identity checked with 2 identifiers (name + age / UHID)', true),
        t('Purpose of the visit explained, verbal consent taken', true),
        yn('Known allergies', true),
        tx('Allergy details'),
        yn('Home safe to work in (pets, lighting, space, hazards)'),
        t('Checked in on the app at the home'),
      ]),
      sec('Infection control', [t('Hand hygiene before patient contact', true), t('Clean work area / sterile field prepared'), t('Gloves / mask used'), t('Sharps put in the sharps box', true), t('Clinical waste bagged and brought back'), t('Hand hygiene after patient contact', true)]),
      sec('Before leaving the home', [
        t('Patient comfortable and safe'),
        t('Findings and next steps explained to patient / attendant'),
        t('Red-flag signs explained — when to call'),
        t('Hotline / emergency number given'),
        tx('Next visit / follow-up date'),
        yn('Payment collected'),
        tx('Amount collected', 'Tk'),
        t('Checked out on the app'),
      ]),
      sec('Handover at the hospital', [t('Samples / documents handed over'), t('Consumables used noted'), t('Equipment returned and cleaned'), yn('Any incident or complaint'), tx('Incident details')]),
    ],
    false,
  ),
  {
    ...form('doctor', "Doctor's consultation", ['DOCTOR_VISIT'], ['Doctor'], [
      sec('History', [
        t('Chief complaint and duration'),
        t('History of present illness (onset, course)'),
        t('Past medical / surgical history'),
        t('Current medicines reviewed (brought / shown)', true),
        t('Previous reports and prescriptions reviewed'),
        t('Family history'),
        yn('Smoking / tobacco / betel leaf'),
        yn('Recent hospital admission (last 3 months)'),
        tx('Main complaint'),
        tx('Duration'),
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
      vitals([tx('Random blood sugar', 'mmol/L'), tx('Weight', 'kg'), tx('Height', 'cm'), tx('Pain score', '/10'), tx('GCS', '/15'), tx('Postural BP (lying / standing)', 'mmHg')]),
      sec('General examination', [yn('Anaemia'), yn('Jaundice'), yn('Cyanosis'), yn('Oedema'), yn('Dehydration'), yn('Lymph nodes enlarged'), tx('Consciousness / orientation')]),
      sec('Systemic examination', [tx('Cardiovascular (CVS)'), tx('Respiratory (RS)'), tx('Abdomen'), tx('Nervous system (CNS)'), tx('Musculoskeletal / joints'), tx('Skin / pressure areas'), t('Local examination where needed'), tx('Key findings')]),
      sec('Elderly / home assessment', [
        yn('Fall risk (falls, unsteady walking)'),
        yn('Memory problem / confusion'),
        yn('Pressure sore present'),
        yn('Swallowing difficulty'),
        yn('Urine / stool incontinence'),
        yn('Low mood / poor sleep'),
        tx('Mobility (independent / stick / walker / bed-bound)'),
        tx('Who cares for the patient'),
      ]),
      sec('Medicine review', [
        t('Allergies rechecked before prescribing', true),
        t('Duplicate / interacting medicines checked'),
        t('Doses checked for kidney / liver function'),
        t('Medicines stopped / changed told to the attendant'),
        yn('Taking medicines regularly'),
        tx('Medicines stopped'),
      ]),
      sec('Plan', [
        tx('Provisional diagnosis'),
        t('Prescription written / e-Rx sent', true),
        t('Tests advised'),
        tx('Tests'),
        t('Procedure done at home (injection, dressing, catheter…)'),
        t('Nursing / physiotherapy care advised'),
        yn('Specialist referral needed'),
        yn('Hospital admission needed', true),
        t('Diet and lifestyle advice given'),
        t('Patient / attendant counselled, questions answered'),
        t('Medical certificate / sick note given'),
        tx('Follow-up date'),
        tx('Next visit type (doctor / nurse / tele-consult)'),
      ]),
      sec('Communication', [t('Consultant / HOD informed (if serious)'), t('Prescription photo uploaded to the app'), t('Family given a copy of the prescription')]),
    ]),
    rx: true,
  },
  form('nursing', 'Nursing care visit', ['NURSING'], ['Nursing'], [
    vitals([tx('Random blood sugar', 'mmol/L'), tx('Pain score', '/10')]),
    sec('Nursing assessment', [yn('Conscious and oriented'), yn('Pressure areas intact'), yn('Eating and drinking well'), yn('Urine / bowel normal'), yn('Fall risk'), tx('Skin / other findings')]),
    sec('Care given', [t('Medicines given as per prescription', true), t('Hygiene care (bed bath / mouth / hair)'), t('Position changed / pressure area care'), t('Feeding / fluids assisted'), t('Catheter / tube / line checked')]),
    sec('Education & records', [t('Attendant taught care and danger signs'), t('Intake / output chart updated'), t('Nursing notes written')]),
  ]),
  form('injection_iv', 'Injection / IV infusion', ['INJECTION_IV'], [], [
    sec('Before giving', [
      t('Valid prescription seen', true),
      t('Right patient · drug · dose · route · time', true),
      t('Expiry date and drug condition checked', true),
      yn('Drug allergy', true),
      tx('Drug name & dose'),
      tx('Batch no. / expiry'),
    ]),
    vitals(),
    sec('Procedure', [t('Aseptic technique used', true), tx('Site / vein used'), tx('Cannula size', 'G'), tx('Infusion rate', 'drops/min'), tx('Start time'), tx('End time'), t('Cannula flushed / removed, site dressed')]),
    sec('After', [t('Observed for 15 minutes after the dose', true), yn('Any reaction'), tx('Reaction details / action taken'), t('Sharps disposed safely', true), t('Given dose recorded')]),
  ]),
  form('wound', 'Wound dressing', ['WOUND_DRESSING'], [], [
    sec('Wound assessment', [
      tx('Wound site'),
      tx('Size (L × W × D)', 'cm'),
      tx('Wound type (surgical / pressure / diabetic / burn)'),
      yn('Signs of infection (redness, swelling, pus, smell)', true),
      tx('Exudate (none / low / moderate / heavy)'),
      tx('Pain score', '/10'),
      tx('Temperature', '°F'),
    ]),
    sec('Dressing', [t('Old dressing removed with clean gloves'), t('Cleaned with saline / prescribed solution'), t('Sterile field and technique', true), tx('Dressing material used'), t('Photo taken (with consent)')]),
    sec('After', [t('Patient taught to keep the dressing dry and clean'), t('Danger signs explained (fever, pus, bleeding)'), tx('Next dressing date')]),
  ]),
  form('sample', 'Sample collection', ['SAMPLE_COLLECTION'], ['Lab'], [
    sec('Before collection', [t('Tests checked against the request / prescription', true), yn('Fasting needed and followed'), tx('Last meal time'), t('Right tubes / containers ready (colour, count)'), t('Labels written: name, age, date, time', true)]),
    sec('Collection', [t('Patient ID checked before labelling', true), tx('Site of collection'), tx('Time collected'), tx('Number of tubes / containers'), yn('Difficult collection / more than one prick'), t('Pressure applied, site dressed')]),
    sec('Transport', [t('Samples kept upright in the carrier'), t('Cold chain kept (ice pack) where needed', true), tx('Time handed to the lab'), tx('Received by (lab)'), tx('Report expected on')]),
  ]),
  form('physio', 'Physiotherapy session', ['PHYSIO'], ['Physio'], [
    sec('Assessment', [tx('Pain score before', '/10'), tx('Range of movement (joint / degrees)'), tx('Muscle power (grade /5)'), yn('Can walk independently'), yn('Fall risk'), tx('Main problem / goal')]),
    sec('Treatment given', [t('Exercises (active / passive / resisted)'), t('Gait / balance training'), t('Breathing / chest physiotherapy'), t('Electrotherapy / heat (if used)'), tx('Duration', 'min'), tx('Pain score after', '/10')]),
    sec('Home programme', [t('Home exercises shown and practised'), t('Exercise sheet / video given'), t('Attendant taught safe transfers'), tx('Sessions done / planned'), tx('Next session date')]),
  ]),
  form('catheter_ng', 'Catheter / NG tube care', ['CATHETER_NG', 'NG_TUBE_INSERT'], [], [
    sec('Before', [t('Indication and order checked', true), tx('Device (Foley / NG / Ryle’s)'), tx('Size', 'Fr'), tx('Date of last change')]),
    sec('Procedure', [t('Aseptic technique used', true), t('Correct position checked (aspirate pH / urine flow)', true), tx('Balloon water', 'ml'), tx('Residual / urine drained', 'ml'), t('Tube secured and labelled with date')]),
    sec('After', [yn('Pain, bleeding or blockage'), t('Bag / feeding care taught to attendant'), tx('Next change due')]),
  ]),
  form('post_op', 'Post-operative care', ['POST_OP'], [], [
    vitals([tx('Pain score', '/10')]),
    sec('Surgical site', [tx('Operation & date'), yn('Wound clean and dry'), yn('Signs of infection', true), t('Drain / stitches checked'), tx('Drain output', 'ml')]),
    sec('Recovery', [yn('Moving / walking as advised'), yn('Eating and drinking'), yn('Passing urine and stool'), t('Post-op medicines taken as prescribed', true), yn('Red flags: fever, bleeding, breathlessness, calf pain', true)]),
    sec('Plan', [t('Wound care taught'), tx('Stitch removal / review date'), t('Surgeon informed of any problem')]),
  ]),
  form('palliative', 'Elderly / palliative care', ['PALLIATIVE'], [], [
    vitals([tx('Pain score', '/10')]),
    sec('Comfort assessment', [yn('Pain controlled'), yn('Breathlessness'), yn('Nausea / vomiting'), yn('Constipation'), yn('Pressure sores'), yn('Confusion / agitation'), tx('Sleep and appetite')]),
    sec('Care given', [t('Pain medicines given as prescribed', true), t('Mouth care · skin care · position change'), t('Feeding / fluids helped'), t('Emotional support to patient')]),
    sec('Family', [t('Family counselled'), t('Care plan / wishes discussed'), t('Carer taught daily care'), tx('Concerns raised by the family')]),
  ]),
  form('vaccination', 'Vaccination', ['VACCINATION'], [], [
    sec('Before', [
      t('Vaccine matches the order / schedule', true),
      tx('Vaccine name & dose no.'),
      tx('Batch no.'),
      tx('Expiry date'),
      t('Cold chain kept (2–8 °C)', true),
      yn('Fever or illness today'),
      yn('Previous reaction to a vaccine', true),
    ]),
    sec('Giving', [tx('Site (left / right deltoid / thigh)'), tx('Route (IM / SC / oral)'), tx('Time given'), t('Sharps disposed safely', true)]),
    sec('After', [t('Observed 15 minutes', true), yn('Any reaction'), t('Vaccination card updated'), tx('Next dose date')]),
  ]),
  form('health_check', 'Health check package', ['HEALTH_CHECK'], [], [
    vitals([tx('Height', 'cm'), tx('Weight', 'kg'), tx('BMI'), tx('Random blood sugar', 'mmol/L')]),
    sec('Tests', [t('ECG done'), t('Blood samples collected (see sample list)'), t('Urine sample collected'), tx('Other tests')]),
    sec('Close', [t('Report delivery explained'), tx('Report expected on')]),
  ]),
  form('oxygen_neb', 'Oxygen / nebulisation', ['OXYGEN_NEB'], [], [
    sec('Before', [tx('SpO₂ before', '%'), tx('Respiratory rate', '/min'), t('Prescription / flow rate checked', true), t('Cylinder / concentrator checked (level, leak)'), t('No smoking / open flame near oxygen', true)]),
    sec('Treatment', [tx('Device (mask / nasal prong / nebuliser)'), tx('Flow rate', 'L/min'), tx('Drug & dose (nebulisation)'), tx('Duration', 'min')]),
    sec('After', [tx('SpO₂ after', '%'), yn('Breathing easier'), t('Mask / nebuliser cleaned'), t('Attendant taught safe oxygen use')]),
  ]),
  form('ecg', 'ECG at home', ['ECG_HOME'], [], [
    sec('Before', [t('Request checked'), t('Machine charged, paper / electrodes ready'), t('Patient lying flat and relaxed, chest exposed with privacy')]),
    sec('Recording', [t('12 leads placed correctly', true), t('Clean tracing without artefact'), tx('Time recorded'), yn('Chest pain at the time', true)]),
    sec('After', [t('Tracing labelled with name, age, date, time'), t('Tracing uploaded / photo sent'), yn('Urgent doctor review needed', true)]),
  ]),
  form(GENERAL_ID, 'General home visit', [], ['Other'], [vitals(), sec('Visit', [tx('Reason for the visit'), t('Service done as requested'), tx('Findings'), tx('Advice given')])]),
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

const Item = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1, 'Write the item').max(160),
  kind: z.enum(['tick', 'yesno', 'text']),
  unit: z.string().trim().max(20).optional(),
  hint: z.string().trim().max(120).optional(),
  critical: z.boolean().optional(),
})
const Section = z.object({ id: z.string().trim().min(1).max(60), title: z.string().trim().min(1, 'Name the section').max(80), items: z.array(Item).max(40) })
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
