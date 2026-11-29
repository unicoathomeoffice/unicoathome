'use client'
// Visit report editor: build the report from medical blocks (add · move · hide · remove), write the clinical text in
// a small rich-text editor, edit the vitals / medication tables, then save the draft, finalise, print / PDF or save
// as an image. The sheet is the same one the print page shows (components/report/ReportSheet.tsx).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowLeft, ArrowUp, Bold, CheckCircle2, Eye, EyeOff, Heading3, Italic, LayoutTemplate, List, ListOrdered, Loader2, Lock, Plus, RefreshCw, Save, Trash2, Underline, Unlock } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import { BLOCK_DEFS, blockDef, blocksFromLayout, newBlockId, sanitizeHtml, type BlockType, type ReportBlock, type ReportTemplate } from '@/lib/report-blocks'
import { autoRows, ReportSheet, type ReportData } from './ReportSheet'
import { ExportImageButton } from './ReportActions'

export function ReportEditor({ requestId, requestNo, data, initial, saved, status, templates, canReopen }: { requestId: string; requestNo: string; data: ReportData; initial: ReportBlock[]; saved: boolean; status: 'DRAFT' | 'FINAL' | null; templates: ReportTemplate[]; canReopen: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [blocks, setBlocks] = useState<ReportBlock[]>(initial)
  const [dirty, setDirty] = useState(!saved)
  const [busy, setBusy] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const final = status === 'FINAL'
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks

  const change = (next: ReportBlock[]) => {
    setBlocks(next)
    setDirty(true)
  }
  const patch = (id: string, p: Partial<ReportBlock>) => change(blocksRef.current.map((b) => (b.id === id ? { ...b, ...p, data: p.data ? { ...b.data, ...p.data } : b.data } : b)))
  const move = (id: string, dir: -1 | 1) => {
    const i = blocks.findIndex((b) => b.id === id)
    const j = i + dir
    if (j < 0 || j >= blocks.length) return
    const next = [...blocks]
    ;[next[i], next[j]] = [next[j], next[i]]
    change(next)
  }
  const add = (type: BlockType) => {
    const b: ReportBlock = { id: newBlockId(), type }
    // a new block goes before the signatures, if there are any
    const sig = blocks.findIndex((x) => x.type === 'signature')
    change(sig >= 0 ? [...blocks.slice(0, sig), b, ...blocks.slice(sig)] : [...blocks, b])
    setTimeout(() => document.getElementById(`blk-${b.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  const save = useCallback(
    async (quiet = false) => {
      setBusy('save')
      try {
        await api(`/requests/${requestId}/report`, { method: 'PUT', body: { blocks: blocksRef.current } })
        setDirty(false)
        setSavedAt(new Date())
        if (!quiet) toast('Report saved', 'ok')
        return true
      } catch (e: any) {
        if (!quiet) toast(e.message, 'err')
        return false
      } finally {
        setBusy(null)
      }
    },
    [requestId, toast],
  )
  // autosave the draft every 20 s while something changed
  useEffect(() => {
    if (final || !dirty) return
    const t = setTimeout(() => void save(true), 20_000)
    return () => clearTimeout(t)
  }, [blocks, dirty, final, save])

  async function setFinal(on: boolean) {
    if (on && dirty && !(await save(true))) return toast('Could not save the report', 'err')
    setBusy('final')
    try {
      await api(`/requests/${requestId}/report/final`, { body: { final: on } })
      toast(on ? 'Report finalised' : 'Report reopened for editing', 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(null)
    }
  }

  function applyTemplate(id: string) {
    const tpl = templates.find((t) => t.id === id)
    if (!tpl) return
    // keep what was written in matching blocks
    const byType = new Map(blocks.map((b) => [b.type, b]))
    change(blocksFromLayout(tpl.blocks).map((b) => ({ ...b, data: byType.get(b.type)?.data })))
    toast(`Template “${tpl.name}” applied`, 'ok')
  }

  const edit = (b: ReportBlock, view: ReactNode) => {
    const def = blockDef(b.type)
    const i = blocks.findIndex((x) => x.id === b.id)
    return (
      <div id={`blk-${b.id}`} className={cx('group relative -mx-3 rounded-xl px-3 py-2 ring-1 transition', b.hidden ? 'opacity-40 ring-dashed ring-slate-300' : 'ring-transparent hover:ring-primary/30', !final && 'hover:bg-primary-50/30')}>
        {!final && (
          <div className="hc-edit-ui absolute -top-3.5 right-2 z-10 hidden items-center gap-0.5 rounded-lg bg-white px-1 py-0.5 shadow-md ring-1 ring-slate-200 group-hover:flex">
            <span className="px-1.5 text-[11px] font-semibold text-slate-500">{def.label}</span>
            <IconBtn label="Move up" disabled={i === 0} onClick={() => move(b.id, -1)}>
              <ArrowUp size={14} />
            </IconBtn>
            <IconBtn label="Move down" disabled={i === blocks.length - 1} onClick={() => move(b.id, 1)}>
              <ArrowDown size={14} />
            </IconBtn>
            <IconBtn label={b.hidden ? 'Show on the report' : 'Hide from the report'} onClick={() => patch(b.id, { hidden: !b.hidden })}>
              {b.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
            </IconBtn>
            {def.kind === 'table' && b.data?.rows && (
              <IconBtn label="Back to the visit's data" onClick={() => change(blocks.map((x) => (x.id === b.id ? { ...x, data: { ...x.data, rows: undefined } } : x)))}>
                <RefreshCw size={14} />
              </IconBtn>
            )}
            <IconBtn label="Remove block" danger onClick={() => change(blocks.filter((x) => x.id !== b.id))}>
              <Trash2 size={14} />
            </IconBtn>
          </div>
        )}
        {final ? view : <BlockEditor b={b} d={data} view={view} onPatch={(p) => patch(b.id, p)} />}
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-slate-100">
      <style>{`@page { size: A4; margin: 0 } @media print { html, body { background: #fff } .sheet { box-shadow: none !important; margin: 0 !important } .hc-edit-ui, .no-print { display: none !important } } .hc-exporting .hc-edit-ui { display: none !important }`}</style>
      {/* top bar */}
      <div className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-2 px-4 py-2.5">
          <Link href={`/requests/${requestId}?tab=visit`} className={btnClass('o', 'sm')}>
            <ArrowLeft size={15} /> Back
          </Link>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold">Visit report · {requestNo}</div>
            <div className="text-[12px] text-slate-500">
              {final ? (
                <span className="font-semibold text-[#15803D]">Final — locked</span>
              ) : busy === 'save' ? (
                'Saving…'
              ) : dirty ? (
                'Unsaved changes · autosaves every 20 s'
              ) : savedAt ? (
                `Saved ${savedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
              ) : (
                'Draft'
              )}
            </div>
          </div>
          {!final && templates.length > 0 && (
            <label className="flex items-center gap-1.5 text-[13px] text-slate-600">
              <LayoutTemplate size={15} />
              <select className="hc-input h-9 w-[180px] py-0" value="" onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">Apply a template…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!final && (
            <button type="button" className={btnClass('o', 'sm')} disabled={!!busy} onClick={() => save()}>
              {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save draft
            </button>
          )}
          {!final ? (
            <button type="button" className={btnClass('g', 'sm')} disabled={!!busy} onClick={() => setFinal(true)}>
              {busy === 'final' ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Finalise
            </button>
          ) : (
            canReopen && (
              <button type="button" className={btnClass('o', 'sm')} disabled={!!busy} onClick={() => setFinal(false)}>
                <Unlock size={15} /> Reopen
              </button>
            )
          )}
          <ExportImageButton fileName={`Visit_report_${requestNo}`} />
          <button type="button" className={btnClass('p', 'sm')} onClick={() => window.print()}>
            Print / PDF
          </button>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1280px] gap-5 px-4 py-5">
        {/* palette */}
        {!final && (
          <aside className="no-print sticky top-[72px] hidden h-[calc(100dvh-96px)] w-[230px] flex-none flex-col gap-1 overflow-y-auto rounded-2xl bg-white p-3 shadow-card ring-1 ring-slate-200/60 lg:flex">
            <div className="px-1 pb-1 text-[11px] font-bold uppercase tracking-[.08em] text-slate-500">Add a block</div>
            {BLOCK_DEFS.map((d) => {
              const there = blocks.some((b) => b.type === d.type)
              return (
                <button key={d.type} type="button" disabled={there && !d.many} onClick={() => add(d.type)} title={d.hint} className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-primary-50 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent">
                  <Plus size={14} className="mt-0.5 flex-none text-primary-700" />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-slate-800">{d.label}</span>
                    <span className="block text-[11px] leading-[14px] text-slate-500">{d.hint}</span>
                  </span>
                </button>
              )
            })}
          </aside>
        )}
        <div className="min-w-0 flex-1">
          {final && (
            <div className="no-print mx-auto mb-3 flex w-[210mm] max-w-full items-center gap-2 rounded-lg bg-[#F0FDF4] px-3 py-2 text-[13px] text-[#166534] ring-1 ring-[#BBF7D0]">
              <Lock size={15} /> This report is final. {canReopen ? 'Reopen it to make changes.' : 'Ask a coordinator to reopen it.'}
            </div>
          )}
          <ReportSheet data={data} blocks={blocks} edit={edit} />
        </div>
      </div>
    </div>
  )
}

function IconBtn({ label, children, onClick, disabled, danger }: { label: string; children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className={cx('flex size-7 items-center justify-center rounded-md disabled:opacity-30', danger ? 'text-[#B91C1C] hover:bg-[#FEF2F2]' : 'text-slate-600 hover:bg-slate-100')}>
      {children}
    </button>
  )
}

/** In the editor: rich blocks become a small word processor, tables become editable, the checklist can hide rows. */
function BlockEditor({ b, d, view, onPatch }: { b: ReportBlock; d: ReportData; view: ReactNode; onPatch: (p: Partial<ReportBlock>) => void }) {
  const def = blockDef(b.type)
  if (def.kind === 'rich') {
    const initial = b.data?.html ?? (b.type === 'complaint' ? String(d.r.clinical?.complaint ?? '').replace(/\n/g, '<br>') : '')
    return (
      <div>
        <input
          className="mb-1 w-full border-0 bg-transparent p-0 text-[11px] font-bold uppercase tracking-[.08em] text-primary-700 outline-none placeholder:text-primary-700/50"
          value={b.title ?? ''}
          placeholder={def.label}
          onChange={(e) => onPatch({ title: e.target.value })}
        />
        <RichEditor html={initial} placeholder={def.hint} onChange={(html) => onPatch({ data: { html } })} />
      </div>
    )
  }
  if (def.kind === 'table') {
    const rows = b.data?.rows ?? autoRows(b.type as 'vitals' | 'medications', d)
    const cols = def.cols!
    const set = (next: string[][]) => onPatch({ data: { rows: next } })
    return (
      <div>
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[.08em] text-primary-700">{b.title || def.label}</div>
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="text-left text-[10.5px] uppercase tracking-[.04em] text-slate-500">
              {cols.map((c) => (
                <th key={c} className="pb-1 font-semibold">
                  {c}
                </th>
              ))}
              <th className="hc-edit-ui w-6" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-t border-slate-100">
                {cols.map((_, j) => (
                  <td key={j} className="py-[3px] pr-1">
                    <input className={cx('w-full rounded border border-transparent bg-transparent px-1 py-0.5 outline-none hover:border-slate-200 focus:border-primary focus:bg-white', j === 0 && 'font-semibold')} value={row[j] ?? ''} onChange={(e) => set(rows.map((r, k) => (k === i ? cols.map((__, m) => (m === j ? e.target.value : (r[m] ?? ''))) : r)))} />
                  </td>
                ))}
                <td className="hc-edit-ui">
                  <button type="button" aria-label="Remove row" onClick={() => set(rows.filter((_, k) => k !== i))} className="text-slate-400 hover:text-[#B91C1C]">
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => set([...rows, cols.map(() => '')])} className="hc-edit-ui mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-primary-700 hover:underline">
          <Plus size={13} /> Add row
        </button>
      </div>
    )
  }
  if (b.type === 'checklist') {
    const all: any[] = d.r.visit?.checklist ?? []
    const hide = new Set(b.data?.hide ?? [])
    return (
      <div>
        {view}
        {all.length > 0 && (
          <div className="hc-edit-ui mt-1.5 flex flex-wrap gap-1.5">
            {all.map((c) => (
              <button key={c.key} type="button" onClick={() => onPatch({ data: { hide: hide.has(c.key) ? [...hide].filter((k) => k !== c.key) : [...hide, c.key] } })} className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', hide.has(c.key) ? 'bg-white text-slate-400 line-through ring-slate-200' : 'bg-primary-50 text-primary-700 ring-primary/20')}>
                {c.label}
              </button>
            ))}
            <span className="self-center text-[11px] text-slate-400">tap to hide / show a step</span>
          </div>
        )}
      </div>
    )
  }
  return <>{view}</>
}

/** A small word processor: bold, italic, underline, heading, bullet and numbered lists. */
function RichEditor({ html, placeholder, onChange }: { html: string; placeholder: string; onChange: (html: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = sanitizeHtml(html) // only simple formatting from saved text
    // set once; afterwards the element owns its text
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const cmd = (c: string, v?: string) => {
    ref.current?.focus()
    document.execCommand(c, false, v)
    onChange(ref.current?.innerHTML ?? '')
  }
  const tools: [string, ReactNode, () => void][] = [
    ['Bold', <Bold key="b" size={14} />, () => cmd('bold')],
    ['Italic', <Italic key="i" size={14} />, () => cmd('italic')],
    ['Underline', <Underline key="u" size={14} />, () => cmd('underline')],
    ['Heading', <Heading3 key="h" size={14} />, () => cmd('formatBlock', 'h3')],
    ['Bullet list', <List key="l" size={14} />, () => cmd('insertUnorderedList')],
    ['Numbered list', <ListOrdered key="o" size={14} />, () => cmd('insertOrderedList')],
  ]
  return (
    <div className="rounded-lg ring-1 ring-slate-200 focus-within:ring-primary">
      <div className="hc-edit-ui flex gap-0.5 border-b border-slate-100 bg-slate-50/80 px-1 py-0.5">
        {tools.map(([label, icon, fn]) => (
          <button key={label} type="button" title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={fn} className="flex size-7 items-center justify-center rounded text-slate-600 hover:bg-white">
            {icon}
          </button>
        ))}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={() => onChange(ref.current?.innerHTML ?? '')}
        className="hc-rich min-h-[56px] px-2.5 py-2 text-[12.5px] leading-[19px] text-slate-800 outline-none empty:before:text-slate-400 empty:before:content-[attr(data-placeholder)]"
      />
    </div>
  )
}
