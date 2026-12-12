import { requireWebUser } from '@/lib/auth'
import { can } from '@/lib/constants'
import { HomecareRequest, isOid, Patient, User, Vehicle } from '@/lib/models'
import { peekRequestNo } from '@/lib/services/requests'
import { getSettings } from '@/lib/settings'
import { plain } from '@/lib/db'
import { isoDay } from '@/lib/format'
import { availability } from '@/lib/booking'
import { isPaired } from '@/lib/wa/status'
import { AdminPage } from '@/components/admin/AdminPage'
import { RequestForm, type FormPatient, type RepeatFrom } from '@/components/request-form/RequestForm'
import { activeServices, activeZones } from '@/lib/cached'

export const metadata = { title: 'New request · Unico HomeCare' }

export default async function NewRequestPage({ searchParams }: { searchParams: Promise<{ patientId?: string; q?: string; from?: string; past?: string }> }) {
  const user = await requireWebUser('requests.create')
  const { q, from, past } = await searchParams
  // a visit that already happened outside the system (admins): drivers and vehicles for its car
  const canPast = can(user, 'requests.pastEntry')
  const [drivers, vehicles] = canPast
    ? await Promise.all([
        User.find({ deletedAt: null, $or: [{ role: 'DRIVER' }, { roles: 'DRIVER' }] }).sort({ status: 1, name: 1 }).select('name status').lean<any[]>(),
        Vehicle.find({}).sort({ name: 1 }).select('name plate').lean<any[]>(),
      ])
    : [[], []]
  // "Book again": start from an earlier request (same patient, services, tests, car, duration, notes; new date)
  const src = from && isOid(from) ? await HomecareRequest.findOne({ _id: from, deletedAt: null }).lean<any>() : null
  const patientId = src ? String(src.patientId) : (await searchParams).patientId
  const repeat: RepeatFrom | null = src
    ? {
        requestNo: src.requestNo,
        when: src.scheduledAt ? new Date(src.scheduledAt).toISOString() : null,
        serviceCodes: (src.services ?? []).filter((s: any) => s.code !== 'OTHER').map((s: any) => s.code),
        otherService: (src.services ?? []).filter((s: any) => s.code === 'OTHER').map((s: any) => s.name).join(', '),
        tests: (src.tests ?? []).filter((t: string) => !(src.testItems ?? []).some((i: any) => i.name === t)),
        testItems: plain(src.testItems ?? []),
        transport: !!src.transport?.needed,
        duration: src.expectedDurationMin ?? null,
        complaint: src.clinical?.complaint ?? '',
        priority: src.priority ?? 'ROUTINE',
        refDoctor: src.clinical?.referringDoctor ?? '',
        instructions: src.assignment?.instructions ?? '',
      }
    : null
  const [settings, services, zones, counter, pre] = await Promise.all([
    getSettings(),
    activeServices(),
    activeZones(),
    peekRequestNo(),
    patientId && isOid(patientId) ? Patient.findOne({ _id: patientId, deletedAt: null }).lean<any>() : null,
  ])

  // the same live slot grid the public booking form shows (Settings → Online booking)
  const days = settings.booking.enabled ? await availability(settings.booking) : []

  let patient: FormPatient | null = null
  if (pre) {
    const latest = await HomecareRequest.find({ patientId: pre._id, deletedAt: null }).sort({ createdAt: -1 }).select('requestNo status scheduledAt').limit(1).lean<any[]>()
    const count = await HomecareRequest.countDocuments({ patientId: pre._id, deletedAt: null })
    patient = plain({ ...pre, latest: latest[0] ? { requestId: latest[0]._id, requestNo: latest[0].requestNo, status: latest[0].status, scheduledAt: latest[0].scheduledAt, count } : null })
  }

  return (
    <AdminPage title={repeat ? `Book again · ${repeat.requestNo}` : canPast && past ? 'Add a past visit' : 'New request'} crumbs={repeat ? 'Requests · New · same as an earlier visit (pick the new date)' : canPast && past ? 'Requests · a visit done without the system' : 'Requests · New'}>
      <RequestForm
        nextNo={counter}
        today={isoDay()}
        slots={settings.general.slots}
        booking={{ enabled: !!settings.booking.enabled, days: plain(days) }}
        zones={zones}
        services={services.map((s) => ({ code: s.code, name: s.name, category: s.category ?? '', fee: s.fee ?? 0, duration: s.defaultDurationMin ?? 45 }))}
        initialPatient={patient}
        initialQuery={q?.slice(0, 80)}
        canConfirm={can(user, 'requests.manage')}
        canAssign={can(user, 'requests.assign')}
        waPaired={await isPaired()}
        repeat={repeat}
        canPast={canPast}
        hospital={settings.general.hospitalLocation ? { lat: settings.general.hospitalLocation.lat ?? null, lng: settings.general.hospitalLocation.lng ?? null } : null}
        startPast={canPast && past === '1'}
        drivers={drivers.map((d) => ({ id: String(d._id), name: d.status === 'ACTIVE' ? d.name : `${d.name} (inactive)` }))}
        vehicles={vehicles.map((v) => ({ id: String(v._id), name: [v.name, v.plate].filter(Boolean).join(' · ') }))}
      />
    </AdminPage>
  )
}
