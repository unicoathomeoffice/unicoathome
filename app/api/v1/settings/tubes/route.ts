import { route, body, clientMeta, bad } from '@/lib/api'
import { audit } from '@/lib/audit'
import { getSettings, saveSetting } from '@/lib/settings'
import { BUILTIN_TUBE_RULES, BUILTIN_TUBES, mergeTubes, TubeConfigInput, type Tube, type TubeRule } from '@/lib/tubes'

/** GET /api/v1/settings/tubes — the sample tubes and the test → tube rules (built-ins with any edits, plus added ones). */
export const GET = route(async () => mergeTubes((await getSettings()).testTubes), { perm: 'requests.manage' })

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const normTube = (t: Tube) => ({ ...t, band: t.band || undefined, additive: t.additive || undefined, volume: t.volume || undefined, note: t.note || undefined })
const normRule = (r: TubeRule) => ({ ...r, words: r.words ?? [], codes: r.codes ?? [] })

/** PUT /api/v1/settings/tubes { tubes, rules } — save the lists. A built-in left as it was is not stored (later
 *  improvements still arrive); built-ins can be switched off but not removed. */
export const PUT = route(
  async ({ req, user }) => {
    const input = await body(req, TubeConfigInput)
    const keys = new Set<string>()
    for (const t of input.tubes) {
      if (keys.has(t.key)) throw bad(`Two tubes share the key "${t.key}"`)
      keys.add(t.key)
    }
    const ids = new Set<string>()
    for (const r of input.rules) {
      if (ids.has(r.id)) throw bad(`Two rules share the id "${r.id}"`)
      ids.add(r.id)
      if (r.tube !== 'none' && !keys.has(r.tube)) throw bad(`The rule "${r.label}" points to a tube that does not exist`)
    }
    const tubes = (input.tubes as Tube[]).filter((t) => {
      const b = BUILTIN_TUBES.find((x) => x.key === t.key)
      return !b || !same(normTube(b), normTube(t))
    })
    const rules = (input.rules as TubeRule[]).filter((r) => {
      const b = BUILTIN_TUBE_RULES.find((x) => x.id === r.id)
      return !b || !same(normRule(b), normRule(r))
    })
    const before = mergeTubes((await getSettings()).testTubes)
    await saveSetting('testTubes', { tubes, rules }, user.id)
    const after = mergeTubes({ tubes, rules })
    await audit(user, 'settings.tubes', 'setting', 'testTubes', { before: { tubes: before.tubes.length, rules: before.rules.length }, after: { tubes: after.tubes.length, rules: after.rules.length, editedTubes: tubes.map((t) => t.name), editedRules: rules.map((r) => r.label) } }, clientMeta(req, user))
    return after
  },
  { perm: 'requests.manage' },
)
