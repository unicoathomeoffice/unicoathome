import { route, body, clientMeta } from '@/lib/api'
import { loadRequest } from '@/lib/services/requests'
import { tickTube, TubeTickInput, tubesForRequest } from '@/lib/services/tubes'

/** GET /api/v1/requests/:id/tubes — the tubes the visit's tests need (order of draw), what is collected, what to ask the lab. */
export const GET = route<{ id: string }>(async ({ user, params }) => {
  const { needs, unknown, done } = await tubesForRequest(await loadRequest(params.id, user))
  return { needs, unknown, done }
})

/** PATCH /api/v1/requests/:id/tubes { key, done, deviceAt? } — tick a tube / container as collected. */
export const PATCH = route<{ id: string }>(async ({ req, user, params }) => {
  const r = await loadRequest(params.id, user)
  return tickTube(r, await body(req, TubeTickInput), user, clientMeta(req, user))
})
