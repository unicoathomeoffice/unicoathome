import 'server-only'
import { z } from 'zod'
import { getSettings } from '../settings'
import { mergeTubes, tubesFor, visitTests, type TubeConfig } from '../tubes'
import { can } from '../constants'
import { audit } from '../audit'
import { bad, forbidden } from '../api'
import type { SessionUser } from '../auth'

type Meta = Parameters<typeof audit>[5]

/** Built-in tubes and rules with the admin's edits (Settings → Sample tubes). */
export async function tubeConfig(): Promise<TubeConfig> {
  return mergeTubes((await getSettings()).testTubes)
}

/** The tubes a request's tests need, with what has been ticked as collected. */
export async function tubesForRequest(r: any) {
  const cfg = await tubeConfig()
  const { needs, unknown } = tubesFor(visitTests(r), cfg)
  const done: Record<string, boolean> = {}
  for (const t of r.visit?.tubes ?? []) if (t.done) done[t.key] = true
  // "Which tube is for what": every tube in use here (switched-off ones say which tube replaces them)
  const guide = cfg.tubes.filter((t) => t.active !== false || t.useInstead)
  // tubes holding a test added during the visit and not collected yet: "New" on the cards, so the extra tube isn't missed
  const added = new Set([...(r.testItems ?? []).filter((t: any) => t.addedAt).map((t: any) => String(t.name).toLowerCase()), ...(r.testsAdded ?? []).map((t: any) => String(t.name).toLowerCase())])
  const fresh = needs.filter((n) => !done[n.tube.key] && n.tests.some((t) => added.has(t.toLowerCase()))).map((n) => n.tube.key)
  return { needs, unknown, done, guide, fresh, collected: (r.visit?.tubes ?? []).filter((t: any) => t.done).map((t: any) => ({ key: t.key, at: t.doneAt, by: t.doneByName })) }
}

export const TubeTickInput = z.object({ key: z.string().trim().min(1).max(30), done: z.boolean(), deviceAt: z.string().optional() })

const onTeam = (r: any, userId: string) => [r.assignment?.primaryStaffId, ...(r.assignment?.secondaryStaffIds ?? [])].map(String).includes(userId)

/** Tick / untick a tube as collected — the team, or a coordinator with requests.manage, until the visit is closed. */
export async function tickTube(r: any, input: z.infer<typeof TubeTickInput>, user: SessionUser, meta: Meta) {
  if (!onTeam(r, user.id) && !can(user, 'requests.manage')) throw forbidden('Only the care team can tick the tubes')
  if (['CLOSED', 'CANCELLED'].includes(r.status)) throw bad('This visit is closed')
  const { needs } = await tubesForRequest(r)
  const need = needs.find((n) => n.tube.key === input.key)
  if (!need) throw bad('This visit does not need that tube')
  const at = input.deviceAt && !isNaN(Date.parse(input.deviceAt)) && Date.parse(input.deviceAt) <= Date.now() + 5 * 60_000 ? new Date(input.deviceAt) : new Date()
  const list: any[] = (r.visit?.tubes ?? []).map((t: any) => (typeof t.toObject === 'function' ? t.toObject() : t))
  const i = list.findIndex((t) => t.key === input.key)
  const row = { key: input.key, name: need.tube.name, count: need.count, done: input.done, doneAt: input.done ? at : undefined, doneBy: input.done ? user.id : undefined, doneByName: input.done ? user.name : undefined }
  if (i >= 0) list[i] = row
  else list.push(row)
  r.set('visit.tubes', list)
  await r.save()
  await audit(user, input.done ? 'visit.tube' : 'visit.untube', 'request', r._id, { after: { tube: need.tube.name, tests: need.tests, done: input.done }, label: r.requestNo }, meta)
  return { ok: true, done: input.done }
}
