import { route, body } from '@/lib/api'
import { AddressLearnInput, learnAddressFix } from '@/lib/services/address-learn'

/** POST /api/v1/address/learn — staff corrected the area the smart fill chose: the words they wrote become an alias,
 *  so the next address written that way fills right (free, no AI). */
export const POST = route(async ({ req, user }) => learnAddressFix(await body(req, AddressLearnInput), user), { perm: 'requests.create' })
