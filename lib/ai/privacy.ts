// Patient data never reaches DeepSeek: names, phone numbers, UHID / request numbers, emails and the address are swapped
// for placeholders before a call and put back in the answer. Client-safe (pure).

export type Known = { patient?: string | null; guardian?: string | null; requester?: string | null; staff?: (string | null | undefined)[]; uhid?: string | null; requestNo?: string | null; address?: string | null }
export type MaskMap = [placeholder: string, value: string][]

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PHONE = /(?:\+?880[\s-]?|\+?88[\s-]?0|0)?1[3-9]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const REQNO = /\bHC-\d{6}-\d{3,5}\b/gi

export function mask(text: string, known: Known = {}): { text: string; map: MaskMap } {
  let s = String(text ?? '')
  const map: MaskMap = []
  const put = (value: string | null | undefined, ph: string) => {
    const v = String(value ?? '').trim()
    if (v.length < 3) return
    const re = new RegExp(esc(v), 'gi')
    if (!re.test(s)) return
    s = s.replace(re, ph)
    map.push([ph, v])
  }
  // longest first, so "Mir Shafiqur Rahman" is swapped before a shorter name inside it
  const names: [string | null | undefined, string][] = [
    [known.address, '[ADDRESS]'],
    [known.patient, '[PATIENT]'],
    [known.guardian, '[GUARDIAN]'],
    [known.requester, '[REQUESTER]'],
    ...(known.staff ?? []).map((n, i) => [n, `[STAFF_${i + 1}]`] as [string | null | undefined, string]),
  ]
  names.sort((a, b) => String(b[0] ?? '').length - String(a[0] ?? '').length)
  for (const [v, ph] of names) put(v, ph)
  put(known.requestNo, '[REQUEST]')
  put(known.uhid, '[UHID]')
  let n = 0
  s = s.replace(REQNO, (m) => {
    const ph = '[REQUEST]'
    if (!map.some(([p]) => p === ph)) map.push([ph, m])
    return ph
  })
  s = s.replace(PHONE, (m) => {
    const ph = `[PHONE_${++n}]`
    map.push([ph, m])
    return ph
  })
  let e = 0
  s = s.replace(EMAIL, (m) => {
    const ph = `[EMAIL_${++e}]`
    map.push([ph, m])
    return ph
  })
  return { text: s, map }
}

export function unmask(text: string, map: MaskMap): string {
  let s = String(text ?? '')
  for (const [ph, v] of map) s = s.split(ph).join(v)
  return s
}

/** true when the text still holds something that looks like a phone number or email (never store that) */
export const looksPersonal = (s: string) => new RegExp(PHONE.source).test(s) || new RegExp(EMAIL.source, 'i').test(s)
