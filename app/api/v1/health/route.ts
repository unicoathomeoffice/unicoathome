import mongoose from 'mongoose'
import { db } from '@/lib/db'
import { getSettings } from '@/lib/settings'
import { sidebarCounts } from '@/lib/counts'

export const dynamic = 'force-dynamic'

/**
 * GET /api/v1/health — warm-up ping (GitHub Actions every 5 min: .github/workflows/keep-warm.yml). Wakes a server
 * instance, keeps its MongoDB connection open and fills the shared caches (settings, board counts), so the next real
 * click doesn't wait for a cold start. No sign-in, no data returned.
 */
export async function GET() {
  const t = Date.now()
  try {
    await db()
    await mongoose.connection.db?.admin().ping()
    const dbMs = Date.now() - t
    await Promise.all([getSettings(), sidebarCounts()]).catch(() => null)
    return Response.json({ ok: true, dbMs }, { headers: { 'cache-control': 'no-store' } })
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { 'cache-control': 'no-store' } })
  }
}
