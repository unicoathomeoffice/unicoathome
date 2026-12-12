'use client'
// Settings → Visit checklists: the printable checklist for each service (sections; items: tick · Yes/No/N.A. · answer
// line · choice · table · note box), the shared sections printed with every form, a live preview and "Print blank".
import { AiTextarea } from '@/components/client/AiAssist'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Copy, Download, Eye, Loader2, Plus, Printer, RotateCcw, Save, Star, Trash2, Upload } from 'lucide-react'
import { api, Toggle, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import { BUILTIN_FORMS, CK_CATEGORIES, COMMON_ID, type CkForm, type CkItem, type CkKind, type CkSection } from '@/lib/checklist-forms'
import { ChecklistSheet, RxSheet } from '@/components/checklist/ChecklistSheet'

const newId = () => Math.random().toString(36).slice(2, 10)
const KINDS: { k: CkKind; label: string }[] = [
  { k: 'tick', label: 'Tick' },
  { k: 'yesno', label: 'Yes / No / N.A.' },
  { k: 'text', label: 'Answer line' },
  { k: 'choice', label: 'Choice ☐a ☐b ☐c' },
  { k: 'table', label: 'Table to fill' },
  { k: 'info', label: 'Note / warning box' },
]
/** "a, b, c" ↔ ['a','b','c'] for the choice options and table columns */
const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10)
/** only the fields of the item's kind, trimmed — the shape the API checks */
function cleanItem(i: CkItem): CkItem {
  const base: CkItem = {
    id: i.id,
    label: i.label.trim(),
    kind: i.kind,
    ...(i.critical ? { critical: true } : {}),
    ...(i.required && i.kind !== 'info' ? { required: true } : {}),
    ...(i.showWhen?.item ? { showWhen: i.showWhen } : {}),
    ...(i.default?.trim() && ['text', 'choice', 'yesno'].includes(i.kind) ? { default: i.default.trim() } : {}),
  }
  if (i.kind === 'text') return { ...base, ...(i.unit?.trim() ? { unit: i.unit.trim() } : {}), ...(i.hint?.trim() ? { hint: i.hint.trim() } : {}) }
  if (i.kind === 'choice') return { ...base, options: (i.options ?? []).map((o) => o.trim()).filter(Boolean) }
  if (i.kind === 'table') return { ...base, cols: (i.cols ?? []).map((o) => o.trim()).filter(Boolean), rows: Math.min(12, Math.max(1, i.rows ?? 3)) }
  return { ...base, ...(i.hint?.trim() && i.kind !== 'info' ? { hint: i.hint.trim() } : {}) }
}
const move = <T,>(a: T[], i: number, d: -1 | 1) => {
  const j = i + d
  if (j < 0 || j >= a.length) return a
  const c = [...a]
  ;[c[i], c[j]] = [c[j], c[i]]
  return c
}

function Chip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={cx('h-8 rounded-full px-3 text-[12.5px] font-semibold ring-1', on ? 'bg-primary-50 text-primary-700 ring-primary/50' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50')}>
      {label}
    </button>
  )
}

export function ChecklistForms({ initial, services, org }: { initial: CkForm[]; services: { code: string; name: string; category: string }[]; org: string }) {
  const router = useRouter()
  const toast = useToast()
  const [list, setList] = useState<CkForm[]>(initial)
  const [sel, setSel] = useState<string>(initial.find((f) => f.id !== COMMON_ID)?.id ?? COMMON_ID)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const f = list.find((x) => x.id === sel) ?? list[0]
  const builtin = BUILTIN_FORMS.some((b) => b.id === f?.id)
  const common = list.find((x) => x.id === COMMON_ID) ?? null

  const set = (patch: Partial<CkForm>) => {
    setList((l) => l.map((x) => (x.id === f.id ? { ...x, ...patch } : x)))
    setDirty(true)
  }
  const setSec = (i: number, patch: Partial<CkSection>) => set({ sections: f.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) })
  const setItem = (si: number, ii: number, patch: Partial<CkItem>) => setSec(si, { items: f.sections[si].items.map((it, k) => (k === ii ? { ...it, ...patch } : it)) })

  // which service each code is covered by (to show services with no form of their own)
  const covered = useMemo(() => {
    const m = new Map<string, string>()
    for (const x of list) if (x.active && x.id !== COMMON_ID) for (const c of x.services) if (!m.has(c)) m.set(c, x.name)
    return m
  }, [list])

  async function save() {
    for (const x of list) {
      if (x.name.trim().length < 2) return toast(`Name every checklist`, 'err')
      for (const s of x.sections) {
        if (!s.title.trim()) return toast(`${x.name}: name every section`, 'err')
        if (s.items.some((i) => !i.label.trim())) return toast(`${x.name} · ${s.title}: an item has no text`, 'err')
      }
    }
    setBusy(true)
    try {
      const items = list.map((x) => ({
        ...x,
        name: x.name.trim(),
        sections: x.sections.map((s) => ({ ...s, title: s.title.trim(), items: s.items.map((i) => cleanItem(i)) })),
      }))
      const res = await api<{ items: CkForm[] }>('/settings/checklists', { method: 'PUT', body: { items } })
      setList(res.items)
      setDirty(false)
      toast('Visit checklists saved', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }

  function duplicateForm() {
    const id = `own_${newId()}`
    const copy: CkForm = { ...structuredClone(f), id, name: `${f.name} (copy)`, services: [] }
    setList((l) => [...l, copy])
    setSel(id)
    setDirty(true)
    toast('Copy made — pick its services and save', 'ok')
  }
  function exportForm() {
    const blob = new Blob([JSON.stringify({ kind: 'unico-visit-checklist', version: 1, form: f }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `checklist-${f.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  async function importForm(file?: File | null) {
    if (!file) return
    try {
      const j = JSON.parse(await file.text())
      const src = (j?.form ?? j) as CkForm
      if (!src?.name || !Array.isArray(src.sections)) throw new Error('Not a checklist file')
      const id = `own_${newId()}`
      setList((l) => [...l, { ...src, id, name: `${src.name} (imported)`, active: true, services: src.services ?? [], categories: src.categories ?? [], common: src.common !== false }])
      setSel(id)
      setDirty(true)
      toast('Checklist imported — check it and save', 'ok')
    } catch (e: any) {
      toast(e.message || 'Could not read the file', 'err')
    }
  }

  function addForm() {
    const id = `own_${newId()}`
    setList((l) => [...l, { id, name: 'New checklist', services: [], categories: [], common: true, active: true, sections: [{ id: newId(), title: 'Steps', items: [{ id: newId(), label: '', kind: 'tick' }] }] }])
    setSel(id)
    setDirty(true)
  }

  if (!f) return null
  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      {/* forms */}
      <aside className="flex flex-col gap-3">
        <section className="rounded-card bg-white p-3 shadow-card">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[12px] font-bold uppercase tracking-wide text-slate-500">Checklists</span>
            <button type="button" onClick={addForm} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary-700 hover:underline">
              <Plus size={14} /> New
            </button>
          </div>
          <div className="flex flex-col gap-0.5">
            {list.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setSel(x.id)}
                className={cx('flex flex-col rounded-lg px-2.5 py-2 text-left', x.id === f.id ? 'bg-primary-50 ring-1 ring-primary/40' : 'hover:bg-slate-50', !x.active && 'opacity-50')}
              >
                <span className="text-[13.5px] font-semibold">{x.name}</span>
                <span className="truncate text-[11.5px] text-slate-500">
                  {x.id === COMMON_ID
                    ? 'Printed with every checklist'
                    : [x.services.map((c) => services.find((s) => s.code === c)?.name ?? c).join(', '), x.categories.length ? `any ${x.categories.join(' / ')}` : ''].filter(Boolean).join(' · ') || 'No service picked'}
                  {' · '}
                  {x.sections.reduce((n, s) => n + s.items.length, 0)} items
                </span>
              </button>
            ))}
          </div>
        </section>
        <a href="/print/checklist/blank?form=all" target="_blank" rel="noreferrer" className={cx(btnClass('o'), 'justify-center')}>
          <Printer size={16} /> Print all blank (booklet)
        </a>
        {services.some((s) => !covered.has(s.code)) && (
          <div className="rounded-lg bg-[#FEF3C7] px-3 py-2 text-[12px] text-[#92400E] ring-1 ring-[#FCD34D]">
            No own checklist (uses its category or the general form): {services.filter((s) => !covered.has(s.code)).map((s) => s.name).join(', ')}
          </div>
        )}
      </aside>

      {/* editor */}
      <section className="min-w-0 rounded-card bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <input className="hc-input min-w-[220px] flex-1 font-semibold" value={f.name} onChange={(e) => set({ name: e.target.value })} aria-label="Checklist name" />
          <Toggle on={f.active} onChange={(v) => set({ active: v })} label="In use" />
          <button type="button" onClick={() => setPreview((p) => !p)} className={btnClass('o')}>
            <Eye size={16} /> {preview ? 'Edit' : 'Preview'}
          </button>
          {f.id !== COMMON_ID && (
            <a href={`/print/checklist/blank?form=${f.id}`} target="_blank" rel="noreferrer" className={btnClass('o')} title={dirty ? 'Prints the saved version — save first' : undefined}>
              <Printer size={16} /> Print blank
            </a>
          )}
          {f.id !== COMMON_ID && (
            <button type="button" className={btnClass('o')} title="A copy of this checklist to change for another service" onClick={() => duplicateForm()}>
              <Copy size={16} /> Duplicate
            </button>
          )}
          <button type="button" className={btnClass('o')} title="Download this checklist as a file (to keep or share)" onClick={() => exportForm()}>
            <Download size={16} /> Export
          </button>
          <label className={cx(btnClass('o'), 'cursor-pointer')} title="Add a checklist from an exported file">
            <Upload size={16} /> Import
            <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => importForm(e.target.files?.[0])} />
          </label>
          {builtin ? (
            <button
              type="button"
              className={btnClass('o')}
              onClick={() => {
                if (!confirm(`Put "${f.name}" back to the ready-made list? Your changes to it are lost when you save.`)) return
                const b = BUILTIN_FORMS.find((x) => x.id === f.id)!
                setList((l) => l.map((x) => (x.id === f.id ? structuredClone(b) : x)))
                setDirty(true)
              }}
            >
              <RotateCcw size={16} /> Reset
            </button>
          ) : (
            <button
              type="button"
              className={btnClass('o')}
              onClick={() => {
                if (!confirm(`Delete "${f.name}"? (Takes effect when you save.)`)) return
                setList((l) => l.filter((x) => x.id !== f.id))
                setSel(list.find((x) => x.id !== f.id)?.id ?? COMMON_ID)
                setDirty(true)
              }}
            >
              <Trash2 size={16} /> Delete
            </button>
          )}
        </div>

        {preview ? (
          <div className="mt-4 overflow-x-auto rounded-lg bg-slate-100 p-4">
            {f.id === COMMON_ID ? (
              <ChecklistSheet forms={[{ ...f, id: 'preview', name: 'Service steps go here', sections: [], common: true }]} common={f} org={org} />
            ) : (
              <div className="flex flex-col gap-4">
                <ChecklistSheet forms={[f]} common={common} org={org} />
                {f.rx && <RxSheet org={org} />}
              </div>
            )}
          </div>
        ) : (
          <>
            {f.id === COMMON_ID ? (
              <p className="mt-3 text-[13px] text-slate-500">These sections print with every checklist that has “Include shared sections” on. “Before leaving the home” and “Handover at the hospital” print after the service steps; the rest before them. The visit’s bag list prints under “Before leaving the hospital”.</p>
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <div className="hc-label">For these services</div>
                  <div className="flex flex-wrap gap-2">
                    {services.map((s) => (
                      <Chip key={s.code} on={f.services.includes(s.code)} label={s.name} onClick={() => set({ services: f.services.includes(s.code) ? f.services.filter((c) => c !== s.code) : [...f.services, s.code] })} />
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-3">
                  <div>
                    <div className="hc-label">Also for any other service in</div>
                    <div className="flex flex-wrap gap-2">
                      {CK_CATEGORIES.map((c) => (
                        <Chip key={c} on={f.categories.includes(c)} label={c} onClick={() => set({ categories: f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c] })} />
                      ))}
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-3 text-[13px]">
                    <Toggle on={f.common} onChange={(v) => set({ common: v })} label="Include shared sections" />
                    <span>Include shared sections (before leaving, arrival &amp; safety, vitals &amp; red flags, infection control, handover)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-3 text-[13px]">
                    <Toggle on={!!f.rx} onChange={(v) => set({ rx: v })} label="Blank prescription page" />
                    <span>Add a blank prescription (Rx) page after the checklist</span>
                  </label>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-4">
              {f.sections.map((s, si) => (
                <div key={s.id} className="rounded-lg ring-1 ring-slate-200">
                  <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                    <input className="hc-input h-9 flex-1 font-semibold" value={s.title} onChange={(e) => setSec(si, { title: e.target.value })} aria-label="Section title" />
                    <select className="hc-input h-9 w-[150px] text-[12.5px]" value={s.who ?? 'both'} onChange={(e) => setSec(si, { who: e.target.value === 'both' ? undefined : (e.target.value as 'staff' | 'admin') })} title="Who fills this section on screen">
                      <option value="both">Filled by anyone</option>
                      <option value="staff">Care team only</option>
                      <option value="admin">Admin only</option>
                    </select>
                    <IconBtn label="Duplicate section" onClick={() => set({ sections: [...f.sections.slice(0, si + 1), { ...structuredClone(s), id: newId(), title: `${s.title} (copy)`, items: s.items.map((it) => ({ ...structuredClone(it), id: newId() })) }, ...f.sections.slice(si + 1)] })} icon={Copy} />
                    <IconBtn label="Move up" onClick={() => set({ sections: move(f.sections, si, -1) })} icon={ArrowUp} />
                    <IconBtn label="Move down" onClick={() => set({ sections: move(f.sections, si, 1) })} icon={ArrowDown} />
                    <IconBtn label="Delete section" onClick={() => confirm(`Delete the section "${s.title}"?`) && set({ sections: f.sections.filter((_, k) => k !== si) })} icon={Trash2} />
                  </div>
                  <div className="flex flex-col divide-y divide-slate-100">
                    {s.items.map((it, ii) => (
                      <div key={it.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                        <button type="button" title="Must be done (★)" onClick={() => setItem(si, ii, { critical: !it.critical })} className={cx('flex size-8 flex-none items-center justify-center rounded-lg', it.critical ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'text-slate-300 hover:bg-slate-50')}>
                          <Star size={15} fill={it.critical ? 'currentColor' : 'none'} />
                        </button>
                        {it.kind === 'info' ? (
                          <AiTextarea aiContext="general" className="hc-input min-h-[64px] min-w-[200px] flex-1 py-1.5 text-[13px]" value={it.label} placeholder="Text printed in a box (★ = red warning box)" onChange={(e) => setItem(si, ii, { label: e.target.value })} />
                        ) : (
                          <input className="hc-input h-9 min-w-[200px] flex-1" value={it.label} placeholder={it.kind === 'table' ? 'Table name' : 'What to check or do'} onChange={(e) => setItem(si, ii, { label: e.target.value })} />
                        )}
                        <select className="hc-input h-9 w-[150px]" value={it.kind} onChange={(e) => setItem(si, ii, { kind: e.target.value as CkKind })}>
                          {KINDS.map((k) => (
                            <option key={k.k} value={k.k}>
                              {k.label}
                            </option>
                          ))}
                        </select>
                        {it.kind === 'text' && <input className="hc-input h-9 w-[90px]" value={it.unit ?? ''} placeholder="unit" onChange={(e) => setItem(si, ii, { unit: e.target.value })} />}
                        {it.kind === 'choice' && (
                          <ListInput className="w-full" value={it.options ?? []} placeholder="Options, comma between: None, Low, Moderate, High" onChange={(v) => setItem(si, ii, { options: v })} />
                        )}
                        {it.kind === 'table' && (
                          <>
                            <ListInput className="min-w-[240px] flex-1" value={it.cols ?? []} placeholder="Columns, comma between: Medicine, Dose, Time" onChange={(v) => setItem(si, ii, { cols: v })} />
                            <label className="flex items-center gap-1.5 text-[12.5px] text-slate-500">
                              Rows
                              <input type="number" min={1} max={12} className="hc-input h-9 w-[64px]" value={it.rows ?? 3} onChange={(e) => setItem(si, ii, { rows: Number(e.target.value) || 1 })} />
                            </label>
                          </>
                        )}
                        <IconBtn label="Move up" onClick={() => setSec(si, { items: move(s.items, ii, -1) })} icon={ArrowUp} />
                        <IconBtn label="Move down" onClick={() => setSec(si, { items: move(s.items, ii, 1) })} icon={ArrowDown} />
                        <IconBtn label="Delete item" onClick={() => setSec(si, { items: s.items.filter((_, k) => k !== ii) })} icon={Trash2} />
                        {it.kind !== 'info' && (
                          <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 pl-10 text-[12px] text-slate-500">
                            <label className="inline-flex items-center gap-1.5" title="On screen: must be answered before check-out">
                              <input type="checkbox" className="size-3.5 accent-[#0090CA]" checked={!!it.required} onChange={(e) => setItem(si, ii, { required: e.target.checked || undefined })} /> Required
                            </label>
                            <label className="inline-flex items-center gap-1.5">
                              Show only when
                              <select className="hc-input h-7 w-[180px] py-0 text-[12px]" value={it.showWhen?.item ?? ''} onChange={(e) => setItem(si, ii, { showWhen: e.target.value ? { item: e.target.value, is: it.showWhen?.is ?? 'yes' } : undefined })}>
                                <option value="">always</option>
                                {f.sections.flatMap((x) => x.items).filter((x) => x.kind === 'yesno' && x.id !== it.id).map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {x.label.slice(0, 40)}
                                  </option>
                                ))}
                              </select>
                              {it.showWhen?.item && (
                                <select className="hc-input h-7 w-[80px] py-0 text-[12px]" value={it.showWhen.is} onChange={(e) => setItem(si, ii, { showWhen: { item: it.showWhen!.item, is: e.target.value as 'yes' | 'no' | 'na' } })}>
                                  <option value="yes">= Yes</option>
                                  <option value="no">= No</option>
                                  <option value="na">= N.A.</option>
                                </select>
                              )}
                            </label>
                            {['text', 'choice', 'yesno'].includes(it.kind) && (
                              <label className="inline-flex items-center gap-1.5">
                                Default
                                {it.kind === 'text' ? (
                                  <input className="hc-input h-7 w-[140px] py-0 text-[12px]" value={it.default ?? ''} onChange={(e) => setItem(si, ii, { default: e.target.value })} />
                                ) : (
                                  <select className="hc-input h-7 w-[140px] py-0 text-[12px]" value={it.default ?? ''} onChange={(e) => setItem(si, ii, { default: e.target.value || undefined })}>
                                    <option value="">none</option>
                                    {(it.kind === 'yesno' ? [['yes', 'Yes'], ['no', 'No'], ['na', 'N.A.']] : (it.options ?? []).map((o) => [o, o])).map(([v, l]) => (
                                      <option key={v} value={v}>
                                        {l}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </label>
                            )}
                            {f.sections.length > 1 && (
                              <label className="inline-flex items-center gap-1.5">
                                Move to
                                <select
                                  className="hc-input h-7 w-[170px] py-0 text-[12px]"
                                  value=""
                                  onChange={(e) => {
                                    const to = Number(e.target.value)
                                    if (Number.isNaN(to)) return
                                    set({ sections: f.sections.map((x, k) => (k === si ? { ...x, items: x.items.filter((_, j) => j !== ii) } : k === to ? { ...x, items: [...x.items, it] } : x)) })
                                  }}
                                >
                                  <option value="">another section…</option>
                                  {f.sections.map((x, k) =>
                                    k === si ? null : (
                                      <option key={x.id} value={k}>
                                        {x.title}
                                      </option>
                                    ),
                                  )}
                                </select>
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <button type="button" onClick={() => setSec(si, { items: [...s.items, { id: newId(), label: '', kind: 'tick' }] })} className="m-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-primary-700 hover:bg-primary-50">
                    <Plus size={15} /> Add item
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => set({ sections: [...f.sections, { id: newId(), title: 'New section', items: [{ id: newId(), label: '', kind: 'tick' }] }] })} className={cx(btnClass('o'), 'self-start')}>
                <Plus size={16} /> Add section
              </button>
            </div>
          </>
        )}

        <div className="sticky bottom-0 -mx-5 mt-5 flex items-center justify-end gap-3 border-t border-slate-100 bg-white px-5 pt-4">
          {dirty && <span className="text-[12.5px] text-[#B45309]">Unsaved changes</span>}
          <button type="button" onClick={save} disabled={busy || !dirty} className={btnClass('p')}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save checklists
          </button>
        </div>
      </section>
    </div>
  )
}

function IconBtn({ label, onClick, icon: I }: { label: string; onClick: () => void; icon: any }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="flex size-8 flex-none items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
      <I size={15} />
    </button>
  )
}

/** Comma-separated list (choice options, table columns): keeps what is typed, hands back the parts. */
function ListInput({ value, onChange, placeholder, className }: { value: string[]; onChange: (v: string[]) => void; placeholder: string; className?: string }) {
  const [raw, setRaw] = useState(value.join(', '))
  return (
    <input
      className={cx('hc-input h-9', className)}
      value={raw}
      placeholder={placeholder}
      onChange={(e) => {
        setRaw(e.target.value)
        onChange(splitList(e.target.value))
      }}
      onBlur={() => setRaw(value.join(', '))}
    />
  )
}
