// Visit report blocks — shared by the report editor (/requests/:id/report), the print page (/print/report/:id) and
// Settings → Report templates. A report is an ordered list of blocks; "auto" blocks draw from the visit's data,
// "rich" blocks hold text the clinician writes, "table" blocks can override the visit's rows.
import { z } from 'zod'

export type BlockKind = 'auto' | 'rich' | 'table'
export type BlockType =
  | 'patient'
  | 'visit'
  | 'stamps'
  | 'checklist'
  | 'vitals'
  | 'medications'
  | 'complaint'
  | 'findings'
  | 'assessment'
  | 'plan'
  | 'followup'
  | 'labs'
  | 'notes'
  | 'text'
  | 'billing'
  | 'signature'

export type ReportBlock = {
  id: string
  type: BlockType
  title?: string
  hidden?: boolean
  /** rich: { html }; table: { rows: string[][] }; checklist: { hide: string[] }; auto blocks edited by hand: patient/stamps { rows }, labs/notes/billing { html } */
  data?: { html?: string; rows?: string[][]; hide?: string[] }
}

export type ReportTemplate = { id: string; name: string; services: string[]; blocks: { type: BlockType; title?: string; hidden?: boolean }[] }

export const BLOCK_DEFS: { type: BlockType; label: string; kind: BlockKind; hint: string; many?: boolean; cols?: string[] }[] = [
  { type: 'patient', label: 'Patient & visit', kind: 'auto', hint: 'Name, age, UHID, address, visit date, team with designations' },
  { type: 'stamps', label: 'Visit times', kind: 'auto', hint: 'Requested, confirmed, check-in, check-out, duration' },
  { type: 'complaint', label: 'Chief complaint / history', kind: 'rich', hint: 'Why the visit was needed' },
  { type: 'vitals', label: 'Vital signs', kind: 'table', hint: 'BP, pulse, SpO₂… from the visit — editable', cols: ['Vital', 'Value', 'Unit'] },
  { type: 'checklist', label: 'Checklist', kind: 'auto', hint: 'Steps done, time and by whom' },
  { type: 'findings', label: 'Examination / findings', kind: 'rich', hint: 'What was found' },
  { type: 'medications', label: 'Medication given', kind: 'table', hint: 'Drug, dose, route, time — editable', cols: ['Drug', 'Dose', 'Route', 'Time'] },
  { type: 'labs', label: 'Samples & lab results', kind: 'auto', hint: 'Tests collected and results' },
  { type: 'assessment', label: 'Assessment / impression', kind: 'rich', hint: 'Clinical impression' },
  { type: 'plan', label: 'Plan & advice', kind: 'rich', hint: 'Advice, care plan, red flags' },
  { type: 'followup', label: 'Follow-up', kind: 'rich', hint: 'Next visit and instructions' },
  { type: 'notes', label: 'Clinical & nursing notes', kind: 'auto', hint: 'Notes written on the visit' },
  { type: 'text', label: 'Free text', kind: 'rich', hint: 'Any heading and text', many: true },
  { type: 'billing', label: 'Billing', kind: 'auto', hint: 'Bill, payment, invoice' },
  { type: 'signature', label: 'Signatures', kind: 'auto', hint: 'Patient confirmation, staff, coordinator' },
]
export const blockDef = (t: BlockType) => BLOCK_DEFS.find((b) => b.type === t)!

/** The report as it always looked — what an unedited visit shows. */
export const DEFAULT_LAYOUT: BlockType[] = ['patient', 'stamps', 'checklist', 'vitals', 'labs', 'medications', 'notes', 'billing', 'signature']

let n = 0
export const newBlockId = () => `b${Date.now().toString(36)}${(n++).toString(36)}`

export function blocksFromLayout(layout: { type: BlockType; title?: string; hidden?: boolean }[]): ReportBlock[] {
  return layout.map((l) => ({ id: newBlockId(), type: l.type, title: l.title, hidden: l.hidden }))
}

// ---------------------------------------------------------------- safety: only simple formatting survives
const ALLOWED = new Set(['b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'p', 'br', 'h3', 'div', 'span'])
/** Strip everything except simple formatting tags (no attributes, no scripts, no links). */
export function sanitizeHtml(html: string): string {
  return String(html ?? '')
    .slice(0, 20_000)
    .replace(/<\s*(script|style|iframe|object|embed|svg|math)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(\/?)\s*([a-z0-9]+)[^>]*>/gi, (_m, close: string, tag: string) => (ALLOWED.has(tag.toLowerCase()) ? `<${close}${tag.toLowerCase()}>` : ''))
}

const TYPES = BLOCK_DEFS.map((b) => b.type) as [BlockType, ...BlockType[]]
export const ReportBlockInput = z.object({
  id: z.string().max(40),
  type: z.enum(TYPES),
  title: z.string().trim().max(80).optional(),
  hidden: z.boolean().optional(),
  data: z
    .object({
      html: z.string().max(20_000).optional(),
      rows: z.array(z.array(z.string().max(1000)).max(6)).max(60).optional(),
      hide: z.array(z.string().max(60)).max(80).optional(),
    })
    .optional(),
})
export const ReportSaveInput = z.object({ blocks: z.array(ReportBlockInput).max(40), templateId: z.string().max(40).optional() })

export const TemplateInput = z.object({
  id: z.string().max(40),
  name: z.string().trim().min(2).max(60),
  services: z.array(z.string().max(40)).max(40),
  blocks: z.array(z.object({ type: z.enum(TYPES), title: z.string().trim().max(80).optional(), hidden: z.boolean().optional() })).max(40),
})

export function cleanBlocks(blocks: z.infer<typeof ReportBlockInput>[]): ReportBlock[] {
  return blocks.map((b) => ({ ...b, data: b.data ? { ...b.data, html: b.data.html != null ? sanitizeHtml(b.data.html) : undefined } : undefined }))
}
