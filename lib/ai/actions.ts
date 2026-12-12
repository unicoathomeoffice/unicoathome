// AI writing help: the actions (menu items), which boxes they suit, their fixed prompts and answer caps. Client-safe —
// the menu reads the labels; the server builds the call from the same prompts. Every action runs only on a click.

/** what a text box is for — picks the suggested actions */
export type AiContext = 'complaint' | 'notes' | 'remarks' | 'reason' | 'message' | 'template' | 'instructions' | 'report' | 'general'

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
}

export const AI_RULES =
  'You are the writing assistant of Unico Hospitals Home Care, Family Medicine Department, Dhaka. You help hospital staff write. Rules: keep every fact, name, number, date, time, dose and placeholder exactly as given (placeholders look like [PATIENT], [PHONE_1], [UHID], [ADDRESS], [STAFF_1] or {patientName}); never invent findings, diagnoses, doses, results or promises; if something is unclear keep it as it is; write plain, clear English unless told otherwise; output ONLY the final text — no explanation, no quotes, no headings, no markdown except *bold* where WhatsApp formatting is asked.'

const a = (id: AiActionId, label: string, sub: string, group: AiAction['group'], prompt: string, cap: AiAction['cap'], memo: boolean, ctx: AiContext[], heavy = false): AiAction => ({ id, label, sub, group, prompt, cap, memo, for: ctx, ...(heavy ? { heavy } : {}) })
const ALL: AiContext[] = ['complaint', 'notes', 'remarks', 'reason', 'message', 'template', 'instructions', 'report', 'general']

export const AI_ACTIONS: AiAction[] = [
  a('improve', 'Improve writing', 'Clear and professional, same meaning', 'fix', 'Improve this text: fix grammar and spelling, make it clear and professional. Keep the meaning and about the same length.', { x: 1.3, min: 120, max: 700 }, true, ALL),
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
  a('summary', 'Summarise this visit', '5 lines: who, what, when, team, status', 'tools', 'Summarise this home care visit in at most 5 short lines for a coordinator: patient (by placeholder), service, time, team, status and anything that needs attention. Use only the facts given.', { x: 1, min: 150, max: 250 }, false, ['general'], true),
  a('handover', 'Handover note', 'For the next shift / coordinator', 'tools', 'Write a short handover note for the next shift from these visit facts: what was done, what is pending, red flags, next steps. Only the facts given.', { x: 1, min: 150, max: 250 }, false, ['general'], true),
  a('followup', 'Follow-up message', 'Draft to the patient after the visit', 'tools', 'Draft a short, polite follow-up WhatsApp message to the patient\'s family after this home visit: thank them, remind any advice or next visit given in the facts, and give the hotline placeholder {hospitalPhone}. Only the facts given.', { x: 1, min: 120, max: 250 }, false, ['message'], true),
  a('visit_write', 'Write from the visit data', 'Drafts this part from vitals, checklist and notes', 'tools', 'Write this part of the visit report from the visit facts given (vitals, checklist, notes, medicines). Clinical, concise, only the facts given.', { x: 1, min: 150, max: 400 }, false, ['report'], true),
  a('reply', 'Suggest a reply', 'From the last messages of the chat', 'tools', 'Suggest one short, polite reply from the hospital to the last message in this WhatsApp chat. Do not promise anything not in the chat. Output only the reply.', { x: 1, min: 80, max: 200 }, false, ['message'], true),
]

export const aiAction = (id: string) => AI_ACTIONS.find((x) => x.id === id)

/** actions shown in a box's menu: its suggested ones first, then the rest (visit tools only where they belong) */
export function actionsFor(context: AiContext, off: string[] = []): AiAction[] {
  const box = AI_ACTIONS.filter((x) => !['summary', 'handover', 'followup', 'reply'].includes(x.id) && (x.id !== 'visit_write' || context === 'report') && (x.id !== 'template' || context === 'template') && !off.includes(x.id))
  return [...box.filter((x) => x.for.includes(context)), ...box.filter((x) => !x.for.includes(context))]
}

/** answer cap in tokens for an input of `chars` characters (about 4 characters per token) */
export function capTokens(act: AiAction, chars: number, economy = false) {
  const t = Math.ceil(chars / 4)
  const v = Math.max(act.cap.min, Math.min(act.cap.max, Math.ceil(t * act.cap.x)))
  return economy ? Math.max(60, Math.floor(v * 0.67)) : v
}

/** a rough cost estimate before a big call (US$) */
export function estimateUsd(act: AiAction, chars: number, prices: { input: number; output: number }) {
  const inTok = Math.ceil(chars / 4) + 180
  const outTok = capTokens(act, chars) * 0.7
  return (inTok * prices.input + outTok * prices.output) / 1_000_000
}
