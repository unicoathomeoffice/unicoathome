import mongoose from 'mongoose'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/v1/health — warm-up ping for an uptime monitor (e.g. every 5 min): wakes a server instance and keeps its
 * MongoDB connection open, so the next real click doesn't wait for a cold start. No sign-in, no data.
 */
export async function GET() {
  const t = Date.now()
  try {
    await db()
    await mongoose.connection.db?.admin().ping()
    return Response.json({ ok: true, dbMs: Date.now() - t }, { headers: { 'cache-control': 'no-store' } })
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { 'cache-control': 'no-store' } })
  }
}
