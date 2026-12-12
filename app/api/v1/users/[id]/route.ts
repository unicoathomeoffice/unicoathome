import { z } from 'zod'
import { route, body, clientMeta, notFound, bad, forbidden } from '@/lib/api'
import { User, Session, Device, Vehicle, HomecareRequest, isOid } from '@/lib/models'
import { forgetAuth, hashPassword } from '@/lib/auth'
import { audit, diff } from '@/lib/audit'
import { plain } from '@/lib/db'
import { UserInput } from '@/lib/schemas'
import { emailStaffApproved, settleNewUserApproval } from '@/lib/services/approvals'
import { background } from '@/lib/messaging'

export const GET = route<{ id: string }>(
  async ({ params }) => {
    if (!isOid(params.id)) throw notFound('User')
    const u = await User.findById(params.id).lean<any>()
    if (!u) throw notFound('User')
    const [sessions, recent] = await Promise.all([
      Session.find({ userId: params.id, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ lastSeenAt: -1 }).lean(),
      HomecareRequest.find({ $or: [{ 'assignment.primaryStaffId': params.id }, { 'assignment.secondaryStaffIds': params.id }] }).select('requestNo status scheduledAt patientSnapshot.name services').sort({ scheduledAt: -1 }).limit(20).lean(),
    ])
    return { user: plain(u), sessions: plain(sessions), recent: plain(recent) }
  },
  { perm: 'users.read' },
)

const Patch = UserInput.partial().extend({
  forceSignOut: z.boolean().optional(),
  resetPassword: z.boolean().optional(),
})

export const PATCH = route<{ id: string }>(
  async ({ req, user, params }) => {
    if (!isOid(params.id)) throw notFound('User')
    const u = await User.findById(params.id)
    if (!u) throw notFound('User')
    const sent = (await req.clone().json().catch(() => ({}))) ?? {}
    const { forceSignOut, resetPassword, password, ...parsed } = await body(req, Patch)
    // zod 4 applies .default() inside .partial() — keep only keys the client actually sent
    const input = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in sent)) as typeof parsed
    // extra permissions for one person (e.g. hospital WhatsApp): super admins only
    if ('grants' in input && !user.roles.includes('SUPER_ADMIN')) throw forbidden('Only a super admin can give extra access')
    const pick = (o: any) => ({ name: o.name, phone: o.phone, whatsapp: o.whatsapp, email: o.email, gender: o.gender, role: o.role, roles: o.roles, grants: o.grants, status: o.status, platformAccess: o.platformAccess, designationId: String(o.designationId ?? ''), customRoleId: String(o.customRoleId ?? ''), skills: o.skills, zones: o.zones, shift: o.shift, availability: o.availability })
    const before = pick(u.toObject())
    if (input.phone && input.phone !== u.phone && (await User.exists({ phone: input.phone, _id: { $ne: u._id } }))) throw bad('Phone already belongs to another user')
    for (const k of ['departmentId', 'designationId', 'vehicleId', 'supervisorId', 'email', 'customRoleId', 'gender'] as const) if (k in input && !input[k]) (input as any)[k] = undefined
    if (input.roles) input.roles = input.roles.filter((r) => r !== (input.role ?? u.role))
    u.set({ ...input, licenceExpiry: input.licenceExpiry ? new Date(input.licenceExpiry) : u.licenceExpiry })
    let temporaryPassword: string | undefined
    if (password) u.passwordHash = await hashPassword(password)
    if (resetPassword) {
      temporaryPassword = Math.random().toString(36).slice(2, 10) + 'A1'
      u.passwordHash = await hashPassword(temporaryPassword)
      u.mustChangePassword = true
    }
    await u.save()
    if (input.role === 'DRIVER' && input.vehicleId) await Vehicle.updateOne({ _id: input.vehicleId }, { driverId: u._id })
    if (before.status === 'PENDING' && input.status && input.status !== 'PENDING') {
      await settleNewUserApproval(u._id, input.status === 'ACTIVE', user)
      if (input.status === 'ACTIVE') background(() => emailStaffApproved(u))
    }
    if (forceSignOut || input.status === 'SUSPENDED' || resetPassword) {
      await Session.updateMany({ userId: u._id, revokedAt: null }, { revokedAt: new Date() })
      await Device.updateMany({ userId: u._id }, { $unset: { pushToken: 1, jti: 1 }, waHost: false }) // and their phones stop getting alerts
    }
    forgetAuth() // role, permissions, status or sign-out take effect on the next click
    await audit(user, input.status && input.status !== before.status ? `user.${input.status.toLowerCase()}` : 'user.update', 'user', u._id, { ...diff(before, pick(u.toObject())), label: u.name }, clientMeta(req, user))
    if (forceSignOut) await audit(user, 'user.force_sign_out', 'user', u._id, { label: u.name }, clientMeta(req, user))
    return { ok: true, temporaryPassword }
  },
  { perm: 'users.manage' },
)
