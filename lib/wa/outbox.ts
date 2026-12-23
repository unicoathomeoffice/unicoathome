import 'server-only'
import { HomecareRequest, MessageLog, Patient, User, WaAuth } from '../models'
import { requestTests, withVisitDetails } from '../visit-details'
import { audit, type Meta } from '../audit'
import type { SessionUser } from '../auth'
import { background, notifyRoles, stripRequestNo } from '../messaging'

// The WhatsApp Outbox: every WhatsApp waits here as PENDING until an admin previews it, edits it if needed and sends it
// (or discards it). Sending = QUEUED, then the normal sender (lib/wa/service.ts pumpWhatsApp) delivers it safely.

const PROVIDER = 'wa_baileys'
const PENDING = { channel: 'WHATSAPP', provider: PROVIDER, status: 'PENDING' } as const
/** not approved in this time → discarded by the sweep, so the Outbox never fills up with stale news */
export const PENDING_MAX_H = 48

export const pendingCount = () => MessageLog.countDocuments(PENDING)

export type OutboxItem = {
  id: string
  to: string
  toName: string | null
  templateKey: string | null
  text: string
  edited: boolean
  file: string | null
  attachmentId: string | null
  requestId: string | null
  visit: string | null // "Saima Sonom · Sample collection · 2 Nov 9:00 AM" (no HC number — what the message is about)
  requestNo: string | null // for the link on our own screen only
  visitStatus: string | null // CANCELLED / CLOSED drafts are marked stale
  batch: string | null
  at: string
  urgent: boolean
  /** still says "Sir/Madam" (gender known nowhere) — the Outbox asks Sir or Madam */
  salute: boolean
}

/**
 * Drafts follow the visit: a waiting message written before a test or the UHID was added gets the current "Tests:" /
 * "UHID:" lines (lib/visit-details.ts). Messages an admin has edited are left as they are.
 */
export async function refreshPending(filter: { requestId?: unknown; to?: string } = {}) {
  const rows = await MessageLog.find({ ...PENDING, requestId: filter.requestId ?? { $ne: null }, originalText: null, ...(filter.to ? { to: filter.to } : {}) })
    .select('renderedText requestId')
    .lean<any[]>()
  if (!rows.length) return 0
  const reqs = await HomecareRequest.find({ _id: { $in: [...new Set(rows.map((r) => String(r.requestId)))] } })
    .select('tests testItems patientId patientSnapshot.uhid')
    .lean<any[]>()
  const pats = await Patient.find({ _id: { $in: reqs.filter((q) => !q.patientSnapshot?.uhid && q.patientId).map((q) => q.patientId) } })
    .select('uhid')
    .lean<any[]>()
  const changed: string[] = []
  for (const m of rows) {
    const q = reqs.find((x) => String(x._id) === String(m.requestId))
    if (!q) continue
    const uhid = q.patientSnapshot?.uhid || pats.find((p) => String(p._id) === String(q.patientId))?.uhid || ''
    const next = withVisitDetails(m.renderedText ?? '', { tests: requestTests(q), uhid }).slice(0, 1500)
    if (next === m.renderedText) continue
    const ok = await MessageLog.updateOne({ _id: m._id, ...PENDING, originalText: null }, { $set: { renderedText: next }, $push: { events: { status: 'PENDING', at: new Date(), note: "Updated with the visit's latest details" } } })
    if (ok.modifiedCount) changed.push(String(m._id))
  }
  if (changed.length) await audit(null, 'message.refresh', 'message', changed.length === 1 ? changed[0] : null, { after: { count: changed.length, ids: changed.slice(0, 20) } })
  return changed.length
}

export async function listPending(filter: { batch?: string | null; requestId?: string | null } = {}, limit = 300): Promise<OutboxItem[]> {
  await refreshPending(filter.requestId ? { requestId: filter.requestId } : {}).catch(() => 0)
  const rows = await MessageLog.find({ ...PENDING, ...(filter.batch ? { batch: filter.batch } : {}), ...(filter.requestId ? { requestId: filter.requestId } : {}) })
    .sort({ at: -1 })
    .limit(limit)
    .select('to toName templateKey renderedText originalText fileName attachmentId requestId batch at priority')
    .lean<any[]>()
  const reqs = await HomecareRequest.find({ _id: { $in: [...new Set(rows.map((r) => String(r.requestId ?? '')).filter(Boolean))] } })
    .select('requestNo patientSnapshot.name services.name scheduledAt status')
    .lean<any[]>()
  const fmt = (d?: Date) => (d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '')
  return rows.map((r) => {
    const q = reqs.find((x) => String(x._id) === String(r.requestId))
    return {
      id: String(r._id),
      to: r.to,
      toName: r.toName ?? null,
      templateKey: r.templateKey ?? null,
      text: r.renderedText ?? '',
      edited: r.originalText != null && r.originalText !== r.renderedText,
      file: r.attachmentId ? r.fileName ?? 'file' : null,
      attachmentId: r.attachmentId ? String(r.attachmentId) : null,
      requestId: r.requestId ? String(r.requestId) : null,
      visit: q ? [q.patientSnapshot?.name, (q.services ?? []).map((s: any) => s.name).join(', '), fmt(q.scheduledAt)].filter(Boolean).join(' · ') : null,
      requestNo: q?.requestNo ?? null,
      visitStatus: q?.status ?? null,
      batch: r.batch ?? null,
      at: new Date(r.at).toISOString(),
      urgent: (r.priority ?? 0) >= 10,
      salute: !isGroup(r.to) && needsSaluteText(r.renderedText),
    }
  })
}

const cleanText = (t: string) => stripRequestNo(t).slice(0, 1500)
const isGroup = (to?: string | null) => /^(g|lid):/i.test(String(to ?? '')) || /@g\.us$/i.test(String(to ?? ''))
const needsSaluteText = (t?: string | null) => !!t && (/Sir\s*\/\s*Madam/.test(t) || /স্যার\s*\/\s*ম্যাডাম/.test(t))
const last10 = (p?: string | null) => String(p ?? '').replace(/\D/g, '').slice(-10)

/**
 * The admin picked Sir or Madam for a number whose gender is known nowhere. Fixes this message and every other waiting
 * message to the same number, and remembers it on the person: the staff account, the department-head contact or the
 * "Send a message" person in Settings — otherwise the greeting book (Settings saluteBook, by the last 10 digits).
 */
export async function setSalute(id: string, gender: 'M' | 'F', user: SessionUser, meta: Meta = {}) {
  const m = await MessageLog.findOne({ _id: id, ...PENDING }).select('to toName').lean<any>()
  if (!m) return null
  const d = last10(m.to)
  if (isGroup(m.to) || d.length < 10) return { fixed: 0, savedOn: null as string | null }
  const { salute } = await import('../salutation')
  const { getSettings, saveSetting } = await import('../settings')
  const { forget } = await import('../memo')
  const re = new RegExp(`${d}$`)
  // 1) the person
  let savedOn = 'greeting book'
  const u = await User.findOne({ $or: [{ phone: re }, { whatsapp: re }], deletedAt: null }).select('name gender').lean<any>()
  const s: any = await getSettings()
  const contacts: any[] = s.hodAlerts?.contacts ?? []
  const types: any[] = s.quickMessages?.types ?? []
  if (u) {
    await User.updateOne({ _id: u._id }, { $set: { gender } })
    savedOn = `staff account ${u.name}`
  } else if (contacts.some((c) => last10(c.phone) === d)) {
    await saveSetting('hodAlerts', { ...s.hodAlerts, contacts: contacts.map((c) => (last10(c.phone) === d ? { ...c, gender } : c)) }, user.id)
    savedOn = 'department-head contact'
  } else if (types.some((t) => (t.people ?? []).some((p: any) => last10(p.phone) === d))) {
    await saveSetting('quickMessages', { ...s.quickMessages, types: types.map((t) => ({ ...t, people: (t.people ?? []).map((p: any) => (last10(p.phone) === d ? { ...p, gender } : p)) })) }, user.id)
    savedOn = '"Send a message" person'
  } else {
    await saveSetting('saluteBook', { ...(s.saluteBook ?? {}), [d]: gender }, user.id)
  }
  forget('salute:')
  // 2) every waiting message to this number (edited ones too — only the greeting changes)
  const rows = await MessageLog.find({ ...PENDING, to: m.to }).select('renderedText').lean<any[]>()
  let fixed = 0
  for (const r of rows) {
    const next = salute(r.renderedText ?? '', gender)
    if (next === r.renderedText) continue
    const ok = await MessageLog.updateOne({ _id: r._id, ...PENDING }, { $set: { renderedText: next }, $push: { events: { status: 'PENDING', at: new Date(), note: `Greeting set to ${gender === 'M' ? 'Sir' : 'Madam'} by ${user.name}` } } })
    fixed += ok.modifiedCount
  }
  await audit(user, 'message.salute', 'message', m._id, { after: { gender, savedOn, fixed }, label: m.toName ?? m.to }, meta)
  return { fixed, savedOn }
}

/** Change the text of a waiting message (the generated text is kept in originalText). */
export async function editPending(id: string, text: string, user: SessionUser, meta: Meta = {}) {
  const m = await MessageLog.findOne({ _id: id, ...PENDING })
  if (!m) return null
  const next = cleanText(text)
  if (next === m.renderedText) return m
  if (m.originalText == null) m.originalText = m.renderedText
  m.renderedText = next
  m.editedBy = user.id
  m.events.push({ status: 'PENDING', at: new Date(), note: `Edited by ${user.name}` })
  await m.save()
  await audit(user, 'message.edit', 'message', m._id, { before: { text: m.originalText }, after: { text: next }, label: m.toName ?? m.to }, meta)
  return m
}

type Ids = string[] | 'ALL'
const idFilter = (ids: Ids, batch?: string | null) => ({ ...PENDING, ...(ids === 'ALL' ? (batch ? { batch } : {}) : { _id: { $in: ids } }) })

/** Send: edits applied, then QUEUED for the normal sender. `at` restarts so "too late" counts from the approval. */
export async function approve(ids: Ids, user: SessionUser, opts: { edits?: Record<string, string>; batch?: string | null } = {}, meta: Meta = {}) {
  for (const [id, text] of Object.entries(opts.edits ?? {})) await editPending(id, text, user, meta)
  const rows = await MessageLog.find(idFilter(ids, opts.batch)).select('_id toName to renderedText patientId').lean<any[]>()
  if (!rows.length) return 0
  // drafts made before the salutation rule (or edited back to it): "Sir/Madam" → Sir or Madam for this recipient
  const { needsSalute, saluteFor } = await import('../salutation')
  for (const m of rows.filter((x) => needsSalute(x.renderedText))) {
    const next = await saluteFor(m.renderedText, { phone: m.to, patientId: m.patientId })
    if (next !== m.renderedText) await MessageLog.updateOne({ _id: m._id, status: 'PENDING' }, { $set: { renderedText: next } })
  }
  const now = new Date()
  await MessageLog.updateMany(
    { _id: { $in: rows.map((r) => r._id) }, status: 'PENDING' },
    { $set: { status: 'QUEUED', approvedBy: user.id, approvedAt: now, at: now }, $push: { events: { status: 'QUEUED', at: now, note: `Approved by ${user.name}` } } },
  )
  await audit(user, 'message.approve', 'message', rows.length === 1 ? rows[0]._id : null, { after: { count: rows.length, to: rows.slice(0, 20).map((r) => r.toName ?? r.to) } }, meta)
  // out now — if a check / send session holds WhatsApp, wait for it instead of leaving the message QUEUED
  const { pumpWhenFree } = await import('./service')
  background(() => pumpWhenFree(30_000))
  return rows.length
}

export async function discard(ids: Ids, user: SessionUser | null, opts: { batch?: string | null; note?: string } = {}, meta: Meta = {}) {
  const rows = await MessageLog.find(idFilter(ids, opts.batch)).select('_id toName to').lean<any[]>()
  if (!rows.length) return 0
  const note = opts.note ?? `Discarded by ${user?.name ?? 'System'}`
  await MessageLog.updateMany({ _id: { $in: rows.map((r) => r._id) }, status: 'PENDING' }, { $set: { status: 'SKIPPED', error: note }, $push: { events: { status: 'SKIPPED', at: new Date(), note } } })
  await audit(user, 'message.discard', 'message', rows.length === 1 ? rows[0]._id : null, { after: { count: rows.length, to: rows.slice(0, 20).map((r) => r.toName ?? r.to), note } }, meta)
  return rows.length
}

/** Try failed messages again: back in the queue (they were approved before), then the normal sender. */
export async function retryFailed(ids: string[], user: SessionUser, meta: Meta = {}) {
  const rows = await MessageLog.find({ _id: { $in: ids }, channel: 'WHATSAPP', provider: PROVIDER, status: 'FAILED' }).select('_id toName to').lean<any[]>()
  if (!rows.length) return 0
  const now = new Date()
  await MessageLog.updateMany(
    { _id: { $in: rows.map((r) => r._id) }, status: 'FAILED' },
    { $set: { status: 'QUEUED', at: now, error: null, approvedBy: user.id, approvedAt: now }, $push: { events: { status: 'QUEUED', at: now, note: `Retried by ${user.name}` } } },
  )
  await audit(user, 'message.retry', 'message', rows.length === 1 ? rows[0]._id : null, { after: { count: rows.length, to: rows.slice(0, 20).map((r) => r.toName ?? r.to) } }, meta)
  // out now — if a check / send session holds WhatsApp, wait for it instead of leaving the message QUEUED
  const { pumpWhenFree } = await import('./service')
  background(() => pumpWhenFree(30_000))
  return rows.length
}

/**
 * "Send now": an admin pushes messages out at once — waiting ones are approved, stuck / failed / discarded ones go back in
 * the queue first in line, past quiet hours and the per-person / hourly limits (lib/wa/service.ts pump honours `force`).
 * Never for people who replied STOP. Then one send session runs straight away and its outcome is returned.
 */
export async function forceSend(ids: string[], user: SessionUser, meta: Meta = {}) {
  const rows = await MessageLog.find({ _id: { $in: ids }, channel: 'WHATSAPP', provider: PROVIDER, direction: { $ne: 'IN' }, status: { $in: ['PENDING', 'QUEUED', 'PREPARED', 'FAILED', 'SKIPPED'] } })
    .select('_id toName to status error')
    .lean<any[]>()
  const ok = rows.filter((r) => !(r.status === 'SKIPPED' && /opted out/i.test(String(r.error ?? ''))))
  if (!ok.length) return { count: 0, sent: 0, skipped: rows.length ? 'This person replied STOP — WhatsApp messages to them are off' : 'Nothing to send' }
  const now = new Date()
  await MessageLog.updateMany(
    { _id: { $in: ok.map((r) => r._id) } },
    {
      $set: { status: 'QUEUED', force: true, priority: 100, at: now, error: null, approvedBy: user.id, approvedAt: now },
      $push: { events: { status: 'QUEUED', at: now, note: `Send now by ${user.name}` } },
    },
  )
  await audit(user, 'message.force', 'message', ok.length === 1 ? ok[0]._id : null, { after: { count: ok.length, to: ok.slice(0, 20).map((r) => r.toName ?? r.to), from: ok.map((r) => r.status) } }, meta)
  // wait for a busy session (inbox check / another send) rather than giving up — fits the 60 s request limit
  const { pumpWhenFree } = await import('./service')
  const r = await pumpWhenFree(25_000).catch((e: any) => ({ sent: 0, failed: 0, skipped: String(e?.message ?? e) }))
  return { count: ok.length, sent: r.sent, failed: r.failed, skipped: r.skipped ?? null }
}

/** Sweep: waiting too long → discarded (an "on the way" message two days later only confuses people). */
export async function expirePending() {
  const old = await MessageLog.find({ ...PENDING, at: { $lt: new Date(Date.now() - PENDING_MAX_H * 3600_000) } }).select('_id').lean<any[]>()
  if (!old.length) return 0
  return discard(
    old.map((r) => String(r._id)),
    null,
    { note: `Not approved within ${PENDING_MAX_H} h` },
  )
}

/** At most one in-app alert per 10 minutes: "N WhatsApp messages waiting for approval". */
export async function noticePending() {
  const since = new Date(Date.now() - 10 * 60_000)
  const claimed = await WaAuth.updateOne({ _id: 'meta', $or: [{ outboxNoticeAt: { $exists: false } }, { outboxNoticeAt: { $lt: since } }] }, { $set: { outboxNoticeAt: new Date() } })
  if (!claimed.modifiedCount) return
  const n = await pendingCount()
  if (!n) return
  await notifyRoles(['HC_ADMIN', 'SUPER_ADMIN'], { type: 'APPROVAL', event: 'WA_OUTBOX', title: `${n} WhatsApp message${n === 1 ? '' : 's'} waiting for approval`, body: 'Open the Outbox to preview, edit and send', url: '/outbox' })
}
