import 'server-only'
import { createSign } from 'node:crypto'
import { Device } from './models'

// Phone push through Firebase Cloud Messaging (HTTP v1). The service account comes from the env var
// FIREBASE_SERVICE_ACCOUNT (the JSON key from Firebase → Project settings → Service accounts). Without it nothing is
// sent and the app keeps finding its alerts by itself, as before.

type ServiceAccount = { project_id: string; client_email: string; private_key: string }

let cached: ServiceAccount | null | undefined
function account(): ServiceAccount | null {
  if (cached !== undefined) return cached
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT
    const a = raw ? (JSON.parse(raw) as ServiceAccount) : null
    cached = a?.project_id && a.client_email && a.private_key ? { ...a, private_key: a.private_key.replace(/\\n/g, '\n') } : null
  } catch {
    cached = null
  }
  return cached
}

/** true when the server can send phone push */
export const pushConfigured = () => !!account()

let token: { value: string; exp: number } | null = null

/** A Google access token for FCM, made from the service account and kept until it is about to expire. */
async function accessToken(a: ServiceAccount): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value
  const now = Math.floor(Date.now() / 1000)
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`
  const sig = createSign('RSA-SHA256').update(unsigned).sign(a.private_key).toString('base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`FCM sign-in failed (${res.status})`)
  const j = (await res.json()) as { access_token: string; expires_in?: number }
  token = { value: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 }
  return token.value
}

export type PushInput = { type?: string; title: string; body?: string; requestId?: unknown; url?: string; priority?: string }

/**
 * Sends one data message to every signed-in phone of these people. The app builds the notification itself (patient,
 * address, buttons), exactly as for alerts it finds on its own. Dead tokens are dropped. Never throws.
 */
export async function pushToUsers(userIds: string[], n: PushInput): Promise<{ sent: number; skipped?: string }> {
  const a = account()
  if (!a) return { sent: 0, skipped: 'not configured' }
  try {
    const devices = await Device.find({ userId: { $in: userIds }, revokedAt: null, pushToken: { $nin: [null, ''] } }).select('pushToken').lean<any[]>()
    if (!devices.length) return { sent: 0 }
    const bearer = await accessToken(a)
    const data: Record<string, string> = {
      title: n.title ?? '',
      body: n.body ?? '',
      type: n.type ?? '',
      requestId: n.requestId ? String(n.requestId) : '',
      url: n.url ?? '',
      priority: n.priority ?? 'normal',
      at: new Date().toISOString(),
    }
    let sent = 0
    await Promise.allSettled(
      devices.map(async (d) => {
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify({ message: { token: d.pushToken, data, android: { priority: 'HIGH', ttl: '86400s' } } }),
          signal: AbortSignal.timeout(6000),
        })
        if (res.ok) {
          sent++
          return
        }
        const text = await res.text().catch(() => '')
        // the app was removed or the token replaced: stop sending to it
        if (res.status === 404 || /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT/.test(text)) await Device.updateOne({ _id: d._id }, { $unset: { pushToken: 1 } })
      }),
    )
    return { sent }
  } catch (e) {
    console.warn('[push] not sent:', (e as Error)?.message)
    return { sent: 0, skipped: 'error' }
  }
}
