// Word-level diff for the AI panel: which words the answer added or took out, so a person sees at a glance what
// the AI changed (and that it changed something). Plain LCS on words — the texts are short (a box or a message).

export type DiffPart = { t: string; k: 'same' | 'add' | 'del' }

const split = (s: string) => s.match(/\s+|[^\s]+/g) ?? []

export function wordDiff(before: string, after: string): DiffPart[] {
  const a = split(before)
  const b = split(after)
  // too long for a quick table: show the answer as it is
  if (a.length * b.length > 400_000) return [{ t: after, k: 'add' }]
  const n = a.length
  const m = b.length
  const L: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out: DiffPart[] = []
  const push = (t: string, k: DiffPart['k']) => {
    const last = out[out.length - 1]
    if (last && last.k === k) last.t += t
    else out.push({ t, k })
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) push(a[i++], (j++, 'same'))
    else if (L[i + 1][j] >= L[i][j + 1]) push(a[i++], 'del')
    else push(b[j++], 'add')
  }
  while (i < n) push(a[i++], 'del')
  while (j < m) push(b[j++], 'add')
  return out
}

/** how many separate places changed (ignoring spaces-only changes) */
export const changeCount = (parts: DiffPart[]) => {
  let c = 0
  let inChange = false
  for (const p of parts) {
    const real = p.k !== 'same' && p.t.trim() !== ''
    if (real && !inChange) c++
    // a space between two changed words keeps it one change ("Home Healthcare Visit" → "home healthcare visit")
    inChange = p.k !== 'same' ? inChange || real : p.t.trim() === '' ? inChange : false
  }
  return c
}
