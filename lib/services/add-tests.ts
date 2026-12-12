import 'server-only'
// Tests added during a visit (the doctor or family asks for one more): appended, never replacing the list, so two
// people adding at once both stay. Picks from H360's catalog keep their code and price; typed names stay names.
// The answer says which tubes to draw now. The coordinator and front desk get a push to bill them in H360 (H360
// itself is only read — billing there stays a person's action). No WhatsApp.
import { z } from 'zod'
import { TestItemInput, testNames } from '../schemas'
import { bad, conflict, forbidden } from '../api'
import { audit } from '../audit'
import { can } from '../constants'
import { background, notifyRoles } from '../messaging'
import { taka } from '../format'
import type { SessionUser } from '../auth'
import { tubesFor, visitTests, type TubeConfig } from '../tubes'
import { tubeConfig } from './tubes'
import { isTeamMember } from './requests'

type Meta = { ip?: string; userAgent?: string; client?: string }

export const AddTestsInput = z.object({
  items: z.array(TestItemInput).max(30).default([]),
  names: z.array(z.string().trim().min(2).max(120)).max(30).default([]),
})

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

/** What is new: picks whose code (or, without a code, name) is not on the visit yet; typed names not already there. */
export function newTests(r: { testItems?: any[]; tests?: string[] }, input: z.infer<typeof AddTestsInput>) {
  const items: any[] = r.testItems ?? []
  const codes = new Set(items.map((i) => String(i.code ?? '')).filter(Boolean))
  const names = new Set([...items.map((i) => key(i.name)), ...(r.tests ?? []).map(key)])
  const picks: z.infer<typeof TestItemInput>[] = []
  for (const i of input.items) {
    if ((i.code && codes.has(i.code)) || names.has(key(i.name))) continue
    picks.push(i)
    if (i.code) codes.add(i.code)
    names.add(key(i.name))
  }
  const typed: string[] = []
  for (const n of input.names) {
    if (names.has(key(n))) continue
    typed.push(n.trim())
    names.add(key(n))
  }
  return { picks, typed }
}

/** Tubes needed after the change that were not needed before, or that now hold more tests. */
export function tubeChanges(before: { name: string; code?: string | null; dept?: string | null }[], after: typeof before, cfg: TubeConfig) {
  const a = tubesFor(before, cfg).needs
  return tubesFor(after, cfg)
    .needs.map((n) => {
      const was = a.find((x) => x.tube.key === n.tube.key)
      const added = n.tests.filter((t) => !was?.tests.includes(t))
      return { key: n.tube.key, name: n.tube.name, cap: n.tube.cap, shape: n.tube.shape, band: n.tube.band, isNew: !was, extra: !!was && n.count > was.count, tests: added }
    })
    .filter((x) => x.isNew || x.extra || x.tests.length)
}

export async function addTests(r: any, input: z.infer<typeof AddTestsInput>, user: SessionUser, meta: Meta = {}) {
  const team = isTeamMember(user, r)
  if (!team && !can(user, 'requests.manage')) throw forbidden('Only the care team or a coordinator can add tests')
  if (['CLOSED', 'CANCELLED'].includes(r.status)) throw conflict('CLOSED', 'This visit is closed — tests can no longer be added')
  if (!input.items.length && !input.names.length) throw bad('Pick or type at least one test')
  const { picks, typed } = newTests(r, input)
  if (!picks.length && !typed.length) throw bad('These tests are already on the visit')
  const before = visitTests(r)
  const now = new Date()
  const stamp = { addedAt: now, addedBy: user.id, addedByName: user.name }
  const items = [...(r.testItems ?? []).map((i: any) => (typeof i.toObject === 'function' ? i.toObject() : i)), ...picks.map((p) => ({ ...p, ...stamp }))]
  const plain = [...(r.tests ?? []).filter((t: string) => !items.some((i: any) => key(i.name) === key(t))), ...typed]
  r.testItems = items
  r.tests = testNames(items, plain)
  if (typed.length) r.testsAdded = [...(r.testsAdded ?? []), ...typed.map((name) => ({ name, at: now, by: user.id, byName: user.name }))]
  r.version = (r.version ?? 0) + 1
  await r.save()
  const all = [...picks.map((p) => p.name), ...typed]
  await audit(user, 'request.tests_added', 'request', r._id, { after: { tests: all, codes: picks.map((p) => p.code).filter(Boolean), prices: picks.map((p) => p.price), status: r.status, by: team ? 'care team' : 'coordinator' }, label: r.requestNo }, meta)
  const cfg = await tubeConfig()
  const changes = tubeChanges(before, visitTests(r), cfg)
  // the coordinator and front desk: bill them in H360 (a push only)
  const sum = picks.reduce((a, p) => a + (Number(p.price) || 0), 0)
  background(() =>
    notifyRoles(
      ['HC_ADMIN', 'FRONT_DESK'],
      {
        type: 'TESTS_ADDED',
        title: `${all.length} test${all.length === 1 ? '' : 's'} added · ${r.requestNo}`,
        body: `${all.join(', ')}${sum ? ` · ${taka(sum)}` : ''} · by ${user.name} — bill in H360`,
        requestId: r._id,
        url: `/requests/${r._id}?tab=invoice`,
      },
      user.id,
    ),
  )
  return { added: all, tubes: changes }
}
