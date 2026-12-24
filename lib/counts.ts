import 'server-only'
import { Equipment, HomecareRequest, StoreLoan } from './models'
import { ACTIVE_STATUSES } from './constants'
import { memo } from './memo'

/**
 * The sidebar badges every staff page shows (open requests, store items low / out of stock + overdue loans) — the same
 * for everyone, so they are counted at most every 20 s per server instead of on every click.
 */
export function sidebarCounts(): Promise<{ open: number; store: number; reviews: number; automation: number }> {
  return memo('counts:sidebar', 20_000, async () => {
    const [open, store, overdueLoans, reviews, automation] = await Promise.all([
      HomecareRequest.countDocuments({ status: { $in: ACTIVE_STATUSES }, deletedAt: null }),
      Equipment.countDocuments({ isActive: { $ne: false }, $or: [{ stock: { $lte: 0 } }, { $expr: { $and: [{ $gt: ['$alertBelow', 0] }, { $lte: ['$stock', '$alertBelow'] }] } }] }),
      StoreLoan.countDocuments({ status: { $in: ['OPEN', 'PARTLY_RETURNED'] }, dueAt: { $lt: new Date() } }),
      // Reviews: 1–2 ★ nobody has resolved yet (same rule as followUpCount() in lib/services/reviews.ts)
      HomecareRequest.countDocuments({ 'feedback.rating': { $gte: 1, $lte: 2 }, 'feedback.followUp.status': { $ne: 'RESOLVED' }, deletedAt: null }),
      // Automation: visits whose reminders are running (same rule as runningCount() in lib/services/reminders.ts)
      HomecareRequest.countDocuments({ 'automation.on': true, status: { $in: ['CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE'] }, deletedAt: null, scheduledAt: { $gt: new Date() } }),
    ])
    return { open, store: store + overdueLoans, reviews, automation }
  })
}
