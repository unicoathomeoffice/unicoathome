'use client'
// Settings → Sample tubes: try tests and see the tubes, edit the test → tube rules (words, H360 codes), and the tubes
// themselves (name, cap colour, additive, volume, order of draw, handling note). Built-ins can be edited, switched
// off or reset; added ones can be deleted. Saves the whole list (PUT /settings/tubes).
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, RotateCcw, Save, Search, Trash2 } from 'lucide-react'
import { api, Toggle, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import { BUILTIN_TUBE_RULES, BUILTIN_TUBES, isBuiltinRule, isBuiltinTube, ruleFor, tubesFor, type Tube, type TubeConfig, type TubeRule } from '@/lib/tubes'
import { TubeIcon, TubeRack } from '@/components/tubes/TubeRack'

const newId = () => `r_${Math.random().toString(36).slice(2, 9)}`
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

function ListField({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [raw, setRaw] = useState(value.join(', '))
  return <input className="hc-input h-9 text-[13px]" value={raw} placeholder={placeholder} onChange={(e) => { setRaw(e.target.value); onChange(list(e.target.value)) }} onBlur={() => setRaw(value.join(', '))} />
}

export function TubesEditor({ initial }: { initial: TubeConfig }) {
  const router = useRouter()
  const toast = useToast()
  const [tubes, setTubes] = useState<Tube[]>(initial.tubes)
  const [rules, setRules] = useState<TubeRule[]>(initial.rules)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<'try' | 'rules' | 'tubes'>('try')
  const [q, setQ] = useState('')
  const [sample, setSample] = useState('CBC\nHbA1c\nS. Creatinine\nLipid Profile\nFBS\nPT / INR\nUrine R/E\nUrine for C/S\nBlood C/S')

  const cfg = useMemo(() => ({ tubes, rules }), [tubes, rules])
  const tried = useMemo(() => tubesFor(list(sample.replace(/\n/g, ',')).map((name) => ({ name })), cfg), [sample, cfg])
  const why = useMemo(() => list(sample.replace(/\n/g, ',')).map((name) => ({ name, ...ruleFor({ name }, rules) })), [sample, rules])

  const setRule = (id: string, patch: Partial<TubeRule>) => {
    setRules((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    setDirty(true)
  }
  const setTube = (key: string, patch: Partial<Tube>) => {
    setTubes((l) => l.map((t) => (t.key === key ? { ...t, ...patch } : t)))
    setDirty(true)
  }
  async function save() {
    setBusy(true)
    try {
      const res = await api<TubeConfig>('/settings/tubes', { method: 'PUT', body: { tubes, rules } })
      setTubes(res.tubes)
      setRules(res.rules)
      setDirty(false)
      toast('Sample tubes saved', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  const shownRules = rules.filter((r) => !q.trim() || `${r.label} ${r.words.join(' ')} ${r.codes.join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()))
  const tubeName = (k: string) => (k === 'none' ? 'Not a sample' : tubes.find((t) => t.key === k)?.name ?? k)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['try', 'Try tests'],
            ['rules', `Test → tube rules · ${rules.length}`],
            ['tubes', `Tubes & containers · ${tubes.length}`],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cx('h-9 rounded-full px-4 text-[13px] font-semibold', tab === k ? 'bg-navy text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50')}>
            {l}
          </button>
        ))}
        <div className="flex-1" />
        <button type="button" disabled={!dirty || busy} onClick={save} className={btnClass('p')}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save
        </button>
      </div>

      {tab === 'try' && (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <div className="rounded-card bg-white p-4 shadow-card">
            <div className="hc-label">Tests (one per line, or comma)</div>
            <textarea className="hc-input min-h-[260px] text-[13px]" value={sample} onChange={(e) => setSample(e.target.value)} />
            <div className="mt-3 flex flex-col gap-1 text-[12px]">
              {why.map((w) => (
                <div key={w.name} className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate">{w.name}</span>
                  <span className={cx('flex-none font-semibold', w.tube ? 'text-slate-600' : 'text-[#B45309]')}>
                    {w.tube ? tubeName(w.tube) : 'Ask the lab'}
                    <span className="font-normal text-slate-400"> · {w.how === 'word' ? `"${w.rule?.label}"` : w.how}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-card bg-white p-4 shadow-card">
            <div className="mb-3 text-[15px] font-bold">What the collector sees</div>
            <TubeRack needs={tried.needs} unknown={tried.unknown} />
          </div>
        </div>
      )}

      {tab === 'rules' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex h-9 min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-slate-300 px-3">
              <Search size={15} className="text-slate-400" />
              <input className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a rule, word or code" />
            </div>
            <button type="button" className={btnClass('o')} onClick={() => { setRules((l) => [{ id: newId(), label: 'New rule', words: [], codes: [], tube: 'sst', active: true }, ...l]); setDirty(true); setQ('') }}>
              <Plus size={16} /> Add rule
            </button>
          </div>
          <div className="mb-2 text-[12px] text-slate-500">
            A test goes into the tube of the rule whose word is the longest match in its name (whole words; a word ending in * matches the start of a word, e.g. <code>physio*</code>). An H360 item code always wins. Your rules come first.
          </div>
          <div className="flex flex-col divide-y divide-slate-100">
            {shownRules.map((r) => {
              const builtin = isBuiltinRule(r.id)
              const orig = BUILTIN_TUBE_RULES.find((x) => x.id === r.id)
              const edited = orig && JSON.stringify(orig) !== JSON.stringify(r)
              return (
                <div key={r.id} className={cx('grid gap-2 py-3 md:grid-cols-[200px_1fr_200px_160px_auto] md:items-center', r.active === false && 'opacity-50')}>
                  <input className="hc-input h-9 text-[13px] font-semibold" value={r.label} onChange={(e) => setRule(r.id, { label: e.target.value })} />
                  <ListField value={r.words} onChange={(v) => setRule(r.id, { words: v })} placeholder="Words in the test name, comma between" />
                  <ListField value={r.codes} onChange={(v) => setRule(r.id, { codes: v })} placeholder="H360 item codes (optional)" />
                  <select className="hc-input h-9 text-[13px]" value={r.tube} onChange={(e) => setRule(r.id, { tube: e.target.value })}>
                    {tubes.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name}
                      </option>
                    ))}
                    <option value="none">Not a sample (ignore)</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <Toggle on={r.active !== false} onChange={(v) => setRule(r.id, { active: v })} label="" />
                    {builtin ? (
                      edited && (
                        <button type="button" title="Back to the built-in" onClick={() => setRule(r.id, { ...orig! })} className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
                          <RotateCcw size={15} />
                        </button>
                      )
                    ) : (
                      <button type="button" title="Delete this rule" onClick={() => { setRules((l) => l.filter((x) => x.id !== r.id)); setDirty(true) }} className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {tab === 'tubes' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-[12.5px] text-slate-500">Order of draw: lower numbers are drawn first. Containers (urine, stool…) come after the blood tubes.</div>
            <button
              type="button"
              className={btnClass('o')}
              onClick={() => {
                const key = `tube_${Math.random().toString(36).slice(2, 6)}`
                setTubes((l) => [...l, { key, name: 'New tube', cap: '#64748B', order: 9, shape: 'tube', emoji: '⚪', active: true }])
                setDirty(true)
              }}
            >
              <Plus size={16} /> Add tube
            </button>
          </div>
          <div className="flex flex-col divide-y divide-slate-100">
            {tubes.map((t) => {
              const orig = BUILTIN_TUBES.find((x) => x.key === t.key)
              const edited = orig && JSON.stringify(orig) !== JSON.stringify(t)
              const used = rules.filter((r) => r.tube === t.key).length
              return (
                <div key={t.key} className={cx('flex flex-wrap items-center gap-3 py-3', t.active === false && 'opacity-50')}>
                  <div className="flex h-[64px] w-[40px] flex-none items-end justify-center">
                    <TubeIcon tube={t} h={60} />
                  </div>
                  <div className="grid min-w-0 flex-1 gap-2 md:grid-cols-[1.3fr_90px_1fr_90px_70px_110px_60px]">
                    <input className="hc-input h-9 text-[13px] font-semibold" value={t.name} onChange={(e) => setTube(t.key, { name: e.target.value })} title="Name" />
                    <label className="flex items-center gap-1.5 text-[12px] text-slate-500" title="Cap colour">
                      <input type="color" value={t.cap} onChange={(e) => setTube(t.key, { cap: e.target.value.toUpperCase() })} className="h-9 w-12 cursor-pointer rounded border border-slate-300" />
                      cap
                    </label>
                    <input className="hc-input h-9 text-[13px]" value={t.additive ?? ''} onChange={(e) => setTube(t.key, { additive: e.target.value })} placeholder="Additive" />
                    <input className="hc-input h-9 text-[13px]" value={t.volume ?? ''} onChange={(e) => setTube(t.key, { volume: e.target.value })} placeholder="Volume" />
                    <input className="hc-input h-9 text-[13px]" type="number" min={0} max={99} value={t.order} onChange={(e) => setTube(t.key, { order: Number(e.target.value) || 0 })} title="Order of draw" />
                    <select className="hc-input h-9 text-[13px]" value={t.shape} onChange={(e) => setTube(t.key, { shape: e.target.value as Tube['shape'] })}>
                      <option value="tube">Tube</option>
                      <option value="bottle">Bottle</option>
                      <option value="container">Container</option>
                      <option value="swab">Swab</option>
                      <option value="slide">Slides</option>
                      <option value="syringe">Syringe</option>
                    </select>
                    <input className="hc-input h-9 text-center text-[15px]" value={t.emoji} onChange={(e) => setTube(t.key, { emoji: e.target.value })} title="WhatsApp colour dot" maxLength={4} />
                    <input className="hc-input h-9 text-[13px] md:col-span-7" value={t.use ?? ''} onChange={(e) => setTube(t.key, { use: e.target.value })} placeholder="Used for — which tests (shown in “Which tube is for what?”)" maxLength={240} />
                    <input className="hc-input h-9 text-[13px] md:col-span-7" value={t.note ?? ''} onChange={(e) => setTube(t.key, { note: e.target.value })} placeholder="Handling note (printed under the tube)" />
                    {t.active === false && (
                      // not stocked here: its tests go into another tube (e.g. no yellow gel tube → the red plain one)
                      <label className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-[#B45309] md:col-span-7">
                        Not used here · its tests go into
                        <select className="hc-input h-9 w-auto text-[13px]" value={t.useInstead ?? ''} onChange={(e) => setTube(t.key, { useInstead: e.target.value || undefined })}>
                          <option value="">— nothing (shown as “Ask the lab”)</option>
                          {tubes.filter((x) => x.key !== t.key && x.active !== false).map((x) => (
                            <option key={x.key} value={x.key}>
                              {x.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  <div className="flex flex-none flex-col items-end gap-1 text-[11.5px] text-slate-500">
                    <span>{used} rule{used === 1 ? '' : 's'}</span>
                    <div className="flex items-center gap-1">
                      <Toggle on={t.active !== false} onChange={(v) => setTube(t.key, { active: v })} label="" />
                      {isBuiltinTube(t.key) ? (
                        edited && (
                          <button type="button" title="Back to the built-in" onClick={() => setTube(t.key, { ...orig! })} className="flex size-8 items-center justify-center rounded-lg hover:bg-slate-100">
                            <RotateCcw size={15} />
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          title={used ? 'Move its rules to another tube first' : 'Delete this tube'}
                          disabled={used > 0}
                          onClick={() => { setTubes((l) => l.filter((x) => x.key !== t.key)); setDirty(true) }}
                          className="flex size-8 items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
