import 'server-only'
import { Equipment, HomecareRequest, StoreLoan } from './models'
import { ACTIVE_STATUSES } from './constants'
import { memo } from './memo'

/**
 * The sidebar badges every staff page shows (open requests, store items low / out of stock + overdue loans) — the same
 * for everyone, so they are counted at most every 20 s per server instead of on every click.
 */
export function sidebarCounts(): Promise<{ open: number; store: number }> {
  return memo('counts:sidebar', 20_000, async () => {
    const [open, store, overdueLoans] = await Promise.all([
      HomecareRequest.countDocuments({ status: { $in: ACTIVE_STATUSES }, deletedAt: null }),
      Equipment.countDocuments({ isActive: { $ne: false }, $or: [{ stock: { $lte: 0 } }, { $expr: { $and: [{ $gt: ['$alertBelow', 0] }, { $lte: ['$stock', '$alertBelow'] }] } }] }),
      StoreLoan.countDocuments({ status: { $in: ['OPEN', 'PARTLY_RETURNED'] }, dueAt: { $lt: new Date() } }),
    ])
    return { open, store: store + overdueLoans }
  })
}
