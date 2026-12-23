/** Slim, serialisable request row used by the board (Kanban + table) client components. */
export type BoardRow = {
  id: string
  requestNo: string
  short: string
  status: string
  priority: string
  patientId: string
  patient: string
  patientPhoto?: string
  ageGender: string
  phone: string
  area: string
  services: string
  /** code + name of each service — the cartoon badge of the kind of visit (components/ui/ServiceBadge.tsx) */
  serviceList: { code: string; name: string }[]
  schedule: string
  staff: { id: string; name: string; short: string; photoUrl?: string } | null
  sla: { tone: string; label: string } | null
  /** live elapsed timer (IN_PROGRESS) */
  checkInAt: string | null
  planned: number
  hasSchedule: boolean
  /** visit time (ISO) — the live countdown on the cards */
  scheduledAt?: string | null
  /** household visit (2+ patients at one address, one trip): the shared key, size, colour and the other members */
  household?: { key: string; size: number; tone: number; others: { short: string; name: string; status: string }[] }
}

export type Option = { value: string; label: string }
