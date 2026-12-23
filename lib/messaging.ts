import 'server-only'
import { after } from 'next/server'
import { getGmailConfig, gmailReady, sendGmail } from './gmail'
import { MessageLog, Notification, Template, User } from './models'
import { DEFAULT_TEMPLATES, emailShell, renderText, type TemplateDef } from './templates'
import type { Role } from './constants'
import { getSettings, ruleAllows } from './settings'
import { saluteFor } from './salutation'

/** Run work after the response is sent (Vercel-safe). Falls back to fire-and-forget outside a request. */
export function background(fn: () => Promise<unknown>) {
  const run = () => fn().catch((e) => console.error('[background]', e))
  try {
    after(run)
  } catch {
    void run()
  }
}

// ---------------------------------------------------------------- templates
export async function getTemplate(key: string): Promise<TemplateDef & { isActive?: boolean }> {
  const def = DEFAULT_TEMPLATES.find((t) => t.key === key)
  const row = await Template.findOne({ key }).lean<any>()
  if (!row && !def) throw new Error(`Unknown template ${key}`)
  if (!row) return def!
  return {
    key,
    name: row.name ?? def?.name ?? key,
    channel: row.channel?.length ? row.channel : def?.channel ?? [],
    audience: row.audience ?? def?.audience ?? 'Patient',
    subject: row.subject || def?.subject || '',
    body: row.body || def?.body || '',
    isActive: row.isActive,
  }
}

export async function renderTemplate(key: string, vars: Record<string, unknown>) {
  const t = await getTemplate(key)
  const subject = renderText(t.subject, vars)
  const text = renderText(t.body, vars)
  return { subject, text, active: t.isActive !== false }
}

// ---------------------------------------------------------------- email (Gmail SMTP or Gmail API OAuth2)
export const emailConfigured = async () => gmailReady(await getGmailConfig())

type EmailInput = {
  to: string
  toName?: string
  subject: string
  text: string
  html?: string
  templateKey?: string
  requestId?: unknown
  patientId?: unknown
  initiatedBy?: string
  cc?: string
  cta?: { label: string; url: string }
  /** a stored file (Attachment) to attach, e.g. a generated requisition PDF */
  attachmentId?: unknown
  fileName?: string
}

/** Log the email, then deliver after the response. Every send lands in message_logs. */
export async function queueEmail(input: EmailInput) {
  input = { ...input, text: await saluteFor(input.text, { email: input.to, patientId: input.patientId }) }
  // WhatsApp ~strikethrough~ (old prices on a bill): crossed out in the HTML, plain in the text part
  const html = input.html ?? emailShell({ title: input.subject, bodyText: input.text, cta: input.cta, preheader: input.text.replace(/~([^~\n]+)~/g, '$1').slice(0, 90) })
  input = { ...input, text: input.text.replace(/~([^~\n]+)~/g, '$1') }
  const log = await MessageLog.create({
    channel: 'EMAIL',
    provider: 'gmail',
    to: input.to,
    toName: input.toName,
    subject: input.subject,
    templateKey: input.templateKey,
    renderedText: input.text,
    renderedHtml: html,
    requestId: input.requestId,
    patientId: input.patientId,
    initiatedBy: input.initiatedBy,
    attachmentId: input.attachmentId,
    fileName: input.fileName,
    status: 'QUEUED',
    events: [{ status: 'QUEUED', at: new Date() }],
  })
  background(() => deliverEmail(String(log._id), input.cc))
  return log
}

export async function deliverEmail(logId: string, cc?: string) {
  const log = await MessageLog.findById(logId)
  if (!log) return
  log.attempts = (log.attempts ?? 0) + 1
  try {
    const config = await getGmailConfig()
    if (!gmailReady(config)) {
      log.status = 'SKIPPED'
      log.error = 'Configure Gmail credentials in Settings ? Integrations'
      log.events.push({ status: 'SKIPPED', at: new Date(), note: log.error })
      await log.save()
      return
    }
    log.provider = config.mode === 'smtp' ? 'gmail_smtp' : 'gmail_api'
    const s = await getSettings()
    const from = { name: s.email.fromName || process.env.EMAIL_FROM_NAME || 'Unico HomeCare', address: config[config.mode].user }
    let attachments: { filename: string; content: Buffer; contentType: string }[] | undefined
    if (log.attachmentId) {
      const { readFile } = await import('./files')
      const f = await readFile(log.attachmentId)
      if (f) attachments = [{ filename: log.fileName || f.filename, content: f.data, contentType: f.mime }]
    }
    const messageId = await sendGmail(config, { from, to: log.to, cc, replyTo: s.email.replyTo || undefined, subject: log.subject, text: log.renderedText, html: log.renderedHtml, attachments })
    log.status = 'SENT'
    log.providerId = messageId
    log.error = undefined
    log.events.push({ status: 'SENT', at: new Date() })
  } catch (e: any) {
    log.status = 'FAILED'
    log.error = e?.message ?? String(e)
    log.events.push({ status: 'FAILED', at: new Date(), note: log.error })
  }
  await log.save()
}

// ---------------------------------------------------------------- WhatsApp (tier 1: deep link)
export function waNumber(p?: string | null) {
  if (!p) return ''
  let d = p.replace(/\D/g, '')
  const cc = process.env.WA_DEFAULT_COUNTRY ?? '880'
  if (d.startsWith('0')) d = cc + d.slice(1)
  else if (!d.startsWith(cc) && d.length === 10) d = cc + d
  return d
}

export function waLink(phone: string, text: string) {
  return `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`
}

/** Recipients a person ticked in "Notify on WhatsApp" ('patient' + WhatsApp numbers). Unset: the Settings defaults apply. */
export type NotifyOnly = Set<string> | undefined
export const picked = (only: NotifyOnly, key: string) => !only || only.has(key)
export const notifySet = (notify?: string[] | null): NotifyOnly => (notify ? new Set(notify.map((k) => (k === 'patient' ? k : waNumber(k)))) : undefined)

/** WhatsApp messages never show the home care request number (HC-261102-0002): also catches templates edited in Settings. */
export function stripRequestNo(text: string) {
  const NO = String.raw`HC-\d{6}-\d+`
  return text
    .replace(new RegExp(String.raw`[ \t]*\(${NO}\)`, 'g'), '')
    .replace(new RegExp(String.raw`(Request|Ref|Visit)( no\.?)?:\s*${NO}\s*(·\s*)?`, 'gi'), '')
    .replace(new RegExp(String.raw`[ \t]*[·|—-][ \t]*${NO}`, 'g'), '')
    .replace(new RegExp(String.raw`${NO}[ \t]*[·|—:-]?[ \t]*`, 'g'), '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Render and log a WhatsApp message; the user's device opens the link and taps Send. */
export async function prepareWhatsApp(input: { to: string; toName?: string; text: string; templateKey?: string; requestId?: unknown; patientId?: unknown; initiatedBy?: string }) {
  // a staff member's own WhatsApp number when the number given is their (different) phone
  input = { ...input, to: await (await import('./wa-redirect')).preferWhatsApp(input.to) }
  input = { ...input, text: await saluteFor(stripRequestNo(input.text), { phone: input.to, patientId: input.patientId }) }
  const log = await MessageLog.create({
    channel: 'WHATSAPP',
    provider: 'wa_deeplink',
    to: waNumber(input.to),
    toName: input.toName,
    templateKey: input.templateKey,
    renderedText: input.text,
    requestId: input.requestId,
    patientId: input.patientId,
    initiatedBy: input.initiatedBy,
    status: 'PREPARED',
    events: [{ status: 'PREPARED', at: new Date() }],
  })
  return { logId: String(log._id), url: waLink(input.to, input.text), text: input.text, to: waNumber(input.to) }
}

// ---------------------------------------------------------------- in-app notifications
type NotifyInput = {
  type: string
  title: string
  body?: string
  requestId?: unknown
  url?: string
  priority?: 'normal' | 'high'
  /** recipient column in the E4 matrix (STAFF, DRIVER…) — when set, the notification rules decide whether it is sent */
  as?: 'STAFF' | 'DRIVER'
  /** matrix event row when it differs from the type (e.g. PETTY_CASH for an APPROVAL notification) */
  event?: string
}

export async function notifyUsers(userIds: unknown[], n: NotifyInput) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))]
  if (!ids.length) return
  if (n.as) {
    const { notificationRules } = await getSettings()
    if (!ruleAllows(notificationRules, n.event ?? n.type, n.as, 'inapp')) return
  }
  await Notification.insertMany(
    ids.map((userId) => ({
      userId,
      type: n.type,
      title: n.title,
      body: n.body,
      priority: n.priority ?? 'normal',
      data: { requestId: n.requestId, url: n.url },
      channels: ['inapp'],
    })),
  )
  await MessageLog.insertMany(
    ids.map((userId) => ({ channel: 'PUSH', provider: 'inapp', to: userId, subject: n.title, renderedText: n.body, requestId: n.requestId, status: 'DELIVERED', events: [{ status: 'DELIVERED', at: new Date() }] })),
  )
  // and on the phones, at once, even with the app closed (Firebase; skipped when not set up)
  const { pushToUsers } = await import('./push-fcm')
  await pushToUsers(ids, { type: n.type, title: n.title, body: n.body, requestId: n.requestId, url: n.url, priority: n.priority })
}

export async function notifyRoles(roles: Role[], n: NotifyInput, exceptUserId?: string) {
  const { notificationRules } = await getSettings()
  roles = roles.filter((r) => ruleAllows(notificationRules, n.type, r, 'inapp'))
  if (!roles.length) return
  const users = await User.find({ $or: [{ role: { $in: roles } }, { roles: { $in: roles } }], status: 'ACTIVE', deletedAt: null }).select('_id').lean<any[]>()
  await notifyUsers(
    users.map((u) => u._id).filter((id) => String(id) !== exceptUserId),
    n,
  )
}
