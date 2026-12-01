import { route, clientMeta } from '@/lib/api'
import { audit } from '@/lib/audit'
import { addDhakaZones } from '@/lib/master'
import { forgetMaster } from '@/lib/cached'

/** POST /api/v1/settings/zones/dhaka — add every Dhaka city area that is not a zone yet (safe to repeat). */
export const POST = route(
  async ({ req, user }) => {
    const out = await addDhakaZones()
    if (out.added.length) {
      forgetMaster()
      await audit(user, 'zones.add_dhaka', 'zone', null, { after: { added: out.added.length, staff: out.staff, names: out.added }, label: `${out.added.length} Dhaka areas` }, clientMeta(req, user))
    }
    return { added: out.added.length, staff: out.staff }
  },
  { perm: 'master.manage' },
)
