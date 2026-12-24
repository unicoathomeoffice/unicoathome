import { z } from 'zod'
import { MAX_TIMES } from '@/lib/reminders'

const Role = z.object({ on: z.boolean(), times: z.array(z.number().int()).max(MAX_TIMES * 2), app: z.boolean(), wa: z.boolean(), direct: z.boolean(), text: z.string().max(1500).optional() })

export const TemplateInput = z.object({
  name: z.string().trim().min(1).max(80),
  note: z.string().trim().max(200).optional(),
  isDefault: z.boolean().optional(),
  services: z.array(z.string().max(40)).max(60),
  autoStart: z.boolean(),
  roles: z.object({ PATIENT: Role.optional(), STAFF: Role.optional(), DRIVER: Role.optional(), CAR_SUPERVISOR: Role.optional(), SECURITY: Role.optional(), COORDINATOR: Role.optional() }),
})
