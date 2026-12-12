import { route, qp } from '@/lib/api'
import { addressSuggest } from '@/lib/services/address-learn'

/** GET /api/v1/address/suggest?house=&road=&area= — a pin used before at this address, the common landmarks / roads of
 *  the area and the learned area aliases (address form smart fill). Staff only: places are other patients' homes. */
export const GET = route(
  async ({ req }) => {
    const p = qp(req)
    return addressSuggest({ house: p.get('house')?.slice(0, 40) ?? '', road: p.get('road')?.slice(0, 160) ?? '', area: p.get('area')?.slice(0, 80) ?? '' })
  },
  { perm: 'requests.create' },
)
