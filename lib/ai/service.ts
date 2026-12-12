import 'server-only'
import { z } from 'zod'
import { HomecareRequest, Patient, AiCall, AiMemory } from '../models'
import { getSettings } from '../settings'
import { can, STATUS_LABEL } from '../constants'
import { audit } from '../audit'
import { ApiError, bad, forbidden } from '../api'
import { memo } from '../memo'
import { date as fmtDate, time as fmtTime } from '../format'
import { AI_RULES, aiAction, capTokens, type AiActionId } from './actions'
import { chat, type ChatMessage } from './deepseek'
import { mask, unmask, type Known } from './privacy'
import { checkLimits, costOf, recordCall, AiLimit } from './usage'
import { commonFor, dictionaryFix, learn, learnWords, memoryRejected, memoryUsed, recall } from './memory'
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

const VISIT_TOOLS: AiActionId[] = ['summary', 'handover', 'followup', 'visit_write']

/** the names / numbers of a request or patient, to mask */
async function knownFor(requestId?: string, patientId?: string): Promise<{ known: Known; r: any | null }> {
  let r: any = null
  if (requestId) r = await HomecareRequest.findById(requestId).lean<any>()
  const pid = r?.patientId ?? patientId
  const p = pid ? await Patient.findById(pid).select('name uhid guardian address phone').lean<any>() : null
  let staff: string[] = []
  if (r) {
    const { withPeople } = await import('../services/requests')
    await withPeople([r])
    staff = [r.primaryStaff, ...(r.secondaryStaff ?? []), r.driver].filter(Boolean).map((x: any) => x.name)
  }
  return {
    r,
    known: {
      patient: r?.patientSnapshot?.name ?? p?.name,
      guardian: p?.guardian?.name,
      requester: r?.requester?.type === 'RELATIVE' ? r.requester.name : undefined,
      staff,
      uhid: p?.uhid ?? r?.patientSnapshot?.uhid,
      requestNo: r?.requestNo,
      address: p?.address?.full ?? r?.patientSnapshot?.address,
    },
  }
}

/** a compact key: value digest of a visit for the visit tools (no raw records, capped) */
async function visitDigest(r: any): Promise<string> {
  const v = r.visit ?? {}
  const vit = v.vitals ?? {}
  const lines = [
    `Patient: ${r.patientSnapshot?.name ?? ''}, ${r.patientSnapshot?.ageYears ?? '?'} y ${r.patientSnapshot?.gender ?? ''}`,
    `Service: ${(r.services ?? []).map((s: any) => s.name).join(', ')}`,
    `Status: ${STATUS_LABEL[r.status as keyof typeof STATUS_LABEL] ?? r.status}`,
    r.scheduledAt && `Time: ${fmtDate(r.scheduledAt)} ${fmtTime(r.scheduledAt)}`,
    `Team: ${[r.primaryStaff, ...(r.secondaryStaff ?? [])].filter(Boolean).map((x: any) => x.name).join(', ') || 'not assigned'}`,
    r.clinical?.complaint && `Complaint: ${r.clinical.complaint}`,
    r.assignment?.instructions && `Instructions: ${r.assignment.instructions}`,
    (r.clinical?.allergies ?? []).length && `Allergies: ${r.clinical.allergies.join(', ')}`,
    vit.recordedAt && `Vitals: ${[vit.bpSys && `BP ${vit.bpSys}/${vit.bpDia}`, vit.pulse && `pulse ${vit.pulse}`, vit.tempC && `temp ${vit.tempC}°C`, vit.spo2 && `SpO2 ${vit.spo2}%`, vit.rbs && `RBS ${vit.rbs}`, vit.painScore != null && `pain ${vit.painScore}/10`].filter(Boolean).join(', ')}`,
    (v.checklist ?? []).length && `Checklist done: ${(v.checklist ?? []).filter((c: any) => c.done).map((c: any) => c.label).join(', ') || 'none'}; open: ${(v.checklist ?? []).filter((c: any) => !c.done).map((c: any) => c.label).join(', ') || 'none'}`,
    (v.medications ?? []).length && `Medicines given: ${(v.medications ?? []).map((m: any) => [m.drug, m.dose, m.route].filter(Boolean).join(' ')).join('; ')}`,
    v.notes?.clinical && `Clinical notes: ${String(v.notes.clinical).slice(0, 500)}`,
    v.notes?.nursing && `Nursing notes: ${String(v.notes.nursing).slice(0, 500)}`,
    v.remarks && `Remarks: ${String(v.remarks).slice(0, 300)}`,
    r.timeline?.checkInAt && `Checked in ${fmtTime(r.timeline.checkInAt)}${r.timeline?.checkOutAt ? `, out ${fmtTime(r.timeline.checkOutAt)}` : ''}`,
    r.cancellation?.reason && `Cancelled: ${r.cancellation.reason}`,
  ]
  return lines.filter(Boolean).join('\n').slice(0, 6000)
}

/** the best accepted examples for an action and box (refreshed weekly, not per call — keeps the prompt cacheable) */
async function examplesFor(action: string, context: string): Promise<string> {
  return memo(`ai:ex:${action}:${context}`, 7 * 86400_000, async () => {
    const rows = await AiMemory.find({ action, context, retired: false, accepted: { $gte: 2 } }).sort({ accepted: -1 }).limit(2).select('inMasked outMasked').lean<any[]>()
    const ok = rows.filter((r) => r.inMasked.length < 300 && r.outMasked.length < 400)
    return ok.length ? `\nExamples of answers this hospital accepted:\n${ok.map((r) => `Input: ${r.inMasked}\nOutput: ${r.outMasked}`).join('\n\n')}` : ''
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

  const { known, r } = await knownFor(input.requestId, input.patientId)
  const doMask = s.maskPatientData !== false
  const source = visitTool && r ? await visitDigest(r) : act.id === 'reply' ? (input.chat ?? []).map((m) => `${m.from === 'us' ? 'Hospital' : 'Patient'}: ${m.text}`).join('\n') : input.text
  const { text: maskedIn, map } = doMask ? mask(source, known) : { text: source, map: [] as [string, string][] }
  const started = Date.now()

  // 1 · free: a remembered answer, or the learned dictionary (no DeepSeek call, no budget used)
  if (!input.fresh && act.memo && s.memory !== false) {
    const hit = await recall(input.context, act.id, maskedIn, input.instruction ?? '')
    if (hit) {
      const est = costOf({ prompt: Math.ceil(maskedIn.length / 4) + 180, completion: Math.ceil(hit.outMasked.length / 4), cacheHit: 0 }, s.prices)
      const call = await recordCall({ userId: user.id, userName: user.name, action: act.id, context: input.context, requestId: input.requestId, source: 'memory', savedUsd: est, ms: Date.now() - started, memoryId: hit._id })
      await memoryUsed(hit._id)
      return { callId: String(call._id), text: unmask(hit.outMasked, map), source: 'memory' as const, costUsd: 0, savedUsd: est }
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
  const system = `${AI_RULES}\n\nTask: ${custom || act.prompt}${act.memo ? await examplesFor(act.id, input.context) : ''}`
  const user1 = [
    act.id === 'custom' || act.id === 'template' ? `Instruction: ${input.instruction ?? ''}` : '',
    visitTool ? `Visit facts:\n${maskedIn}` : act.id === 'reply' ? `Chat:\n${maskedIn}` : act.id === 'template' && !maskedIn.trim() ? '' : `Text:\n${maskedIn}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: user1 },
  ]
  const maxTokens = capTokens(act, maskedIn.length, usage.economy)
  try {
    const res = await chat(messages, { model: s.model, maxTokens, temperature: act.id === 'reply' || act.id === 'followup' ? 0.5 : 0.3 })
    const cost = costOf(res.usage, s.prices)
    const call = await recordCall({ userId: user.id, userName: user.name, action: act.id, context: input.context, requestId: input.requestId, source: 'ai', promptTokens: res.usage.prompt, completionTokens: res.usage.completion, cacheHitTokens: res.usage.cacheHit, costUsd: cost, ms: Date.now() - started })
    await audit(user, 'ai.write', 'ai', String(call._id), { after: { action: act.id, box: input.context, tokens: res.usage.prompt + res.usage.completion, costUsd: Number(cost.toFixed(6)) }, label: act.label }, meta)
    const left = { todayUsd: Math.max(0, usage.limits.dailyUsd - usage.today.usd - cost), monthUsd: Math.max(0, usage.limits.monthlyUsd - usage.month.usd - cost), mine: Math.max(0, usage.limits.perUserDaily - usage.mine.calls - 1) }
    return { callId: String(call._id), text: unmask(res.text, map), source: 'ai' as const, costUsd: cost, left }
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
  if (call.source === 'ai' && act?.memo && s.memory !== false && ['accepted', 'liked'].includes(input.outcome) && input.input && input.output) {
    const { known } = await knownFor(call.requestId ? String(call.requestId) : undefined)
    const a = mask(input.input, known).text
    const b = mask(input.output, known).text
    await learn(call.context, call.action, a, b)
    if (s.dictionary !== false && (call.action === 'spelling' || call.action === 'bangla_to_en')) await learnWords(a, b)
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
