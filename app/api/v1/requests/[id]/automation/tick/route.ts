import { route, bad } from '@/lib/api'
import { isOid } from '@/lib/models'
import { runReminders } from '@/lib/services/reminders'

/** POST /api/v1/requests/:id/automation/tick — send this visit's reminders that are due now. The open Automation tab
 *  calls it once when a countdown reaches zero (no polling), so a reminder does not wait for the 5-minute timer. */
export const POST = route<{ id: string }>(
  async ({ params }) => {
    if (!isOid(params.id)) throw bad('Unknown visit')
    return runReminders({ onlyId: params.id })
  },
  { perm: 'requests.readAll' },
)
