'use client'
// Settings → AI: the limits and switches form, the connection test, and what the AI has learned (words and remembered
// answers — masked) with correct / delete / clear all.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, PlugZap, RotateCcw, Save, Trash2 } from 'lucide-react'
import { api, Toggle, useToast } from '@/components/client'
import { Card, CardHeader, btnClass } from '@/components/ui'
import { cx } from '@/lib/format'

type AiSettings = {
  enabled: boolean
  model: string
  monthlyUsd: number
  dailyUsd: number
  perUserDaily: number
  economyAtPct: number
  economy: boolean
  maskPatientData: boolean
  memory: boolean
  suggestions: boolean
  dictionary: boolean
  retentionMonths: number
  bdtPerUsd: number
  prices: { input: number; cacheHit: number; output: number }
  off: string[]
  actionCaps: Record<string, number>
  prompts: Record<string, string>
  style: 'professional' | 'warm' | 'concise' | 'detailed'
  length: 'short' | 'standard' | 'detailed'
  greeting: 'respected' | 'dear' | 'salam'
  signature: string
  houseRules: string
  patientLang: 'bn_en' | 'bn' | 'en'
  highQuality: boolean
}

/** a small segmented choice */
function Choice({ label, value, onChange, options, hint }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; hint?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="hc-label !mb-0">{label}</span>
      <div className="flex flex-wrap gap-1 rounded-[10px] bg-slate-100 p-1">
        {options.map(([k, l]) => (
          <button key={k} type="button" onClick={() => onChange(k)} className={cx('h-8 flex-1 whitespace-nowrap rounded-lg px-2.5 text-[12.5px] font-semibold', value === k ? 'bg-white text-[#6D28D9] shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
            {l}
          </button>
        ))}
      </div>
      {hint && <span className="text-[11px] leading-[15px] text-slate-500">{hint}</span>}
    </div>
  )
}

/** a switch with its text beside it (the Toggle's own label is for screen readers only) */
function Switch({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3">
      <Toggle on={on} onChange={onChange} label={label} />
      <button type="button" onClick={() => onChange(!on)} className="min-w-0 flex-1 pt-1 text-left">
        <span className="block text-[13px] font-semibold text-slate-800">{label}</span>
        {sub && <span className="block text-[11.5px] leading-[15px] text-slate-500">{sub}</span>}
      </button>
    </div>
  )
}

type KeyInfo = { source: 'env' | 'saved' | null; last4: string | null; savedAt: string | null; error?: string }

/** The DeepSeek API key: paste to save or replace — stored encrypted, never shown again (only its last 4 characters). */
export function AiKeyCard({ initial }: { initial: KeyInfo }) {
  const router = useRouter()
  const toast = useToast()
  const [info, setInfo] = useState<KeyInfo>(initial)
  const [key, setKey] = useState('')
  const [edit, setEdit] = useState(!initial.source)
  const [busy, setBusy] = useState(false)
  async function save(value: string | null) {
    setBusy(true)
    try {
      const r = await api<KeyInfo>('/ai/key', { method: 'PUT', body: { key: value } })
      setInfo(r)
      setKey('')
      setEdit(!r.source)
      toast(value ? 'Key saved — press Test to check it' : 'Key removed', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader title="DeepSeek API key" sub="Stored encrypted. Nobody can see or copy it back — you can only replace or remove it." right={<AiTestButton disabled={!info.source} />} />
      {info.error && <div className="mb-3 rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#B91C1C]">{info.error}</div>}
      <div className="mb-3 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[13px]">
        <span className={cx('size-2.5 flex-none rounded-full', info.source ? 'bg-[#16A34A]' : 'bg-[#DC2626]')} />
        {info.source === 'env' ? (
          <span>
            Set in Vercel (<code>DEEPSEEK_API_KEY</code>) · ends with <b>••••{info.last4}</b>
          </span>
        ) : info.source === 'saved' ? (
          <span>
            Saved here · ends with <b>••••{info.last4}</b>
            {info.savedAt && <span className="text-slate-500"> · {new Date(info.savedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' })}</span>}
          </span>
        ) : (
          <span className="text-[#B91C1C]">No key — AI buttons answer &ldquo;not set up&rdquo;</span>
        )}
      </div>
      {info.source === 'env' ? (
        <div className="text-[12px] text-slate-500">The Vercel variable is used. To change it, edit it in Vercel → Project → Settings → Environment Variables.</div>
      ) : edit ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (key.trim()) void save(key.trim())
          }}
        >
          <input type="password" autoComplete="off" spellCheck={false} className="hc-input" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…  (platform.deepseek.com → API keys)" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !key.trim()} className={btnClass('p')}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save key
            </button>
            {info.source && (
              <button type="button" onClick={() => { setEdit(false); setKey('') }} className={btnClass('o')}>
                Cancel
              </button>
            )}
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <button type="button" onClick={() => setEdit(true)} className={btnClass('o')}>
            Replace key
          </button>
          <button type="button" disabled={busy} onClick={() => confirm('Remove the DeepSeek key? AI stops working until a new key is saved.') && save(null)} className={btnClass('o')}>
            <Trash2 size={16} /> Remove
          </button>
        </div>
      )}
    </Card>
  )
}

/** Settings → AI: the Brave Search API key (web search for the address finder) — encrypted, last 4 only */
type WebUsage = { month: number; today: number; monthlyCap: number; dailyCap: number }
export function WebSearchKeyCard({ initial }: { initial: KeyInfo & WebUsage }) {
  const router = useRouter()
  const toast = useToast()
  const [info, setInfo] = useState(initial)
  const [key, setKey] = useState('')
  const [edit, setEdit] = useState(!initial.source)
  const [busy, setBusy] = useState(false)
  // the free-plan limits (Settings → AI): a month and a day
  const [caps, setCaps] = useState({ monthly: initial.monthlyCap, daily: initial.dailyCap })
  const capsChanged = caps.monthly !== info.monthlyCap || caps.daily !== info.dailyCap
  async function saveCaps() {
    setBusy(true)
    try {
      await api('/settings', { method: 'PATCH', body: { key: 'ai', value: { webSearchMonthly: caps.monthly, webSearchDaily: caps.daily } } })
      setInfo((x) => ({ ...x, monthlyCap: caps.monthly, dailyCap: caps.daily }))
      toast('Web search limits saved', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  async function save(value: string | null) {
    setBusy(true)
    try {
      const r = await api<KeyInfo & WebUsage>('/ai/websearch-key', { method: 'PUT', body: { key: value } })
      setInfo(r)
      setKey('')
      setEdit(!r.source)
      toast(value ? 'Web search key saved' : 'Web search key removed', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader title="Web search (Brave Search API)" sub="Lets the address finder search the web like DeepSeek's website. Brave's free plan: 2,000 searches a month — the app stops at your limits below." />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[13px]">
        <span className={cx('size-2.5 flex-none rounded-full', info.source ? 'bg-[#16A34A]' : 'bg-[#DC2626]')} />
        {info.source === 'env' ? (
          <span>
            Set in Vercel (<code>BRAVE_SEARCH_API_KEY</code>) · ends with <b>••••{info.last4}</b>
          </span>
        ) : info.source === 'saved' ? (
          <span>
            Saved here · ends with <b>••••{info.last4}</b>
          </span>
        ) : (
          <span className="text-[#B91C1C]">No key — the address finder uses the maps only</span>
        )}
      </div>
      {/* free-plan use: this month and today against the limits (the app refuses past them, never Brave's bill) */}
      <div className="mb-3 grid gap-2.5 sm:grid-cols-2">
        {(
          [
            ['This month', info.month, info.monthlyCap, 'monthly'],
            ['Today', info.today, info.dailyCap, 'daily'],
          ] as const
        ).map(([label, used, cap, k]) => {
          const pct = cap > 0 ? Math.min(100, (used / cap) * 100) : 0
          return (
            <div key={k} className="rounded-lg bg-slate-50 px-3 py-2">
              <div className="flex items-baseline justify-between text-[12.5px]">
                <span className="font-semibold text-slate-700">{label}</span>
                <span className="text-slate-500">
                  <b className="text-slate-800">{used}</b> / {cap > 0 ? cap.toLocaleString('en-IN') : 'no limit'}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                <div className={cx('h-full rounded-full', pct >= 100 ? 'bg-[#DC2626]' : pct >= 80 ? 'bg-[#F59E0B]' : 'bg-[#16A34A]')} style={{ width: `${Math.max(2, pct)}%` }} />
              </div>
              <label className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-slate-500">
                Limit
                <input type="number" min={0} className="hc-input h-7 w-24 py-0 text-[12.5px]" value={caps[k]} onChange={(e) => setCaps((c) => ({ ...c, [k]: Math.max(0, Number(e.target.value) || 0) }))} />
                {k === 'monthly' ? 'a month (free plan: 2,000)' : 'a day (0 = no daily limit)'}
              </label>
            </div>
          )
        })}
      </div>
      {capsChanged && (
        <div className="mb-3 flex items-center gap-2">
          <button type="button" disabled={busy} onClick={saveCaps} className={btnClass('p', 'sm')}>
            <Save size={14} /> Save limits
          </button>
          {caps.monthly > 2000 && <span className="text-[12px] font-semibold text-[#B45309]">Over Brave&rsquo;s free 2,000 — only if you are on a paid plan</span>}
        </div>
      )}
      {info.source === 'env' ? null : edit ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (key.trim()) void save(key.trim())
          }}
        >
          <input type="password" autoComplete="off" spellCheck={false} className="hc-input" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Brave Search API key (api-dashboard.search.brave.com → API keys)" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !key.trim()} className={btnClass('p')}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save key
            </button>
            {info.source && (
              <button type="button" onClick={() => (setEdit(false), setKey(''))} className={btnClass('o')}>
                Cancel
              </button>
            )}
          </div>
          <div className="text-[12px] text-slate-500">Get it free: api-dashboard.search.brave.com → sign up → choose the Free plan (“Data for AI” / “Search”) → API keys → copy.</div>
        </form>
      ) : (
        <div className="flex gap-2">
          <button type="button" onClick={() => setEdit(true)} className={btnClass('o')}>
            Replace key
          </button>
          <button type="button" disabled={busy} onClick={() => confirm('Remove the web search key?') && save(null)} className={btnClass('o')}>
            <Trash2 size={16} /> Remove
          </button>
        </div>
      )}
    </Card>
  )
}

function Num({ label, value, onChange, step = 1, suffix, hint }: { label: string; value: number; onChange: (n: number) => void; step?: number; suffix?: string; hint?: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="hc-label !mb-0">{label}</span>
      <span className="flex items-center gap-1.5">
        <input type="number" step={step} min={0} className="hc-input h-9" value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} />
        {suffix && <span className="flex-none text-[12px] text-slate-500">{suffix}</span>}
      </span>
      {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
    </label>
  )
}

export function AiSettingsForm({ initial, actions }: { initial: AiSettings; actions: { id: string; label: string; prompt: string }[] }) {
  const router = useRouter()
  const toast = useToast()
  const [v, setV] = useState<AiSettings>(initial)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [openPrompt, setOpenPrompt] = useState<string | null>(null)
  const set = (p: Partial<AiSettings>) => {
    setV((x) => ({ ...x, ...p }))
    setDirty(true)
  }
  async function save() {
    setBusy(true)
    try {
      await api('/settings', { method: 'PATCH', body: { key: 'ai', value: v } })
      toast('AI settings saved', 'ok')
      setDirty(false)
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader title="Limits & switches" sub="Applied at once to every AI press" />
      <div className="flex flex-col gap-3">
        <Switch on={v.enabled} onChange={(x) => set({ enabled: x })} label="AI writing help is on" sub="Off = no AI buttons anywhere" />
        <div className="grid grid-cols-2 gap-3">
          <Num label="Monthly budget" value={v.monthlyUsd} step={0.5} suffix="US$" onChange={(n) => set({ monthlyUsd: n })} hint={`= ৳${Math.round(v.monthlyUsd * v.bdtPerUsd)} a month`} />
          <Num label="Daily budget" value={v.dailyUsd} step={0.1} suffix="US$" onChange={(n) => set({ dailyUsd: n })} hint={v.dailyUsd > 0 ? undefined : `auto: $${(v.monthlyUsd / 15).toFixed(2)} (monthly ÷ 15)`} />
          <Num label="Presses per person per day" value={v.perUserDaily} onChange={(n) => set({ perUserDaily: Math.round(n) })} hint="0 = no cap" />
          <Num label="Economy mode from" value={v.economyAtPct} suffix="% of month" onChange={(n) => set({ economyAtPct: Math.round(n) })} hint="shorter answers; visit tools for admins only" />
        </div>
        <Switch on={v.economy} onChange={(x) => set({ economy: x })} label="Economy mode now" sub="Shorter answers; visit summary, handover, follow-up and reply suggestions for admins only" />
        <Switch on={v.maskPatientData} onChange={(x) => set({ maskPatientData: x })} label="Hide patient data from DeepSeek" sub="Names, phone numbers, UHID, request number and address are replaced before sending and put back after" />
        <div className="mt-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Writing style (every answer)</div>
        <Choice label="Style" value={v.style} onChange={(x) => set({ style: x as AiSettings['style'] })} options={[['professional', 'Professional'], ['warm', 'Warm'], ['concise', 'Concise'], ['detailed', 'Detailed']]} />
        <Choice label="Answer length" value={v.length} onChange={(x) => set({ length: x as AiSettings['length'] })} options={[['short', 'Short'], ['standard', 'Standard'], ['detailed', 'Detailed']]} />
        <Choice label="Messages to patients — language" value={v.patientLang} onChange={(x) => set({ patientLang: x as AiSettings['patientLang'] })} options={[['bn_en', 'বাংলা first + English'], ['bn', 'বাংলা only'], ['en', 'English only']]} hint="Follow-up, 'Write for the patient' and patient chats. Staff notes and team messages stay English." />
        <Choice label="Greeting for patients" value={v.greeting} onChange={(x) => set({ greeting: x as AiSettings['greeting'] })} options={[['respected', 'Respected Sir/Madam'], ['dear', 'Dear + name'], ['salam', 'Assalamu Alaikum']]} />
        <label className="flex flex-col gap-1">
          <span className="hc-label !mb-0">Signature on patient messages</span>
          <input className="hc-input h-9" value={v.signature} onChange={(e) => set({ signature: e.target.value })} placeholder="Unico Hospitals · Home Care, Family Medicine Department" />
          <span className="text-[11px] text-slate-500">The hotline number is added from Settings → General.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="hc-label !mb-0">House rules (the AI follows these in every answer)</span>
          <textarea className="hc-input min-h-[72px] text-[12.5px]" value={v.houseRules} onChange={(e) => set({ houseRules: e.target.value })} placeholder={'e.g. Never promise an exact time. Always mention the hotline. Call doctors "Dr." with their name.'} />
        </label>
        <Switch on={v.highQuality} onChange={(x) => set({ highQuality: x })} label="Higher quality for visit tools" sub="Summary, handover, follow-up and team message use DeepSeek's reasoning model — better answers, about 3–5× the cost (still a few paisa)" />

        <div className="mt-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Learning (makes it cheaper and better)</div>
        <Switch on={v.memory} onChange={(x) => set({ memory: x })} label="Remember accepted answers" sub="The same request next time is answered free" />
        <Switch on={v.dictionary} onChange={(x) => set({ dictionary: x })} label="Learn spelling and Banglish words" sub="'Fix spelling only' works without AI when it knows every word" />
        <Switch on={v.suggestions} onChange={(x) => set({ suggestions: x })} label="'Common here' suggestions" sub="The most accepted wordings for each box, one click, free" />
        <Num label="Keep learned data for" value={v.retentionMonths} suffix="months" onChange={(n) => set({ retentionMonths: Math.max(1, Math.round(n)) })} />
        <div className="mt-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Prices · US$ per 1M tokens</div>
        <div className="grid grid-cols-3 gap-2">
          <Num label="Input" value={v.prices.input} step={0.01} onChange={(n) => set({ prices: { ...v.prices, input: n } })} />
          <Num label="Cached input" value={v.prices.cacheHit} step={0.001} onChange={(n) => set({ prices: { ...v.prices, cacheHit: n } })} />
          <Num label="Output" value={v.prices.output} step={0.01} onChange={(n) => set({ prices: { ...v.prices, output: n } })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="hc-label !mb-0">Model</span>
            <input className="hc-input h-9" value={v.model} onChange={(e) => set({ model: e.target.value })} />
          </label>
          <Num label="৳ per US$" value={v.bdtPerUsd} step={0.5} onChange={(n) => set({ bdtPerUsd: n })} />
        </div>

        <div className="mt-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Actions</div>
        <div className="flex flex-col divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
          {actions.map((a) => {
            const on = !v.off.includes(a.id)
            return (
              <div key={a.id} className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-[#7C3AED]" checked={on} onChange={(e) => set({ off: e.target.checked ? v.off.filter((x) => x !== a.id) : [...v.off, a.id] })} />
                  <span className={cx('min-w-0 flex-1 text-[13px] font-semibold', !on && 'text-slate-400')}>{a.label}</span>
                  <input type="number" min={0} className="hc-input h-7 w-[70px] py-0 text-[12px]" title="Daily limit for this action (0 = none)" value={v.actionCaps?.[a.id] ?? 0} onChange={(e) => set({ actionCaps: { ...v.actionCaps, [a.id]: Math.max(0, Math.round(Number(e.target.value) || 0)) } })} />
                  <button type="button" onClick={() => setOpenPrompt(openPrompt === a.id ? null : a.id)} className="text-[12px] font-semibold text-[#6D28D9] hover:underline">
                    {v.prompts?.[a.id]?.trim() ? 'Own instruction' : 'Instruction'}
                  </button>
                </div>
                {openPrompt === a.id && (
                  <div className="mt-2 flex flex-col gap-1.5">
                    <textarea className="hc-input min-h-[80px] text-[12.5px]" value={v.prompts?.[a.id] ?? ''} placeholder={a.prompt} onChange={(e) => set({ prompts: { ...v.prompts, [a.id]: e.target.value } })} />
                    <div className="flex items-center justify-between text-[11.5px] text-slate-500">
                      <span>Blank = the built-in instruction (shown faded). The shared safety rules always apply.</span>
                      {v.prompts?.[a.id]?.trim() && (
                        <button type="button" onClick={() => set({ prompts: { ...v.prompts, [a.id]: '' } })} className="inline-flex items-center gap-1 font-semibold text-slate-600">
                          <RotateCcw size={12} /> Built-in
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="sticky bottom-0 -mx-5 mt-2 flex items-center justify-end gap-3 border-t border-slate-100 bg-white px-5 pt-3">
          {dirty && <span className="text-[12.5px] text-[#B45309]">Unsaved changes</span>}
          <button type="button" disabled={busy || !dirty} onClick={save} className={btnClass('p')}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save
          </button>
        </div>
      </div>
    </Card>
  )
}

export function AiTestButton({ disabled }: { disabled?: boolean }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function test() {
    setBusy(true)
    try {
      const r = await api<{ ok: boolean; answer?: string; ms?: number; error?: string }>('/ai/test', { body: {} })
      toast(r.ok ? `DeepSeek answered "${r.answer}" in ${((r.ms ?? 0) / 1000).toFixed(1)} s` : r.error ?? 'No answer', r.ok ? 'ok' : 'err')
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" disabled={disabled || busy} onClick={test} className={btnClass('o', 'sm')} title="One tiny AI call to check the key">
      {busy ? <Loader2 size={14} className="animate-spin" /> : <PlugZap size={14} />} Test
    </button>
  )
}

type Learned = { words: { id: string; wrong: string; right: string; n: number }[]; memory: { id: string; context: string; action: string; inMasked: string; outMasked: string; accepted: number; rejected: number; uses: number }[]; memoryCount: number }

export function AiLearned() {
  const toast = useToast()
  const [d, setD] = useState<Learned | null>(null)
  const [edit, setEdit] = useState<Record<string, string>>({})
  const load = () => api<Learned>('/ai/learned').then(setD).catch(() => setD({ words: [], memory: [], memoryCount: 0 }))
  useEffect(() => {
    void load()
  }, [])
  async function op(body: Record<string, unknown>, ok: string) {
    try {
      await api('/ai/learned', { body })
      toast(ok, 'ok')
      void load()
    } catch (e: any) {
      toast(e.message, 'err')
    }
  }
  if (!d) return null
  return (
    <Card>
      <CardHeader
        title="What the AI has learned"
        sub={`${d.words.length} words · ${d.memoryCount} remembered answers (patient data masked). Answers from here are free.`}
        right={
          (d.words.length > 0 || d.memoryCount > 0) && (
            <button type="button" onClick={() => confirm('Clear everything the AI has learned? Answers will cost again until it learns anew.') && op({ op: 'clearAll' }, 'Learned data cleared')} className={btnClass('o', 'sm')}>
              <Trash2 size={14} /> Clear all
            </button>
          )
        }
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[12px] font-bold uppercase text-slate-500">Learned words</div>
          <div className="flex max-h-[320px] flex-col divide-y divide-slate-100 overflow-y-auto text-[12.5px]">
            {d.words.map((w) => (
              <div key={w.id} className="flex items-center gap-2 py-1">
                <span className="w-[110px] truncate text-slate-500 line-through">{w.wrong}</span>→
                <input className="hc-input h-7 flex-1 py-0 text-[12.5px]" value={edit[w.id] ?? w.right} onChange={(e) => setEdit({ ...edit, [w.id]: e.target.value })} />
                {edit[w.id] != null && edit[w.id] !== w.right && (
                  <button type="button" title="Save" onClick={() => op({ op: 'word', id: w.id, right: edit[w.id] }, 'Word corrected')} className="flex size-7 items-center justify-center rounded text-[#15803D] hover:bg-slate-100">
                    <Check size={14} />
                  </button>
                )}
                <span className="text-[11px] text-slate-400">×{w.n}</span>
                <button type="button" title="Delete" onClick={() => op({ op: 'deleteWord', id: w.id }, 'Word removed')} className="flex size-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {!d.words.length && <div className="py-2 text-slate-500">Nothing yet — words are learned when staff accept a spelling or Banglish fix.</div>}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-bold uppercase text-slate-500">Most used remembered answers</div>
          <div className="flex max-h-[320px] flex-col divide-y divide-slate-100 overflow-y-auto text-[12px]">
            {d.memory.map((m) => (
              <div key={m.id} className="flex gap-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-slate-500">{m.inMasked}</div>
                  <div className="truncate font-medium">→ {m.outMasked}</div>
                  <div className="text-[10.5px] text-slate-400">
                    {m.action} · {m.context} · used {m.uses}× · accepted {m.accepted}
                    {m.rejected ? ` · rejected ${m.rejected}` : ''}
                  </div>
                </div>
                <button type="button" title="Forget this answer" onClick={() => op({ op: 'deleteMemory', id: m.id }, 'Answer forgotten')} className="flex size-7 flex-none items-center justify-center rounded text-slate-400 hover:bg-slate-100">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {!d.memory.length && <div className="py-2 text-slate-500">Nothing yet — answers are remembered when staff press Replace.</div>}
          </div>
        </div>
      </div>
    </Card>
  )
}
