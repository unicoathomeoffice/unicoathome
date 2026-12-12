import 'server-only'
import { User } from './models'
import { memo } from './memo'

// A staff member's WhatsApp number when it differs from their phone. Numbers typed in Settings (heads of department,
// saved people, supervisors, cash counter…) and any other send made to a staff member's phone go to their own
// WhatsApp number instead — the one place every WhatsApp passes through (queueWhatsApp, prepareWhatsApp).

const last10 = (p?: string | null) => String(p ?? '').replace(/\D/g, '').slice(-10)

/** phone (last 10 digits) → WhatsApp number, for staff whose WhatsApp differs from their phone (cached 60 s). */
async function staffWaMap(): Promise<Map<string, string>> {
  return memo('wa-redirect:staff', 60_000, async () => {
    const users = await User.find({ whatsapp: { $nin: [null, ''] }, deletedAt: null }).select('phone whatsapp').lean<any[]>()
    const m = new Map<string, string>()
    for (const u of users) {
      const p = last10(u.phone)
      const w = last10(u.whatsapp)
      if (p.length === 10 && w.length === 10 && p !== w) m.set(p, u.whatsapp)
    }
    return m
  })
}

/** The number to actually WhatsApp: a staff member's own WhatsApp number when `to` is their (different) phone. */
export async function preferWhatsApp(to: string): Promise<string> {
  const k = last10(to)
  if (k.length !== 10) return to // groups (g:…), hidden numbers (lid:…), short codes: as they are
  try {
    return (await staffWaMap()).get(k) ?? to
  } catch {
    return to
  }
}
