'use client'
// Settings → Report templates: the visit report's layout per service — which blocks, in which order, with which
// headings. A new report for a visit of that service starts from it (it can still be changed in the report editor).
import { useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import { BLOCK_DEFS, blockDef, DEFAULT_LAYOUT, newBlockId, type BlockType, type ReportTemplate } from '@/lib/report-blocks'

type Service = { code: string; name: string }

export function TemplatesEditor({ initial, services }: { initial: ReportTemplate[]; services: Service[] }) {
  const toast = useToast()
  const [items, setItems] = useState<ReportTemplate[]>(initial)
  const [sel, setSel] = useState<string | null>(initial[0]?.id ?? null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const cur = items.find((t) => t.id === sel) ?? null
  const upd = (p: Partial<ReportTemplate>) => {
    setItems((xs) => xs.map((t) => (t.id === sel ? { ...t, ...p } : t)))
    setDirty(true)
  }
  const addTemplate = (from?: ReportTemplate) => {
    const t: ReportTemplate = from
      ? { ...from, id: newBlockId(), name: `${from.name} (copy)`, services: [] }
      : { id: newBlockId(), name: 'New template', services: [], blocks: [...DEFAULT_LAYOUT.slice(0, 3), 'findings', 'assessment', 'plan', ...DEFAULT_LAYOUT.slice(3)].filter((x, i, a) => a.indexOf(x) === i).map((type) => ({ type: type as BlockType })) }
    setItems((xs) => [...xs, t])
    setSel(t.id)
    setDirty(true)
  }
  async function save() {
    for (const t of items) if (t.name.trim().length < 2) return toast('Give every template a name', 'err')
    setBusy(true)
    try {
      await api('/settings/report-templates', { method: 'PUT', body: { items } })
      setDirty(false)
      toast('Report templates saved', 'ok')
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }
  const usedBy = (code: string) => items.find((t) => t.id !== sel && t.services.includes(code))

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-2 rounded-2xl bg-white p-3 shadow-card ring-1 ring-slate-200/60">
        <div className="px-1 text-[11px] font-bold uppercase tracking-[.08em] text-slate-500">Templates</div>
        {items.map((t) => (
          <button key={t.id} type="button" onClick={() => setSel(t.id)} className={cx('rounded-lg px-3 py-2 text-left', t.id === sel ? 'bg-primary-50 ring-1 ring-primary/30' : 'hover:bg-slate-50')}>
            <div className="text-[14px] font-semibold">{t.name}</div>
            <div className="text-[12px] text-slate-500">{t.services.length ? t.services.map((c) => services.find((s) => s.code === c)?.name ?? c).join(', ') : 'No service yet'}</div>
          </button>
        ))}
        {!items.length && <div className="px-1 py-2 text-[13px] text-slate-500">No templates yet — every report uses the classic layout.</div>}
        <button type="button" onClick={() => addTemplate()} className={btnClass('o', 'sm', 'mt-1')}>
          <Plus size={14} /> New template
        </button>
        <button type="button" disabled={busy || !dirty} onClick={save} className={btnClass('p', 'md')}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save templates
        </button>
      </aside>

      {cur ? (
        <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-card ring-1 ring-slate-200/60">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[240px] flex-1">
              <span className="hc-label">Template name</span>
              <input className="hc-input" value={cur.name} onChange={(e) => upd({ name: e.target.value })} placeholder="e.g. Physiotherapy session report" />
            </label>
            <button type="button" className={btnClass('o', 'sm')} onClick={() => addTemplate(cur)}>
              <Copy size={14} /> Duplicate
            </button>
            <button
              type="button"
              className={btnClass('r', 'sm')}
              onClick={() => {
                setItems((xs) => xs.filter((t) => t.id !== cur.id))
                setSel(items.find((t) => t.id !== cur.id)?.id ?? null)
                setDirty(true)
              }}
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
          <div>
            <span className="hc-label">Used for these services</span>
            <div className="flex flex-wrap gap-1.5">
              {services.map((s) => {
                const on = cur.services.includes(s.code)
                const other = usedBy(s.code)
                return (
                  <button
                    key={s.code}
                    type="button"
                    title={other ? `Now uses “${other.name}” — picking it here moves it` : undefined}
                    onClick={() => {
                      setItems((xs) => xs.map((t) => (t.id === cur.id ? { ...t, services: on ? t.services.filter((c) => c !== s.code) : [...t.services, s.code] } : { ...t, services: t.services.filter((c) => c !== s.code || on) })))
                      setDirty(true)
                    }}
                    className={cx('h-8 rounded-full px-3 text-[13px] font-semibold ring-1', on ? 'bg-primary text-white ring-primary' : other ? 'bg-slate-50 text-slate-400 ring-slate-200' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50')}
                  >
                    {s.name}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
            <div>
              <span className="hc-label">Blocks, top to bottom</span>
              <ol className="flex flex-col gap-1.5">
                {cur.blocks.map((b, i) => (
                  <li key={`${b.type}-${i}`} className={cx('flex items-center gap-2 rounded-lg px-3 py-2 ring-1', b.hidden ? 'bg-slate-50 ring-slate-200' : 'bg-white ring-slate-200')}>
                    <span className="w-5 text-[12px] font-bold text-slate-400">{i + 1}</span>
                    <input className="min-w-0 flex-1 bg-transparent text-[13.5px] font-semibold outline-none" value={b.title ?? ''} placeholder={blockDef(b.type).label} onChange={(e) => upd({ blocks: cur.blocks.map((x, k) => (k === i ? { ...x, title: e.target.value || undefined } : x)) })} />
                    <span className="hidden text-[11px] text-slate-400 sm:inline">{blockDef(b.type).kind === 'rich' ? 'written' : blockDef(b.type).kind === 'table' ? 'table' : 'from the visit'}</span>
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => { const n = [...cur.blocks]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; upd({ blocks: n }) }} className="text-slate-500 disabled:opacity-30">
                      <ArrowUp size={15} />
                    </button>
                    <button type="button" aria-label="Move down" disabled={i === cur.blocks.length - 1} onClick={() => { const n = [...cur.blocks]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; upd({ blocks: n }) }} className="text-slate-500 disabled:opacity-30">
                      <ArrowDown size={15} />
                    </button>
                    <button type="button" aria-label="Remove" onClick={() => upd({ blocks: cur.blocks.filter((_, k) => k !== i) })} className="text-slate-400 hover:text-[#B91C1C]">
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <span className="hc-label">Add a block</span>
              <div className="flex flex-col gap-1">
                {BLOCK_DEFS.map((d) => (
                  <button key={d.type} type="button" disabled={!d.many && cur.blocks.some((b) => b.type === d.type)} onClick={() => upd({ blocks: [...cur.blocks, { type: d.type }] })} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-primary-50 disabled:opacity-35 disabled:hover:bg-transparent" title={d.hint}>
                    <Plus size={13} className="text-primary-700" /> {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-white p-8 text-center text-[14px] text-slate-500 shadow-card">Make a template for a service — e.g. physiotherapy, wound care, sample collection.</section>
      )}
    </div>
  )
}
