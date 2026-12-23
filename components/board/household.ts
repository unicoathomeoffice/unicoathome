// Household visits (lib/services/household.ts): one colour per household so linked visits are seen at a glance —
// the board's frame and rail, the table's bar and the tags all use the same tone.

export type HouseTone = { rail: string; bg: string; ring: string; text: string; chip: string }

export const HOUSE_TONES: HouseTone[] = [
  { rail: '#F59E0B', bg: '#FFFBEB', ring: '#FCD34D', text: '#92400E', chip: '#FEF3C7' }, // amber
  { rail: '#8B5CF6', bg: '#F5F3FF', ring: '#C4B5FD', text: '#5B21B6', chip: '#EDE9FE' }, // violet
  { rail: '#14B8A6', bg: '#F0FDFA', ring: '#5EEAD4', text: '#115E59', chip: '#CCFBF1' }, // teal
  { rail: '#F43F5E', bg: '#FFF1F2', ring: '#FDA4AF', text: '#9F1239', chip: '#FFE4E6' }, // rose
]

/** A stable tone index for a household key. */
export function houseTone(key: string): number {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return h % HOUSE_TONES.length
}
