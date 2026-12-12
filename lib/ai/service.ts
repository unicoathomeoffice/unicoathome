import 'server-only'
import { z } from 'zod'
import { HomecareRequest, Patient, AiCall, AiMemory } from '../models'
import { getSettings } from '../settings'
import { can, STATUS_LABEL } from '../constants'
import { audit } from '../audit'
import { ApiError, bad, forbidden } from '../api'
import { memo } from '../memo'
import { date as fmtDate, time as fmtTime } from '../format'
import { AI_RULES, aiAction, capTokens, EXACT_ACTIONS, PATIENT_FACING, type AiActionId } from './actions'
import { chat, type ChatMessage } from './deepseek'
import { mask, unmask, type Known } from './privacy'
import { checkLimits, costOf, recordCall, AiLimit } from './usage'
import { commonFor, dictionaryFix, learn, learnExample, learnWords, memoryRejected, memoryUsed, normText, recall, sameText } from './memory'
import type { SessionUser } from '../auth'

type Meta = Parameters<typeof audit>[5]

// AI writing help. One click → one call to POST /api/v1/ai/write → aiWrite(). Order: learned answer (free) →
// limits → mask patient data → DeepSeek → unmask → record. Nothing here runs on its own.

export const AiWriteInput = z.object({
  action: z.string().max(30),
  text: z.string().max(4000).default(''),
  instruction: z.string().max(400).optional(),
  context: z.string().max(30).default('general'),
  requestId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  patientId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  /** "Suggest a reply": the last messages of the chat (who: text) */
  chat: z.array(z.object({ from: z.enum(['them', 'us']), text: z.string().max(300) })).max(6).optional(),
  /** "Ask AI instead" after a free memory answer: skip memory */
  fresh: z.boolean().optional(),
})

const VISIT_TOOLS: AiActionId[] = ['summary', 'handover', 'followup', 'visit_write', 'team', 'report_write']

/** "MIR SHAFIQUR RAHMAN" / "mrs. lolua begum" → "Mir Shafiqur Rahman" / "Mrs. Lolua Begum" (mixed-case names kept) */
export function titleCase(name?: string | null) {
  const n = String(name ?? '').trim()
  if (!n || (n !== n.toUpperCase() && n !== n.toLowerCase())) return n
  return n
    .toLowerCase()
    .split(/(\s+|-|\.)/)
    .map((w) => (/^(md|mst|mohd)$/.test(w) ? w[0].toUpperCase() + w.slice(1) : w ? w[0].toUpperCase() + w.slice(1) : w))
    .join('')
}

/** the names / numbers of a request or patient, to mask (names in proper case, so answers come back that way) */
export async function knownFor(requestId?: string, patientId?: string): Promise<{ known: Known; r: any | null; p: any | null }> {
  let r: any = null
  if (requestId) r = await HomecareRequest.findById(requestId).lean<any>()
  const pid = r?.patientId ?? patientId
  const p = pid ? await Patient.findById(pid).select('name uhid guardian address phone whatsapp allergies').lean<any>() : null
  let staff: string[] = []
  if (r) {
    const { withPeople } = await import('../services/requests')
    await withPeople([r])
    staff = [r.primaryStaff, ...(r.secondaryStaff ?? []), r.driver].filter(Boolean).map((x: any) => titleCase(x.name))
  }
  return {
    r,
    p,
    known: {
      patient: titleCase(r?.patientSnapshot?.name ?? p?.name),
      guardian: titleCase(p?.guardian?.name),
      requester: r?.requester?.type === 'RELATIVE' ? titleCase(r.requester.name) : undefined,
      staff,
      uhid: p?.uhid ?? r?.patientSnapshot?.uhid,
      requestNo: r?.requestNo,
      address: p?.address?.full ?? r?.patientSnapshot?.address,
    },
  }
}

/** a labelled digest of a visit for the visit tools — every fact a good message needs, no raw records */
export async function visitDigest(r: any, p: any | null, forPatient = false): Promise<string> {
  const g = (await getSettings()).general
  const ai = (await getSettings()).ai
  const v = r.visit ?? {}
  const vit = v.vitals ?? {}
  const ps = r.patientSnapshot ?? {}
  const { addressLine } = await import('../format')
  const team = [r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((x: any) => `${titleCase(x.name)}${x.designation ? ` (${x.designation})` : ''}`)
  const tubes = await (await import('../services/tubes')).tubesForRequest(r).catch(() => null)
  const tubeLines = tubes?.needs.length ? (await import('../tubes')).tubeLines(tubes.needs, tubes.unknown) : []
  const a = p?.address ?? {}
  const tr = r.transport ?? {}
  const done = (v.checklist ?? []).filter((c: any) => c.done).map((c: any) => c.label)
  const open = (v.checklist ?? []).filter((c: any) => !c.done).map((c: any) => c.label)
  const lines = [
    `Patient: ${titleCase(ps.name)}, ${ps.ageYears ?? '?'} years, ${ps.gender === 'F' ? 'female' : ps.gender === 'M' ? 'male' : ps.gender ?? ''}`,
    `Service: ${(r.services ?? []).map((x: any) => x.name).join(', ')}`,
    r.scheduledAt && `Date and time: ${fmtDate(r.scheduledAt)} at ${fmtTime(r.scheduledAt)}`,
    `Status: ${STATUS_LABEL[r.status as keyof typeof STATUS_LABEL] ?? r.status}`,
    `Team: ${team.join(', ') || 'not assigned yet'}`,
    `Address: ${addressLine(ps.address, a) || ps.area || ''}${a.landmark ? `, near ${a.landmark}` : ''}`,
    a.lat != null && a.lng != null && `Map: https://www.google.com/maps?q=${a.lat},${a.lng}`,
    ps.phone && `Patient phone: ${ps.phone}`,
    (r.tests ?? []).length + (r.testItems ?? []).length > 0 && `Tests: ${[...new Set([...(r.testItems ?? []).map((t: any) => t.name), ...(r.tests ?? [])])].join(', ')}`,
    tubeLines.length && `Tubes to bring:\n${tubeLines.join('\n')}`,
    tr.mode === 'UNICO_CAR' || tr.needed ? `Transport: Unico car${tr.pickupAt ? `, pick-up ${fmtTime(tr.pickupAt)}` : ''}${r.vehicle?.name ? `, ${r.vehicle.name}` : ''}${r.driver?.name ? `, driver ${titleCase(r.driver.name)}` : ''}` : 'Transport: own',
    r.clinical?.complaint && `Complaint: ${r.clinical.complaint}`,
    ((r.clinical?.allergies?.length ? r.clinical.allergies : p?.allergies) ?? []).length ? `Allergies: ${(r.clinical?.allergies?.length ? r.clinical.allergies : p.allergies).join(', ')}` : 'Allergies: none known',
    r.assignment?.instructions && `Instructions to the team: ${r.assignment.instructions}`,
    vit.recordedAt && `Vitals: ${[vit.bpSys && `BP ${vit.bpSys}/${vit.bpDia} mmHg`, vit.pulse && `pulse ${vit.pulse}/min`, vit.tempC && `temperature ${vit.tempC} °C`, vit.spo2 && `SpO2 ${vit.spo2}%`, vit.respRate && `respiration ${vit.respRate}/min`, vit.rbs && `blood sugar ${vit.rbs} mmol/L`, vit.painScore != null && `pain ${vit.painScore}/10`].filter(Boolean).join(', ')}`,
    done.length && `Done during the visit: ${done.join(', ')}`,
    open.length && `Not done yet: ${open.join(', ')}`,
    (v.medications ?? []).length && `Medicines given: ${(v.medications ?? []).map((m: any) => [m.drug, m.dose, m.route].filter(Boolean).join(' ')).join('; ')}`,
    v.notes?.clinical && `Clinical notes: ${String(v.notes.clinical).slice(0, 600)}`,
    v.notes?.nursing && `Nursing notes: ${String(v.notes.nursing).slice(0, 600)}`,
    v.remarks && `Remarks / advice: ${String(v.remarks).slice(0, 400)}`,
    r.timeline?.checkInAt && `Arrived ${fmtTime(r.timeline.checkInAt)}${r.timeline?.checkOutAt ? `, left ${fmtTime(r.timeline.checkOutAt)}` : ''}`,
    r.cancellation?.reason && `Cancelled: ${r.cancellation.reason}`,
    (r.billing?.dueAmount ?? 0) > 0 && `Bill due: ${r.billing.dueAmount} Tk`,
    // the hotline and signature only for messages to the patient (staff messages end without them)
    forPatient && `Hospital: ${g.hospitalName}, ${g.department.replace(' · Home Care', '')} Department — Home Care`,
    forPatient && `Hotline: ${g.hospitalPhone}`,
    forPatient && `Signature to use: ${ai.signature || `${g.hospitalName} · Home Care`}`,
  ]
  return lines.filter(Boolean).join('\n').slice(0, 7000)
}

const VIT_FMT: [string, (v: any) => string | null][] = [
  ['BP', (v) => (v.bpSys != null ? `${v.bpSys}/${v.bpDia ?? '?'} mmHg` : null)],
  ['Pulse', (v) => (v.pulse != null ? `${v.pulse}/min` : null)],
  ['Temperature', (v) => (v.tempC != null ? `${v.tempC} °C` : null)],
  ['SpO2', (v) => (v.spo2 != null ? `${v.spo2}%` : null)],
  ['Blood sugar', (v) => (v.rbs != null ? `${v.rbs} mmol/L` : null)],
  ['Weight', (v) => (v.weightKg != null ? `${v.weightKg} kg` : null)],
  ['Pain', (v) => (v.painScore != null ? `${v.painScore}/10` : null)],
]
const VIT_NUM: Record<string, (v: any) => number | null> = { BP: (v) => v.bpSys ?? null, Pulse: (v) => v.pulse ?? null, Temperature: (v) => v.tempC ?? null, SpO2: (v) => v.spo2 ?? null, 'Blood sugar': (v) => v.rbs ?? null, Weight: (v) => v.weightKg ?? null, Pain: (v) => v.painScore ?? null }

/**
 * The report writer's extra facts: this visit's lab results, the patient's last 3 finished visits (vitals, complaint,
 * notes, advice, tests, results) and the trend of each vital worked out here — so the AI compares with numbers it was
 * given instead of guessing.
 */
export async function historyDigest(r: any): Promise<string> {
  const { LabResult } = await import('../models')
  const prev = r.patientId
    ? await HomecareRequest.find({ patientId: r.patientId, _id: { $ne: r._id }, status: { $in: ['COMPLETED', 'CLOSED'] }, scheduledAt: { $lt: r.scheduledAt ?? new Date() } })
        .sort({ scheduledAt: -1 })
        .limit(3)
        .select('scheduledAt services visit.vitals visit.notes visit.remarks clinical.complaint tests testItems')
        .lean<any[]>()
    : []
  const labs = await LabResult.find({ requestId: { $in: [r._id, ...prev.map((x) => x._id)] } }).select('requestId test value unit flag summary status').lean<any[]>()
  const labLine = (id: unknown) =>
    labs
      .filter((l) => String(l.requestId) === String(id))
      .map((l) => (l.status === 'PENDING' ? `${l.test}: result pending` : `${l.test}: ${[l.value, l.unit].filter(Boolean).join(' ') || l.summary || 'resulted'}${l.flag && l.flag !== 'NORMAL' ? ` (${l.flag.toLowerCase()})` : ''}`))
      .join('; ')
  const out: string[] = []
  const now = labLine(r._id)
  if (now) out.push(`Lab results of this visit: ${now}`)
  if (!prev.length) {
    out.push('Earlier visits: none — this is the first visit on record.')
    return out.join('\n')
  }
  out.push('Earlier visits (newest first):')
  for (const x of prev) {
    const v = x.visit?.vitals ?? {}
    const vit = VIT_FMT.map(([k, f]) => (f(v) ? `${k} ${f(v)}` : null)).filter(Boolean).join(', ')
    out.push(
      [
        `- ${fmtDate(x.scheduledAt)} · ${(x.services ?? []).map((s: any) => s.name).join(', ')}`,
        x.clinical?.complaint && `complaint: ${String(x.clinical.complaint).slice(0, 160)}`,
        vit && `vitals: ${vit}`,
        (x.tests ?? []).length && `tests: ${x.tests.slice(0, 8).join(', ')}`,
        labLine(x._id) && `results: ${labLine(x._id)}`,
        x.visit?.notes?.clinical && `clinical notes: ${String(x.visit.notes.clinical).slice(0, 200)}`,
        x.visit?.notes?.nursing && `nursing notes: ${String(x.visit.notes.nursing).slice(0, 160)}`,
        x.visit?.remarks && `advice: ${String(x.visit.remarks).slice(0, 160)}`,
      ]
        .filter(Boolean)
        .join(' · '),
    )
  }
  // trends: this visit's reading against the earlier ones, worked out here (the AI is told the direction)
  const cur = r.visit?.vitals ?? {}
  const trend: string[] = []
  for (const [k, f] of VIT_FMT) {
    const n = VIT_NUM[k](cur)
    if (n == null) continue
    const past = prev.map((x) => ({ d: x.scheduledAt, n: VIT_NUM[k](x.visit?.vitals ?? {}), t: f(x.visit?.vitals ?? {}) })).filter((p) => p.n != null)
    if (!past.length) continue
    const diff = n - (past[0].n as number)
    const rel = Math.abs(diff) / Math.max(Math.abs(past[0].n as number), 1)
    const dir = rel < 0.03 ? 'about the same' : diff > 0 ? 'higher' : 'lower'
    trend.push(`${k} ${f(cur)} now — ${dir} than ${fmtDate(past[0].d)} (${past[0].t})${past.length > 1 ? `; before: ${past.slice(1).map((p) => `${fmtDate(p.d)} ${p.t}`).join(', ')}` : ''}`)
  }
  if (trend.length) out.push(`Trend of vitals:\n${trend.join('\n')}`)
  return out.join('\n').slice(0, 3500)
}

/** the hospital's writing style for every answer (fixed text, changes only when Settings → AI changes) */
export function styleBlock(s: any, patientFacing: boolean) {
  const style = {
    professional: 'Tone: professional, courteous and clear, like a senior hospital coordinator.',
    warm: 'Tone: warm, caring and reassuring, still professional.',
    concise: 'Tone: brief and to the point; no extra words.',
    detailed: 'Tone: complete and explanatory, still clear and well structured.',
  }[s.style as string] ?? ''
  const length = { short: 'Keep it short.', standard: '', detailed: 'Give a little more detail where the facts allow.' }[s.length as string] ?? ''
  const parts = [style, length, s.houseRules?.trim() ? `Hospital rules: ${s.houseRules.trim()}` : '']
  if (patientFacing) {
    const greet = { respected: 'Open with "Respected Sir/Madam," (in Bangla: "সম্মানিত স্যার/ম্যাডাম,").', dear: 'Open with "Dear" and the patient\'s name.', salam: 'Open with "Assalamu Alaikum" and the patient\'s name.' }[s.greeting as string] ?? ''
    const lang =
      s.patientLang === 'en'
        ? 'Write in simple English.'
        : s.patientLang === 'bn'
          ? 'Write in polite, simple Bangla (Bangla script) only. Keep names, numbers, dates, times and the hotline exactly.'
          : 'Write the message first in polite, simple Bangla (Bangla script); then a line with only "—"; then the same message in short, simple English. Keep names, numbers, dates, times and the hotline exactly in both.'
    parts.push(greet, lang, s.signature?.trim() ? `End with the signature: ${s.signature.trim()}` : '')
  }
  return parts.filter(Boolean).join(' ')
}

/** tidy the model's answer: real values for any {placeholder}, WhatsApp bold, no preamble, no stray quotes */
export function polish(text: string, facts: Record<string, string | undefined>) {
  let t = String(text ?? '').trim()
  t = t.replace(/^(sure|certainly|of course)[,!.]?\s*/i, '').replace(/^here(?:'s| is)[^:\n]{0,80}:\s*\n?/i, '')
  t = t.replace(/^["“”']+|["“”']+$/g, '')
  t = t.replace(/\*\*([^*\n]+)\*\*/g, '*$1*').replace(/__([^_\n]+)__/g, '*$1*').replace(/^#{1,6}\s+/gm, '')
  t = t.replace(/\{\s*(hospitalPhone|hotline|hospitalName|patientName|date|slot|serviceType|staffName)\s*\}/gi, (m, k: string) => facts[k.toLowerCase()] ?? m)
  t = t.replace(/\n{3,}/g, '\n\n')
  return t.trim()
}

/** the best accepted examples for an action and box (refreshed weekly, not per call — keeps the prompt cacheable);
 *  for the visit tools, the house-style examples learned from messages staff edited and sent */
async function examplesFor(action: string, context: string, tool: boolean): Promise<string> {
  return memo(`ai:ex:${action}:${tool ? 'example' : context}`, 7 * 86400_000, async () => {
    if (tool) {
      const rows = await AiMemory.find({ action, context: 'example', retired: false }).sort({ accepted: -1, lastAt: -1 }).limit(2).select('outMasked').lean<any[]>()
      const ok = rows.filter((x) => x.outMasked.length < 900)
      return ok.length ? `\nThis hospital's house style — answers staff approved and sent (follow the format and tone, not the facts):\n${ok.map((x, i) => `Example ${i + 1}:\n${x.outMasked}`).join('\n\n')}` : ''
    }
    const rows = await AiMemory.find({ action, context, retired: false, accepted: { $gte: 2 } }).sort({ accepted: -1 }).limit(2).select('inMasked outMasked').lean<any[]>()
    const ok = rows.filter((x) => x.inMasked.length < 300 && x.outMasked.length < 400)
    return ok.length ? `\nExamples of answers this hospital accepted:\n${ok.map((x) => `Input: ${x.inMasked}\nOutput: ${x.outMasked}`).join('\n\n')}` : ''
  })
}

export async function aiWrite(user: SessionUser, input: z.infer<typeof AiWriteInput>, meta: Meta) {
  if (!can(user, 'ai.use')) throw forbidden('AI writing help is not on for your role')
  const act = aiAction(input.action)
  if (!act) throw bad('Unknown AI action')
  const s = (await getSettings()).ai
  const visitTool = VISIT_TOOLS.includes(act.id)
  if (visitTool && !input.requestId) throw bad('Open a request first')
  if (!visitTool && act.id !== 'reply' && act.id !== 'template' && !input.text.trim()) throw bad('Write something in the box first')
  if (act.id === 'custom' && !input.instruction?.trim()) throw bad('Write the instruction')
  if (act.id === 'template' && !input.text.trim() && !input.instruction?.trim()) throw bad('Describe the message you want')

  const { known, r, p } = await knownFor(input.requestId, input.patientId)
  const doMask = s.maskPatientData !== false
  const patientFacing = PATIENT_FACING.includes(act.id) || (input.context === 'patient' && !['spelling', 'shorter', 'bullets', 'bangla_to_en', 'check'].includes(act.id))
  // the report writer also gets the earlier visits, trends, lab results and the report written so far (input.text)
  const source = act.id === 'report_write' && r ? `${await visitDigest(r, p)}\n${await historyDigest(r)}${input.text.trim() ? `\nThe report so far (keep consistent, do not repeat):\n${input.text.trim().slice(0, 2500)}` : ''}` : visitTool && r ? await visitDigest(r, p, patientFacing) : act.id === 'reply' ? (input.chat ?? []).map((m) => `${m.from === 'us' ? 'Hospital' : 'Patient'}: ${m.text}`).join('\n') : input.text
  const { text: maskedIn, map } = doMask ? mask(source, known) : { text: source, map: [] as [string, string][] }
  const started = Date.now()

  // 1 · free: a remembered answer, or the learned dictionary (no DeepSeek call, no budget used)
  if (!input.fresh && act.memo && s.memory !== false) {
    const hit = await recall(input.context, act.id, maskedIn, input.instruction ?? '')
    if (hit) {
      const est = costOf({ prompt: Math.ceil(maskedIn.length / 4) + 180, completion: Math.ceil(hit.outMasked.length / 4), cacheHit: 0 }, s.prices)
      const call = await recordCall({ userId: user.id, userName: user.name, action: act.id, context: input.context, requestId: input.requestId, source: 'memory', savedUsd: est, ms: Date.now() - started, memoryId: hit._id })
      await memoryUsed(hit._id)
      // a remembered "nothing to change" verdict: answered free, shown as already fine
      const same = !!act.rewrite && sameText(hit.outMasked, maskedIn)
      return { callId: String(call._id), text: same ? input.text : unmask(hit.outMasked, map), source: 'memory' as const, costUsd: 0, savedUsd: est, ...(same ? { unchanged: true } : {}) }
    }
  }
  if (!input.fresh && act.id === 'spelling' && s.dictionary !== false) {
    const fixed = await dictionaryFix(maskedIn)
    if (fixed != null) {
      const est = costOf({ prompt: Math.ceil(maskedIn.length / 4) + 180, completion: Math.ceil(fixed.length / 4), cacheHit: 0 }, s.prices)
      const call = await recordCall({ userId: user.id, userName: user.name, action: act.id, context: input.context, requestId: input.requestId, source: 'dictionary', savedUsd: est, ms: Date.now() - started })
      return { callId: String(call._id), text: unmask(fixed, map), source: 'dictionary' as const, costUsd: 0, savedUsd: est }
    }
  }

  // 2 · limits (budgets, per person, per action, economy mode for the heavy tools)
  let usage
  try {
    usage = await checkLimits(user, act.id)
  } catch (e) {
    if (e instanceof AiLimit) throw new ApiError(429, 'AI_LIMIT', e.message)
    throw e
  }
  if (usage.economy && act.heavy && !can(user, 'requests.manage')) throw new ApiError(429, 'AI_ECONOMY', 'Economy mode is on (budget nearly used) — this AI tool is for admins until next month')

  // 3 · the call: fixed rules + fixed action prompt first (cached by DeepSeek), then the text
  const custom = (s.prompts ?? {})[act.id]?.trim()
  // patient-facing: the follow-up, "write for the patient", Bangla translation, and replies / tone changes in a patient box
  const style = styleBlock(s, patientFacing && act.id !== 'en_to_bn')
  const examples = act.memo || visitTool ? await examplesFor(act.id, input.context, visitTool) : ''
  const system = `${AI_RULES}${style ? `\n\nStyle: ${style}` : ''}\n\nTask: ${custom || act.prompt}${examples}`
  const user1 = [
    act.id === 'custom' || act.id === 'template' || (act.id === 'reply' && input.instruction) ? `Instruction: ${input.instruction ?? ''}` : '',
    visitTool ? `Visit facts:\n${maskedIn}` : act.id === 'reply' ? `Chat:\n${maskedIn}` : act.id === 'template' && !maskedIn.trim() ? '' : `Text:\n${maskedIn}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: user1 },
  ]
  const bilingual = patientFacing && s.patientLang === 'bn_en' ? 2.4 : patientFacing && s.patientLang === 'bn' ? 1.8 : 1
  // "higher quality" for the visit tools: DeepSeek's reasoning model (thinks first — needs room for that)
  const reason = !!s.highQuality && visitTool && !usage.economy
  const maxTokens = capTokens(act, maskedIn, usage.economy, { length: s.length, bangla: bilingual }) + (reason ? 2500 : 0)
  const opts = { model: reason ? 'deepseek-reasoner' : s.model, maxTokens, temperature: act.id === 'reply' || act.id === 'followup' || act.id === 'for_patient' ? 0.5 : 0.3, timeoutMs: reason ? 60_000 : 25_000 }
  try {
    let res = await chat(messages, opts)
    let used = res.usage
    // cut short at the cap: one more try with twice the room (both calls are counted) — not in economy mode
    if (res.finish === 'length' && !usage.economy) {
      const again = await chat(messages, { ...opts, maxTokens: Math.min(maxTokens * 2, reason ? 6000 : 2500) })
      used = { prompt: used.prompt + again.usage.prompt, completion: used.completion + again.usage.completion, cacheHit: used.cacheHit + again.usage.cacheHit }
      res = again
    }
    const cut = res.finish === 'length'
    const raw = res.text.trim()
    // "nothing to change": the model said NO_CHANGE, or gave the text back as it was
    // ...or only capitals / punctuation changed: nothing worth replacing for a tone or shape action
    const same = !!act.rewrite && !!raw && (/^\W*NO[_ ]?CHANGE\b/i.test(raw) || sameText(raw, maskedIn) || (!EXACT_ACTIONS.includes(act.id) && normText(raw) === normText(maskedIn)))
    const cost = costOf(used, s.prices)
    const call = await recordCall({ userId: user.id, userName: user.name, action: act.id, context: input.context, requestId: input.requestId, source: 'ai', promptTokens: used.prompt, completionTokens: used.completion, cacheHitTokens: used.cacheHit, costUsd: cost, ms: Date.now() - started, ...(raw ? {} : { ok: false, error: 'empty answer' }), ...(same ? { outcome: 'unchanged' } : {}) })
    await audit(user, 'ai.write', 'ai', String(call._id), { after: { action: act.id, box: input.context, tokens: used.prompt + used.completion, costUsd: Number(cost.toFixed(6)), ...(same ? { result: 'no change needed' } : cut ? { result: 'cut short' } : {}) }, label: act.label }, meta)
    if (!raw) throw new ApiError(502, 'AI_EMPTY', 'The AI gave no answer — try again')
    const left = { todayUsd: Math.max(0, usage.limits.dailyUsd - usage.today.usd - cost), monthUsd: Math.max(0, usage.limits.monthlyUsd - usage.month.usd - cost), mine: Math.max(0, usage.limits.perUserDaily - usage.mine.calls - 1) }
    const g = (await getSettings()).general
    const facts = { hospitalphone: g.hospitalPhone, hotline: g.hospitalPhone, hospitalname: g.hospitalName, patientname: known.patient ?? undefined, date: r?.scheduledAt ? fmtDate(r.scheduledAt) : undefined, slot: r?.scheduledAt ? fmtTime(r.scheduledAt) : undefined, servicetype: (r?.services ?? []).map((x: any) => x.name).join(', ') || undefined, staffname: user.name }
    if (same) {
      // remembered: the same text again is answered "already fine" free, without asking DeepSeek
      if (act.memo && s.memory !== false) await learn(input.context, act.id, maskedIn, maskedIn, input.instruction ?? '').catch(() => null)
      return { callId: String(call._id), text: input.text, source: 'ai' as const, costUsd: cost, left, unchanged: true }
    }
    return { callId: String(call._id), text: polish(unmask(res.text, map), facts), source: 'ai' as const, costUsd: cost, left, ...(cut ? { cut: true } : {}) }
  } catch (e: any) {
    await recordCall({ userId: user.id, userName: user.name, action: act.id, context: input.context, requestId: input.requestId, source: 'ai', ok: false, error: String(e?.message ?? e).slice(0, 200), ms: Date.now() - started })
    throw new ApiError(502, 'AI_FAILED', e?.message ?? 'The AI did not answer')
  }
}

export const AiFeedbackInput = z.object({
  callId: z.string().regex(/^[a-f0-9]{24}$/i),
  outcome: z.enum(['accepted', 'edited', 'retried', 'cancelled', 'liked', 'disliked']),
  /** the text that was in the box and the answer the person kept (to learn from; masked before saving) */
  input: z.string().max(4000).optional(),
  output: z.string().max(4000).optional(),
})

/** what the person did with the answer — the learning signal (accepted answers are kept, masked) */
export async function aiFeedback(user: SessionUser, input: z.infer<typeof AiFeedbackInput>) {
  const call = await AiCall.findById(input.callId)
  if (!call || String(call.userId) !== user.id) throw bad('Unknown AI answer')
  call.outcome = input.outcome
  await call.save()
  const s = (await getSettings()).ai
  const act = aiAction(call.action)
  if (call.source === 'memory' && call.memoryId && ['retried', 'disliked'].includes(input.outcome)) await memoryRejected(call.memoryId)
  const good = ['accepted', 'liked', 'edited'].includes(input.outcome)
  // box answers: the pair is remembered (free next time); an edit after Replace teaches the edited version
  if (call.source === 'ai' && act?.memo && s.memory !== false && good && input.input && input.output) {
    const { known } = await knownFor(call.requestId ? String(call.requestId) : undefined)
    const a = mask(input.input, known).text
    const b = mask(input.output, known).text
    await learn(call.context, call.action, a, b)
    if (s.dictionary !== false && (call.action === 'spelling' || call.action === 'bangla_to_en')) await learnWords(a, b)
  }
  // visit tools: what staff sent / copied (as edited) becomes a house-style example for that tool
  if (call.source === 'ai' && VISIT_TOOLS.includes(call.action) && s.memory !== false && good && input.output) {
    const { known } = await knownFor(call.requestId ? String(call.requestId) : undefined)
    await learnExample(call.action, mask(input.output, known).text, input.outcome === 'edited')
  }
  return { ok: true }
}

/** "Common here" chips for a box: accepted wordings, unmasked for this request */
export async function aiSuggestions(user: SessionUser, context: string, requestId?: string) {
  if (!can(user, 'ai.use')) return { items: [] }
  const s = (await getSettings()).ai
  if (s.suggestions === false) return { items: [] }
  const rows = await commonFor(context)
  const { known } = await knownFor(requestId)
  const { map } = mask(Object.values(known).flat().filter(Boolean).join(' | '), known)
  return { items: rows.map((t) => unmask(t, map)).filter((t) => !/\[(PATIENT|GUARDIAN|REQUESTER|STAFF_\d+|UHID|ADDRESS|REQUEST|PHONE_\d+|EMAIL_\d+)\]/.test(t)) }
}

/** Settings → AI "Test": one tiny call */
export async function aiTest(user: SessionUser) {
  const s = (await getSettings()).ai
  const started = Date.now()
  try {
    const res = await chat([{ role: 'user', content: 'Reply with the single word: OK' }], { model: s.model, maxTokens: 5 })
    const cost = costOf(res.usage, s.prices)
    await recordCall({ userId: user.id, userName: user.name, action: 'test', context: 'settings', source: 'ai', promptTokens: res.usage.prompt, completionTokens: res.usage.completion, cacheHitTokens: res.usage.cacheHit, costUsd: cost, ms: Date.now() - started })
    return { ok: true, answer: res.text, ms: Date.now() - started, costUsd: cost }
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'No answer' }
  }
}
