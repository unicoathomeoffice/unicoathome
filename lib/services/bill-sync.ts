import 'server-only'
// The bill is the truth: once a hospital bill (H360 or uploaded) is on a visit, the visit's tests follow its lines —
// automatically when a bill is added / changed, or by the "Make the visit match the bill" button. The earlier list is
// kept for Undo. Runs inside the request that changes the bill (no job, no polling); H360 is only read.
import { ServiceType } from '../models'
import { audit } from '../audit'
import { catalogItemByName } from '../h360-items'
import { sameItem } from './bill-match'
import { requestTests } from '../visit-details'
import type { SessionUser } from '../auth'

type Meta = Parameters<typeof audit>[5]
export type MatchResult = { changed: boolean; added: string[]; removed: string[]; invoiceNos: string[] }

const obj = (x: any) => (x?.toObject ? x.toObject() : x)
/** plain copy of a nested path (a Mongoose nested object is not a plain one) */
const copy = (x: any) => (x == null ? null : JSON.parse(JSON.stringify(x)))
const key = (code?: string | null, name?: string | null) =>
  code
    ? `c:${String(code).toLowerCase()}`
    : `n:${String(name ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()}`

/** Invoices that count (not re-billed) and have their lines read. */
const billsOf = (r: any): any[] => (r.billing?.invoices ?? []).filter((i: any) => !i.replacedBy && (i.items ?? []).length)

/**
 * Give every bill line its H360 code (found once by name, then stored) and say whether it is the home care charge of
 * one of the visit's services or a test. H360 not answering is fine: the line keeps its name and is matched by name.
 */
async function classify(r: any) {
  const real = (r.services ?? []).filter((s: any) => s.code !== 'OTHER')
  const ids = real.map((s: any) => s.serviceTypeId).filter(Boolean)
  const types = ids.length ? await ServiceType.find({ _id: { $in: ids } }).select('h360Code').lean<any[]>() : []
  const serviceCodes = new Set(types.map((t) => String(t.h360Code ?? '').trim().toLowerCase()).filter(Boolean))
  const lines: any[] = billsOf(r).flatMap((i: any) => [...i.items])
  await Promise.all(
    lines.map(async (it) => {
      if (!it.code) {
        const hit = await catalogItemByName(String(it.name ?? '')).catch(() => null)
        if (hit) {
          it.code = hit.code
          it.dept = hit.dept
        }
      }
      const service = (!!it.code && serviceCodes.has(String(it.code).toLowerCase())) || real.some((s: any) => sameItem(s.name, it.name))
      it.kind = service ? 'service' : 'test'
    }),
  )
  return lines
}

/**
 * Make the visit's tests the bill's test lines (H360 code + rate) and drop the typed "other service" text. Real service
 * types stay as they are — they drive the checklist and the bag. Changes `r` in memory; the caller saves.
 * Automatic runs leave the visit alone after an Undo, and when the bill has no test line (e.g. only the home charge
 * was billed so far) — the team still needs to see what to collect.
 */
export async function matchToBill(r: any, o: { by: SessionUser; auto: boolean }): Promise<MatchResult | null> {
  if (o.auto && r.billing?.matchOff) return null
  const bills = billsOf(r)
  if (!bills.length) return null
  const lines = await classify(r)
  const seen = new Set<string>()
  const testLines = lines.filter((l) => {
    if (l.kind !== 'test' || !String(l.name ?? '').trim()) return false
    const k = key(l.code, l.name)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  if (o.auto && !testLines.length) return null

  const oldItems: any[] = (r.testItems ?? []).map(obj)
  const oldTests = requestTests(r)
  const services: any[] = (r.services ?? []).map(obj)
  const real = services.filter((s) => s.code !== 'OTHER')
  const typed = services.filter((s) => s.code === 'OTHER')
  const testItems = testLines.map((l) => ({ code: l.code ?? '', name: String(l.name).trim(), price: (Number(l.rate) || 0) * (Number(l.qty) || 1), dept: l.dept }))
  const tests = testItems.map((t) => t.name)
  const dropTyped = real.length > 0 && typed.length > 0 // a visit is never left without a service

  const same = JSON.stringify(oldItems.map((t) => [t.code ?? '', t.name, t.price ?? 0])) === JSON.stringify(testItems.map((t) => [t.code, t.name, t.price])) && oldTests.length === tests.length
  const invoiceNos = bills.map((b) => b.invoiceNo).filter(Boolean)
  if (same && !dropTyped) return { changed: false, added: [], removed: [], invoiceNos }

  // keep the list from before the first match — a second bill must not overwrite what Undo goes back to
  const before = r.billing?.match?.at ? copy(r.get('billing.match.before')) ?? {} : { testItems: oldItems, tests: [...(r.tests ?? [])], other: typed.map((s) => s.name) }
  r.set('testItems', testItems)
  r.set('tests', tests)
  if (dropTyped) r.set('services', real)
  r.set('billing.match', { at: new Date(), by: o.by.id, auto: o.auto, invoiceNos, before })
  if (!o.auto) r.set('billing.matchOff', undefined)
  return {
    changed: true,
    added: tests.filter((t) => !oldTests.some((x) => sameItem(x, t))),
    removed: [...oldTests.filter((t) => !tests.some((x) => sameItem(x, t))), ...(dropTyped ? typed.map((s) => s.name) : [])],
    invoiceNos,
  }
}

/** Put the list from before the match back (in memory; the caller saves). `off` = also stop the automatic match. */
export function restoreBeforeMatch(r: any, off: boolean): MatchResult | null {
  if (!r.billing?.match?.at) return null
  const b = copy(r.get('billing.match.before')) ?? {}
  const now = requestTests(r)
  const services: any[] = (r.services ?? []).map(obj)
  const back = (b.other ?? []).filter((n: string) => n && !services.some((s) => s.name === n)).map((name: string) => ({ code: 'OTHER', name }))
  r.set('testItems', b.testItems ?? [])
  r.set('tests', b.tests ?? [])
  if (back.length) r.set('services', [...services, ...back])
  r.set('billing.match', undefined)
  if (off) r.set('billing.matchOff', true)
  const after = requestTests(r)
  return { changed: true, added: after.filter((t) => !now.includes(t)), removed: now.filter((t) => !after.includes(t)), invoiceNos: [] }
}

/** After a bill was added / changed / removed (before the caller's save): follow the bill, or go back when none is left. */
export async function followBill(r: any, user: SessionUser): Promise<MatchResult | null> {
  try {
    if (!billsOf(r).length) return restoreBeforeMatch(r, false)
    return await matchToBill(r, { by: user, auto: true })
  } catch {
    return null // the bill itself is saved either way; the Invoice tab still offers the button
  }
}

/** After the caller saved: audit the change and rewrite the WhatsApp messages still waiting for this visit. */
export async function afterMatch(r: any, m: MatchResult | null, user: SessionUser, meta: Meta = {}, action = 'request.bill_match') {
  if (!m?.changed) return 0
  await audit(user, action, 'request', r._id, { after: { added: m.added, removed: m.removed, invoices: m.invoiceNos, auto: r.billing?.match?.auto ?? undefined }, label: r.requestNo }, meta)
  const { refreshPending } = await import('../wa/outbox')
  return refreshPending({ requestId: r._id }).catch(() => 0)
}
