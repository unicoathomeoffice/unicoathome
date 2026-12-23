import { z } from 'zod'
import { route, body, clientMeta, notFound } from '@/lib/api'
import { setSalute } from '@/lib/wa/outbox'

const Post = z.object({ gender: z.enum(['M', 'F']) })

/** POST { gender: 'M' | 'F' } — "Respected Sir" or "Madam" for a waiting message whose recipient's gender is unknown; remembered. */
export const POST = route<{ id: string }>(
  async ({ req, user, params }) => {
    const { gender } = await body(req, Post)
    const r = await setSalute(params.id, gender, user, clientMeta(req, user))
    if (!r) throw notFound('Waiting message')
    return r
  },
  { perm: 'messages.approve' },
)
