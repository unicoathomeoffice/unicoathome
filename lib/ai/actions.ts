// AI writing help: the actions (menu items), which boxes they suit, their fixed prompts and answer caps. Client-safe —
// the menu reads the labels; the server builds the call from the same prompts. Every action runs only on a click.

/** what a text box is for — picks the suggested actions */
/** 'patient' = written FOR a patient / family (Bangla first, per Settings → AI → Writing style) */
export type AiContext = 'complaint' | 'notes' | 'remarks' | 'reason' | 'message' | 'patient' | 'template' | 'instructions' | 'report' | 'general'

export type AiActionId =
  | 'improve'
  | 'spelling'
  | 'shorter'
  | 'longer'
  | 'polite'
  | 'friendly'
  | 'urgent'
  | 'apology'
  | 'whatsapp'
  | 'bullets'
  | 'complaint'
  | 'remarks'
  | 'clinical'
  | 'simple'
  | 'bangla_to_en'
  | 'en_to_bn'
  | 'check'
  | 'template'
  | 'custom'
  | 'summary'
  | 'handover'
  | 'followup'
  | 'visit_write'
  | 'reply'
  | 'for_patient'
  | 'team'
  | 'address_split'
  | 'report_write'
  | 'address_web'

export type AiAction = {
  id: AiActionId
  label: string
  sub: string
  group: 'fix' | 'tone' | 'shape' | 'clinical' | 'language' | 'tools'
  /** the instruction added after the shared rules (fixed text, so DeepSeek's cheaper cached-input price applies) */
  prompt: string
  /** answer cap: × the input length (tokens), with a floor and a ceiling */
  cap: { x: number; min: number; max: number }
  /** answered from learned memory when the same text comes again */
  memo: boolean
  /** heavy tools (visit digest / chat): admins only in economy mode */
  heavy?: boolean
  /** contexts where it is suggested first */
  for: AiContext[]
  /** rewrites the box text: may answer NO_CHANGE; an answer equal to the text is shown as "already fine" */
  rewrite?: boolean
}

export const AI_RULES =
  'You are the senior writing assistant of Unico Hospitals Home Care (Family Medicine Department, Dhaka, Bangladesh). You write like an experienced, courteous hospital coordinator: professional, warm, precise and easy to read. ' +
  'Rules: (1) Keep every fact, name, number, date, time, dose and placeholder exactly as given (placeholders look like [PATIENT], [PHONE_1], [UHID], [ADDRESS], [STAFF_1]); copy them unchanged. ' +
  '(2) Never invent findings, diagnoses, doses, results, times or promises; leave out what the facts do not say. ' +
  '(3) Write names in normal capitalisation (Mrs. Lolua Begum), never in all capitals. ' +
  '(4) Use the real hotline number and hospital name given in the facts — never write a placeholder such as {hospitalPhone}. ' +
  '(5) Output ONLY the final text: no preamble like "Here is", no explanation, no quotes, no markdown headings; for WhatsApp use *bold* labels and short lines. ' +
  '(6) English for staff and records unless the task says otherwise.'

const a = (id: AiActionId, label: string, sub: string, group: AiAction['group'], prompt: string, cap: AiAction['cap'], memo: boolean, ctx: AiContext[], heavy = false): AiAction => ({ id, label, sub, group, prompt, cap, memo, for: ctx, ...(heavy ? { heavy } : {}) })
const ALL: AiContext[] = ['complaint', 'notes', 'remarks', 'reason', 'message', 'template', 'instructions', 'report', 'general']

export const AI_ACTIONS: AiAction[] = [
  a('improve', 'Improve writing', 'Clear and professional, same meaning', 'fix', 'Improve this text: fix grammar and spelling, make it clearer, better ordered and professional. Keep the meaning; the length may change where that helps.', { x: 1.3, min: 120, max: 1200 }, true, ALL),
  a('spelling', 'Fix spelling only', 'Corrects spelling and grammar, keeps the wording', 'fix', 'Correct only spelling, grammar and punctuation. Keep the wording, order and length as close as possible.', { x: 1.1, min: 80, max: 600 }, true, ALL),
  a('shorter', 'Make shorter', 'Same facts, fewer words', 'shape', 'Make this shorter and tighter. Keep every fact.', { x: 0.8, min: 60, max: 400 }, true, ALL),
  a('longer', 'More detail', 'Fuller sentences (no new facts)', 'shape', 'Write this out in fuller, clearer sentences. Do not add any fact that is not in the text.', { x: 1.8, min: 150, max: 800 }, true, ['notes', 'remarks', 'report', 'message', 'instructions']),
  a('polite', 'Polite & formal', 'For patients, families and heads of department', 'tone', 'Rewrite in a polite, respectful, formal tone suitable for patients, families and senior doctors in Bangladesh.', { x: 1.3, min: 120, max: 600 }, true, ['message', 'template', 'reason']),
  a('friendly', 'Warm & friendly', 'Kind, caring tone', 'tone', 'Rewrite in a warm, kind and caring tone, still professional.', { x: 1.3, min: 120, max: 600 }, true, ['message', 'template']),
  a('urgent', 'Urgent', 'Short, clear, action first', 'tone', 'Rewrite as a short urgent message: the action needed first, then the key facts.', { x: 1, min: 80, max: 400 }, true, ['message', 'instructions']),
  a('apology', 'Apologetic', 'For a delay, change or cancellation', 'tone', 'Rewrite as a sincere, brief apology for the inconvenience, keeping the facts and any new time.', { x: 1.3, min: 120, max: 500 }, true, ['message', 'reason']),
  a('whatsapp', 'WhatsApp message', 'Tidy lines with *bold* labels', 'shape', 'Turn this into a tidy WhatsApp message: short lines, *bold* labels like *Patient:*, no emojis unless already there.', { x: 1.4, min: 150, max: 700 }, true, ['message', 'template', 'instructions']),
  a('bullets', 'Bullet points', 'One point per line', 'shape', 'Turn this into short bullet points, one fact or step per line, starting each with "• ".', { x: 1.2, min: 100, max: 600 }, true, ['notes', 'remarks', 'instructions', 'report']),
  a('complaint', 'Write as chief complaint', 'Clear complaint with duration', 'clinical', 'Rewrite these rough notes as a clear chief complaint: the main problems with their duration, in short clinical English (e.g. "Fever for 3 days, cough for 1 week"). Do not add diagnoses.', { x: 1, min: 80, max: 300 }, true, ['complaint']),
  a('remarks', 'Write as remarks', 'Concise clinical / admin remarks', 'clinical', 'Rewrite these rough notes as concise professional remarks for the record.', { x: 1, min: 80, max: 400 }, true, ['remarks', 'notes', 'reason']),
  a('clinical', 'Make it clinical', 'Medical wording for the record', 'clinical', 'Rewrite in concise clinical language suitable for a medical record, using standard terms and abbreviations only where common. Do not add findings.', { x: 1.2, min: 100, max: 600 }, true, ['notes', 'report', 'complaint', 'remarks']),
  a('simple', 'Explain in simple words', 'Plain language for the family', 'clinical', 'Explain this in simple, plain words a patient\'s family can understand. No medical jargon. Keep every instruction.', { x: 1.5, min: 120, max: 600 }, true, ['message', 'report', 'notes']),
  a('bangla_to_en', 'Bangla / Banglish → English', 'Staff type their way, the record stays English', 'language', 'The text is in Bangla or Banglish (Bangla written in English letters), possibly mixed with English. Translate it into clear English. Keep medical terms and names.', { x: 1.3, min: 100, max: 700 }, true, ALL),
  a('en_to_bn', 'Translate to Bangla (for the patient)', 'বাংলা — for a message to a patient', 'language', 'Translate into simple, polite Bangla (Bangla script) for a patient or family. Keep names, numbers, dates, times and placeholders exactly.', { x: 2.2, min: 150, max: 900 }, true, ['message', 'template']),
  a('check', 'Check before sending', 'Spelling, tone, missing facts — then a fixed version', 'fix', 'Check this message before it is sent. First line: "Issues:" then a short list of problems (spelling, unclear or rude wording, a missing patient name, date or time, a date or time that looks wrong) or "Issues: none". Then a line with only "---". Then the corrected message.', { x: 1.6, min: 200, max: 800 }, false, ['message', 'template']),
  a('template', 'Write a template', 'From a one-line description, keeps {placeholders}', 'tools', 'Write a short message template for hospital home care from the description given. Use only these placeholders where useful, written exactly with braces: {patientName} {date} {slot} {serviceType} {staffName} {address} {patientPhone} {hospitalPhone} {tests} {tubes}. Keep it short and polite.', { x: 3, min: 200, max: 400 }, false, ['template']),
  a('custom', 'Custom instruction…', 'Tell it what to do', 'tools', 'Follow the instruction given for this text.', { x: 1.6, min: 150, max: 800 }, true, ALL),
  // the report editor's "Write report with AI": the clinical parts as JSON, with analysis against earlier visits
  a(
    'report_write',
    'Write the visit report',
    'All clinical parts, compared with earlier visits',
    'tools',
    'Write the clinical parts of this home-care visit report for the medical record, from the visit facts, the earlier visits, the trends and the lab results given. Answer ONLY one JSON object: {"complaint":"","findings":"","assessment":"","plan":"","followup":""}. ' +
      'complaint = reason for the visit and relevant history (from the complaint, earlier visits and notes). ' +
      'findings = what was found and done at this visit: vital signs with units and whether each is normal or abnormal, steps completed, samples taken, lab results with abnormal ones named. ' +
      'assessment = a short analysis: compare this visit with the earlier visits using the numbers given (improving, stable or worse — e.g. "BP 150/90, higher than 140/85 on 3 Dec"), point out abnormal readings and results, and the clinical picture ONLY as far as the facts support — never a new diagnosis, never invented findings; if there are no earlier visits say it is the first visit on record. ' +
      'plan = advice and next steps from the facts (pending steps, results awaited, red flags to watch). ' +
      'followup = the next visit or review only if the facts give one, otherwise when to call the hospital. ' +
      'Each value: clear clinical English, 1–4 short sentences or lines starting with "• ". Use "" for a part the facts give nothing for. If "The report so far" is given, stay consistent with it and do not repeat it.',
    { x: 1, min: 500, max: 900 },
    false,
    ['report'],
    true,
  ),
  // the address finder reading web search results (like DeepSeek's website with Search on)
  a(
    'address_web',
    'Find the address on the web',
    'Village, union, upazila, landmarks from web results',
    'tools',
    'You get a Bangladeshi home address and web search results about it. From the results only, work out where the place is. Answer ONLY one line of JSON: {"place":"","union":"","upazila":"","district":"","landmarks":[],"queries":[],"note":""}. ' +
      'place = the village / mohalla / area name in its standard English spelling; union, upazila, district in standard English spelling; landmarks = up to 3 named places at or next to it that a driver can ask for (madrasa, school, mosque, bazar, union parishad office), exactly as named in the results; ' +
      'queries = up to 4 map searches, best first (a landmark with the upazila and district, the place with the union and upazila, the union with the upazila, the upazila with the district). note = one short line in English on what the results say, or "Not found in the results" — never invent a place the results do not mention.',
    { x: 1, min: 300, max: 420 },
    false,
    ['general'],
  ),
  // the address form's "Ask AI to split" (lib/address-parse.ts does it free first) — not in the text-box menus
  a(
    'address_split',
    'Split the address',
    'House, flat, road, area, landmark',
    'tools',
    'Split this home address in Bangladesh — usually Dhaka city, sometimes a village or town elsewhere (it may be English, Banglish or Bangla) — into its parts. Outside Dhaka: road = the village / para / road ("Village Chor Neyamot"), area = upazila and district ("Ramgati, Lakshmipur"), and the query names them with the district (no "Dhaka"). Answer ONLY one line of JSON: {"house":"","flat":"","road":"","area":"","landmark":"","query":"","alt":[]}. Correct misspelled Bangladeshi place names to their standard English spelling using your knowledge of the divisions, districts, upazilas, unions and villages of Bangladesh (e.g. "Borhan Sddin" → "Burhanuddin", "Soto Manika" → "Chhota Manika", "Chattagram" → "Chattogram", "Lokkhipur" → "Lakshmipur"), and add the district when the upazila is known. alt = up to 3 more map searches, best first: other common spellings of the village (e.g. "Choto Manika, Burhanuddin, Bhola"), then the union or upazila with the district (e.g. "Burhanuddin, Bhola"). query = the best one-line search to find this place on a map, in English, most findable part first (a known landmark or road, then the area), e.g. "Rajabazar Jame Masjid, East Rajabazar, Dhaka" — even when the address is incomplete or misspelled, correct the spelling of known Dhaka places. house = house / holding / plot number only (e.g. "68/A"); flat = flat / apartment and floor (e.g. "A4, 5th floor"); road = road, lane, block, sector and street name in English (e.g. "Road 11/A, Block C"); area = the Dhaka area or thana in English as commonly written (e.g. "Dhanmondi", "Mirpur 10", "Uttara Sector 4", "Bashundhara R/A"); landmark = a nearby place without the word near (e.g. "Abahani Field"). Translate Bangla words to English, keep numbers exact, leave a part empty if it is not in the text, never invent. ' +
      'Dhaka words: purbo / porbo / porbor / পূর্ব = East, poschim / পশ্চিম = West, uttor / উত্তর = North, dokkhin / দক্ষিণ = South — they belong to the area (e.g. "porbor rajabazar" → area "East Rajabazar"); bari / basha / বাড়ি = house; "124/ka" or "১২৪/ক" is the house number "124/Ka"; tola / তলা = floor; goli / gali / গলি = lane, rasta = road, mor / মোড় / chottor = junction; koborstan / কবরস্থান = graveyard, masjid / mosjid = mosque, mondir = temple, pukur = pond, math = field, bazar = market. ' +
      'A named place people would ask for (a mosque, graveyard, school, college, bazar, mor, bus stop, hospital) goes in landmark with its local name and the English word in brackets, e.g. "Koborstan (graveyard)", "Gudaraghat Mor (junction)"; "…er pashe / kache / samne" means near.',
    { x: 1, min: 260, max: 360 },
    true,
    ['general'],
  ),
  a(
    'summary',
    'Summarise this visit',
    'Clear labelled summary for the coordinator',
    'tools',
    'Write a clear visit summary for the coordinator. First line: *Visit summary* — the service and the date. Then one line each, only where the facts have something: *Patient:* name, age/sex · *When:* date and time · *Team:* names with designation · *Status:* where the visit stands / the outcome · *Clinical:* complaint, vitals with units, key findings · *Done:* what was completed · *Pending / next:* what is still open and the next step · *Attention:* red flags, abnormal vitals, cancellations, dues. Short, factual, no repetition, at most 9 lines.',
    { x: 1, min: 220, max: 380 },
    false,
    ['general'],
    true,
  ),
  a(
    'handover',
    'Handover note',
    'SBAR handover for the next shift',
    'tools',
    'Write a clinical handover note in SBAR form for the next shift or coordinator: *S — Situation:* who, what service, current status. *B — Background:* relevant history, complaint, allergies. *A — Assessment:* vitals with units, findings, what was done, concerns. *R — Recommendation:* pending tasks, follow-up, what to watch. Concise, professional, only the facts given.',
    { x: 1, min: 220, max: 400 },
    false,
    ['general'],
    true,
  ),
  a(
    'followup',
    'Follow-up message',
    'Warm, professional message to the family after the visit',
    'tools',
    'Write a warm, professional WhatsApp follow-up to the patient and family after this home visit. Greet them as instructed. Thank them for choosing Unico Home Care and trusting our team, name the service and the date in words, and add one to three short points of advice or next steps — only those present in the facts. Mention the next visit if the facts give one. Close with the hotline number from the facts and the signature. Under 120 words per language, short paragraphs, no clinical jargon.',
    { x: 1, min: 260, max: 420 },
    false,
    ['patient', 'message'],
    true,
  ),
  a(
    'team',
    'Message to the team',
    'WhatsApp brief for the care team',
    'tools',
    'Write a WhatsApp brief for the care team going on this home visit. First line: *Home visit* — service, date and time. Then one line each where the facts have it: *Patient:* name, age/sex · *Address:* full address line, landmark and map link · *Contact:* patient phone · *Service & tests:* · *Tubes to bring:* (one per line, as given) · *Notes:* complaint, allergies, instructions · *Transport:* car / pick-up time · *Team:* names. Short lines, no greeting paragraph, end with "Please confirm when you leave and when you reach."',
    { x: 1, min: 220, max: 420 },
    false,
    ['general'],
    true,
  ),
  a('visit_write', 'Write from the visit data', 'Drafts this part from vitals, checklist and notes', 'tools', 'Write this part of the visit report from the visit facts given (vitals with units, checklist, notes, medicines). Clinical, concise, well structured, only the facts given.', { x: 1, min: 150, max: 400 }, false, ['report'], true),
  a(
    'reply',
    'Suggest a reply',
    'From the last messages of the chat',
    'tools',
    'Write the hospital\'s next WhatsApp message in this chat. If the other person wrote last, answer them politely and helpfully. If the hospital wrote last, write a short, courteous follow-up that fits the conversation. Do not promise anything not in the chat; if something needs checking, say the team will confirm. Output only the message.',
    { x: 1, min: 120, max: 300 },
    false,
    ['message', 'patient'],
    true,
  ),
  a(
    'for_patient',
    'Write for the patient',
    'Polite message for the patient / family (Bangla first)',
    'tone',
    'Rewrite this as a polite, caring message from the hospital to the patient or family. Keep every fact, time and instruction; simple words, no jargon.',
    { x: 2, min: 200, max: 700 },
    true,
    ['patient'],
  ),
]

/** the box rewrites: they get REWRITE_TAIL (real improvements, tidy labelled messages, NO_CHANGE when nothing to fix) */
export const REWRITE: AiActionId[] = ['improve', 'spelling', 'shorter', 'longer', 'polite', 'friendly', 'urgent', 'apology', 'whatsapp', 'bullets', 'complaint', 'remarks', 'clinical', 'simple', 'bangla_to_en']
export const REWRITE_TAIL =
  ' Make real improvements, not a copy. If the text is a message of labelled lines (like *Patient:* value), keep that layout but tidy it: consistent labels in a sensible order, no repeated words or duplicate facts (e.g. "Unico car · Unico @ Home Car · driver Driver On Call" → "Unico car · driver on call"), normal capitalisation, no empty labels; add a one-line greeting or closing only when it is a message to people. ' +
  'If the text is a list of names, items, tests or services, present it as a clean list (one per line starting with "• "), with tidy brackets and spacing (e.g. "(45 Mins)" → "(45 min)"), normal capitalisation and codes kept, and never repeat a word or item. ' +
  'Always correct every spelling mistake, typo and grammar error, and turn broken or unclear phrases into clear, complete sentences with the most likely meaning (e.g. "patinet is very care" → "The patient is well cared for."). ' +
  'Answer exactly NO_CHANGE (and nothing else) ONLY when the text has no spelling, grammar or clarity problem at all AND already does what this task asks — never because the task seems not to suit the text; then give the closest helpful rewrite instead.'
for (const x of AI_ACTIONS) if (REWRITE.includes(x.id)) Object.assign(x, { rewrite: true, prompt: x.prompt + REWRITE_TAIL })

/** a message made of labelled lines (*Patient:* …) — a fact sheet for staff */
export const isLabelledSheet = (text: string) => (text.match(/^\s*\*[^*\n]{2,30}:\*/gm) ?? []).length >= 3
/** actions that don't fit a labelled fact sheet (hidden in the menu for one; the AI would only copy it back) */
export const SHEET_OFF: AiActionId[] = ['simple', 'clinical', 'complaint', 'remarks', 'longer', 'bullets', 'apology', 'urgent', 'friendly']
/** small fixes that matter for these actions even when only capitals / punctuation change */
export const EXACT_ACTIONS: AiActionId[] = ['spelling', 'improve', 'check']

/** tools / actions whose answer goes to a patient or family — the patient language rule applies */
export const PATIENT_FACING: AiActionId[] = ['followup', 'for_patient', 'en_to_bn']

export const aiAction = (id: string) => AI_ACTIONS.find((x) => x.id === id)

/** actions shown in a box's menu: its suggested ones first, then the rest (visit tools only where they belong) */
export function actionsFor(context: AiContext, off: string[] = []): AiAction[] {
  const box = AI_ACTIONS.filter((x) => !['summary', 'handover', 'followup', 'reply', 'team', 'address_split', 'report_write', 'address_web'].includes(x.id) && (x.id !== 'visit_write' || context === 'report') && (x.id !== 'template' || context === 'template') && !off.includes(x.id))
  return [...box.filter((x) => x.for.includes(context)), ...box.filter((x) => !x.for.includes(context))]
}

/** answer length setting → cap multiplier; Bangla script takes about twice the tokens */
export const LENGTH_X = { short: 0.7, standard: 1, detailed: 1.45 } as const

/** tokens in a text: about 4 Latin characters per token, but about one per Bangla / other script character */
export function tokEst(text: string) {
  let ascii = 0
  let other = 0
  for (const ch of text) ch.charCodeAt(0) < 128 ? ascii++ : other++
  return Math.ceil(ascii / 4 + other)
}

/** answer cap in tokens for an input (its text, or its length in characters) */
export function capTokens(act: AiAction, chars: number | string, economy = false, opts: { length?: keyof typeof LENGTH_X; bangla?: number } = {}) {
  const t = typeof chars === 'string' ? tokEst(chars) : Math.ceil(chars / 4)
  const v = Math.max(act.cap.min, Math.min(act.cap.max, Math.ceil(t * act.cap.x))) * LENGTH_X[opts.length ?? 'standard'] * (opts.bangla ?? 1)
  return Math.round(economy ? Math.max(60, v * 0.67) : v)
}

/** a rough cost estimate before a big call (US$) */
export function estimateUsd(act: AiAction, chars: number, prices: { input: number; output: number }) {
  const inTok = Math.ceil(chars / 4) + 180
  const outTok = capTokens(act, chars) * 0.7
  return (inTok * prices.input + outTok * prices.output) / 1_000_000
}
