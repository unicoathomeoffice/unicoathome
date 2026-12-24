'use client'
// Visit report editor: build the report from medical blocks (add · move · hide · remove), write the clinical text in
// a small rich-text editor, edit the vitals / medication tables, then save the draft, finalise, print / PDF or save
// as an image. The sheet is the same one the print page shows (components/report/ReportSheet.tsx).
import { AiTextarea, useAiAssist, useAiCfg } from '@/components/client/AiAssist'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  FlaskConical,
  Heading3,
  HeartPulse,
  Italic,
  LayoutTemplate,
  List,
  ListChecks,
  ListOrdered,
  Loader2,
  Lock,
  MessageSquareText,
  NotebookPen,
  PenLine,
  Pill,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Sparkles,
  Stethoscope,
  Trash2,
  Type,
  Underline,
  Undo2,
  Redo2,
  Unlock,
  User,
  type LucideIcon,
} from 'lucide-react'
import { api, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import { BLOCK_DEFS, blockDef, blocksFromLayout, newBlockId, sanitizeHtml, type BlockType, type ReportBlock, type ReportTemplate } from '@/lib/report-blocks'
import { autoRows, patientParts, ReportSheet, stampCells, type ReportData } from './ReportSheet'
import { ExportImageButton } from './ReportActions'
import { bmiFrom, COMMON_VITALS, FLAG_STYLE, presetFor, VITAL_PRESETS, vitalFlag } from '@/lib/vitals-ref'

/** An icon for each block, used by the "Add a block" panel and the block toolbar. */
const BLOCK_ICON: Record<BlockType, LucideIcon> = {
  patient: User,
  visit: User,
  stamps: Clock,
  complaint: MessageSquareText,
  vitals: HeartPulse,
  checklist: ListChecks,
  findings: Stethoscope,
  medications: Pill,
  labs: FlaskConical,
  assessment: ClipboardList,
  plan: ClipboardCheck,
  followup: CalendarClock,
  notes: NotebookPen,
  text: Type,
  billing: Receipt,
  signature: PenLine,
}
const PALETTE_GROUPS: { title: string; note: string; kinds: string[] }[] = [
  { title: 'Clinical writing', note: 'You type these', kinds: ['rich'] },
  { title: 'Readings & tables', note: 'Editable', kinds: ['table'] },
  { title: 'From the visit', note: 'Filled automatically', kinds: ['auto'] },
]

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

  // undo / redo: every change keeps the report as it was; quick typing in one field counts as one step
  const past = useRef<ReportBlock[][]>([])
  const future = useRef<ReportBlock[][]>([])
  const lastPush = useRef(0)
  const [rev, setRev] = useState(0) // bumped on undo / redo so the text editors show the restored text
  const [, setHist] = useState(0)
  const change = (next: ReportBlock[]) => {
    const now = Date.now()
    if (now - lastPush.current > 800 || !past.current.length) {
      past.current = [...past.current.slice(-79), blocksRef.current]
      future.current = []
    }
    lastPush.current = now
    setBlocks(next)
    setDirty(true)
    setHist((h) => h + 1)
  }
  const undo = () => {
    const prev = past.current.pop()
    if (!prev) return
    future.current.push(blocksRef.current)
    lastPush.current = 0
    setBlocks(prev)
    setDirty(true)
    setRev((r) => r + 1)
  }
  const redo = () => {
    const next = future.current.pop()
    if (!next) return
    past.current.push(blocksRef.current)
    lastPush.current = 0
    setBlocks(next)
    setDirty(true)
    setRev((r) => r + 1)
  }
  // Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) when not typing in a field — inside a field the browser's own undo works first
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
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
    setTimeout(() => document.getElementById(`blk-${b.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50)
  }

  const save = useCallback(
    async (quiet = false) => {
      setBusy('save')
      try {
        await api(`/requests/${requestId}/report`, { method: 'PUT', body: { blocks: blocksRef.current } })
        learnFromSave()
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

  // ---- "Common here": lines learned from this service's finished reports (free); one tap adds a line to a block
  const [phrases, setPhrases] = useState<Record<string, string[]>>({})
  useEffect(() => {
    if (final) return
    api<{ phrases: Record<string, string[]> }>(`/requests/${requestId}/report/phrases`)
      .then((r) => setPhrases(r.phrases ?? {}))
      .catch(() => {})
  }, [requestId, final])
  const appendLine = (id: string, line: string) => {
    const b = blocksRef.current.find((x) => x.id === id)
    if (!b) return
    const base = b.data?.html ?? (b.type === 'complaint' ? String(data.r.clinical?.complaint ?? '').replace(/\n/g, '<br>') : '')
    const add = textToHtml(line)
    patch(id, { data: { html: sanitizeHtml(base && htmlToText(base).trim() ? `${base}${add.startsWith('<ul>') ? '' : '<br>'}${add}` : add) } })
    setRev((x) => x + 1)
  }

  // ---- "Write report with AI": every clinical part from the visit + earlier visits, the right blocks shown
  const aiCfg = useAiCfg()
  const [aiNote, setAiNote] = useState<null | { wrote: string[]; kept: string[]; hid: string[]; cost: number }>(null)
  /** the AI's parts, until the report is saved — then what the person kept is learned (house style) */
  const aiPending = useRef<{ callId: string; parts: AiParts } | null>(null)
  async function writeWithAi() {
    setBusy('ai')
    try {
      const r = await api<{ callId: string; text: string; costUsd: number }>('/ai/write', { body: { action: 'report_write', text: reportSoFar(blocksRef.current), context: 'report', requestId } })
      let parts: AiParts | null = null
      try {
        parts = JSON.parse(r.text.match(/\{[\s\S]*\}/)?.[0] ?? 'null')
      } catch {
        parts = null
      }
      if (!parts || typeof parts !== 'object') throw new Error('The AI answer could not be read — try again')
      const { next, wrote, kept, hid } = applyAiReport(blocksRef.current, parts, data)
      change(next)
      setRev((x) => x + 1)
      setAiNote({ wrote, kept, hid, cost: r.costUsd ?? 0 })
      aiPending.current = { callId: r.callId, parts }
      window.dispatchEvent(new Event('ai:used'))
      if (!wrote.length) toast(kept.length ? 'Your text is already in every part — nothing was overwritten' : 'The visit has too little data for the AI to write from', 'info')
    } catch (e: any) {
      toast(e?.message ?? 'The AI could not write the report', 'err')
    } finally {
      setBusy(null)
    }
  }
  /** learning: after a save, what is in the AI-written parts now (edited or not) becomes a house-style example */
  function learnFromSave() {
    const p = aiPending.current
    if (!p) return
    aiPending.current = null
    const now: AiParts = {}
    for (const t of AI_PARTS) {
      const b = blocksRef.current.find((x) => x.type === t && !x.hidden)
      if (b?.data?.html) now[t] = htmlToText(b.data.html)
    }
    const edited = AI_PARTS.some((t) => (now[t] ?? '').replace(/\s+/g, ' ').trim() !== String(p.parts[t] ?? '').replace(/^\s*[•-]\s*/gm, '').replace(/\s+/g, ' ').trim())
    api('/ai/feedback', { body: { callId: p.callId, outcome: edited ? 'edited' : 'accepted', output: JSON.stringify(now).slice(0, 4000) } }).catch(() => {})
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
      <div id={`blk-${b.id}`} data-blk="" data-hidden={b.hidden ? '1' : undefined} className={cx('group relative -mx-3 rounded-xl px-3 py-2 ring-1 transition', b.hidden ? 'opacity-40 ring-dashed ring-slate-300' : 'ring-transparent hover:ring-primary/30', !final && 'hover:bg-primary-50/30')}>
        {!final && (
          <div className="hc-edit-ui absolute -top-3.5 right-2 z-10 hidden items-center gap-0.5 rounded-lg bg-white px-1 py-0.5 shadow-md ring-1 ring-slate-200 group-hover:flex">
            <span className="flex items-center gap-1 px-1.5 text-[11px] font-semibold text-slate-500">
              {(() => {
                const Icon = BLOCK_ICON[b.type]
                return <Icon size={12} className="text-primary" />
              })()}
              {def.label}
            </span>
            <IconBtn label="Move up" disabled={i === 0} onClick={() => move(b.id, -1)}>
              <ArrowUp size={14} />
            </IconBtn>
            <IconBtn label="Move down" disabled={i === blocks.length - 1} onClick={() => move(b.id, 1)}>
              <ArrowDown size={14} />
            </IconBtn>
            <IconBtn label={b.hidden ? 'Show on the report' : 'Hide from the report'} onClick={() => patch(b.id, { hidden: !b.hidden })}>
              {b.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
            </IconBtn>
            {(def.kind === 'table' || def.kind === 'auto') && (b.data?.rows || (def.kind === 'auto' && b.data?.html != null)) && (
              <IconBtn label="Back to the visit's data" onClick={() => change(blocks.map((x) => (x.id === b.id ? { ...x, data: { ...x.data, rows: undefined, html: undefined } } : x)))}>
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
    <ReportReq.Provider value={requestId}>
    <PhraseCtx.Provider value={{ phrases, append: appendLine }}>
    <div className="hc-scroll relative min-h-0 min-w-0 flex-1 overflow-y-auto bg-slate-100 lg:mb-3.5 lg:rounded-l-[24px] print:m-0 print:rounded-none print:overflow-visible">
      <style>{`@page { size: A4; margin: 0 } @media print { html, body { background: #fff } .sheet { box-shadow: none !important; margin: 0 !important } .hc-edit-ui, .no-print { display: none !important } } .hc-exporting .hc-edit-ui, .hc-exporting [data-hidden="1"] { display: none !important } .hc-exporting [data-blk] { box-shadow: none !important; background: transparent !important; opacity: 1 !important } @media print { [data-hidden="1"] { display: none !important } [data-blk] { box-shadow: none !important; background: transparent !important } } @media print { body * { visibility: hidden !important } .sheet, .sheet * { visibility: visible !important } .sheet { position: absolute; left: 0; top: 0 } .hc-edit-ui { display: none !important } }`}</style>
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
          {!final && aiCfg.enabled && (
            <button
              type="button"
              disabled={!!busy}
              onClick={writeWithAi}
              title="Writes complaint, findings, assessment (compared with earlier visits), plan and follow-up from the visit's data; adds the parts that are needed and hides empty ones. Your own text is never overwritten. One Undo takes it all back."
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] px-3 text-[13px] font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
            >
              {busy === 'ai' ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {busy === 'ai' ? 'Writing…' : 'Write report with AI'}
            </button>
          )}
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
            <span className="flex overflow-hidden rounded-lg border border-slate-300">
              <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!past.current.length} onClick={undo} className="flex h-9 w-9 items-center justify-center bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35">
                <Undo2 size={16} />
              </button>
              <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!future.current.length} onClick={redo} className="flex h-9 w-9 items-center justify-center border-l border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35">
                <Redo2 size={16} />
              </button>
            </span>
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
          <aside className="no-print hc-scroll sticky top-[72px] hidden h-[calc(100dvh-96px)] w-[250px] flex-none flex-col overflow-y-auto rounded-2xl bg-white shadow-card ring-1 ring-slate-200/60 lg:flex">
            <div className="sticky top-0 z-10 border-b border-slate-100 bg-gradient-to-br from-primary-50 via-white to-white px-4 pb-3 pt-3.5">
              <div className="flex items-center gap-2 text-[13.5px] font-bold text-navy">
                <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-white shadow-sm">
                  <Plus size={15} />
                </span>
                Add a block
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-slate-500">
                <Activity size={12} className="text-primary" />
                {blocks.filter((b) => !b.hidden).length} on the report · {blocks.filter((b) => b.hidden).length} hidden
              </div>
            </div>
            <div className="flex flex-col gap-3 p-2.5">
              {PALETTE_GROUPS.map((g) => (
                <div key={g.title}>
                  <div className="flex items-baseline justify-between px-1.5 pb-1">
                    <span className="text-[10.5px] font-bold uppercase tracking-[.08em] text-slate-500">{g.title}</span>
                    <span className="text-[10px] text-slate-400">{g.note}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {BLOCK_DEFS.filter((d) => g.kinds.includes(d.kind)).map((d) => {
                      const there = blocks.some((b) => b.type === d.type)
                      const Icon = BLOCK_ICON[d.type]
                      const added = there && !d.many
                      return (
                        <button
                          key={d.type}
                          type="button"
                          disabled={added}
                          onClick={() => add(d.type)}
                          title={added ? 'Already on the report' : d.hint}
                          className={cx('group/p flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition', added ? 'cursor-default' : 'hover:bg-primary-50 hover:shadow-[inset_0_0_0_1px_rgba(0,144,202,.2)]')}
                        >
                          <span className={cx('flex size-8 flex-none items-center justify-center rounded-lg transition', added ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-slate-100 text-slate-600 group-hover/p:bg-primary group-hover/p:text-white')}>
                            <Icon size={15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cx('block truncate text-[12.5px] font-semibold', added ? 'text-slate-500' : 'text-slate-800')}>{d.label}</span>
                            <span className="block truncate text-[10.5px] leading-[14px] text-slate-400">{d.hint}</span>
                          </span>
                          {added ? <Check size={14} className="flex-none text-[#15803D]" /> : <Plus size={14} className="flex-none text-slate-300 transition group-hover/p:text-primary-700" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
        <div className="min-w-0 flex-1">
          {final && (
            <div className="no-print mx-auto mb-3 flex w-[210mm] max-w-full items-center gap-2 rounded-lg bg-[#F0FDF4] px-3 py-2 text-[13px] text-[#166534] ring-1 ring-[#BBF7D0]">
              <Lock size={15} /> This report is final. {canReopen ? 'Reopen it to make changes.' : 'Ask a coordinator to reopen it.'}
            </div>
          )}
          {aiNote && !final && (
            <div className="no-print mx-auto mb-3 flex w-[210mm] max-w-full flex-wrap items-center gap-2 rounded-lg bg-[#F5F3FF] px-3 py-2 text-[13px] text-[#5B21B6] ring-1 ring-[#DDD6FE]">
              <Sparkles size={15} className="flex-none" />
              <span className="min-w-0 flex-1">
                {aiNote.wrote.length ? <>AI wrote <b>{aiNote.wrote.join(', ')}</b></> : 'AI added nothing new'}
                {aiNote.hid.length > 0 && <> · hid {aiNote.hid.join(', ')} (empty — the eye icon shows them again)</>}
                {aiNote.kept.length > 0 && <> · kept your text in {aiNote.kept.join(', ')}</>}
                {aiNote.cost > 0 && <span className="text-[#7C3AED]/70"> · ≈ ৳{(aiNote.cost * aiCfg.bdtPerUsd).toFixed(2)}</span>}. Check it, then save — your edits teach the AI the hospital&rsquo;s style.
              </span>
              <button type="button" onClick={() => (undo(), setAiNote(null), (aiPending.current = null))} className="inline-flex h-7 items-center gap-1 rounded-md bg-white px-2.5 text-[12.5px] font-semibold ring-1 ring-[#DDD6FE] hover:bg-[#EDE9FE]">
                <Undo2 size={13} /> Undo
              </button>
              <button type="button" onClick={() => setAiNote(null)} className="text-[#7C3AED]/60 hover:text-[#7C3AED]" aria-label="Close">
                ✕
              </button>
            </div>
          )}
          <ReportSheet key={rev} data={data} blocks={blocks} edit={edit} />
        </div>
      </div>
    </div>
    </PhraseCtx.Provider>
    </ReportReq.Provider>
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
        <CommonLines b={b} />
      </div>
    )
  }
  if (b.type === 'vitals') {
    return <VitalsEditor title={b.title || def.label} onTitle={(title) => onPatch({ title })} rows={b.data?.rows ?? autoRows('vitals', d)} edited={!!b.data?.rows} recordedAt={d.r.visit?.vitals?.recordedAt} onChange={(rows) => onPatch({ data: { rows } })} />
  }
  if (def.kind === 'table') {
    const rows = b.data?.rows ?? autoRows(b.type as 'vitals' | 'medications', d)
    const cols = def.cols!
    const set = (next: string[][]) => onPatch({ data: { rows: next } })
    return (
      <div>
        <TitleInput value={b.title} placeholder={def.label} onChange={(title) => onPatch({ title })} />
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="bg-slate-50 text-left text-[10.5px] uppercase tracking-[.04em] text-slate-500">
              {cols.map((c) => (
                <th key={c} className="px-1.5 py-1 font-semibold first:rounded-l-md">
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
                    <input placeholder={cols[j]} className={cx('w-full rounded-md border border-slate-200/70 bg-white/60 px-1.5 py-1 outline-none placeholder:text-slate-300 hover:border-slate-300 focus:border-primary focus:bg-white', j === 0 && 'font-semibold')} value={row[j] ?? ''} onChange={(e) => set(rows.map((r, k) => (k === i ? cols.map((__, m) => (m === j ? e.target.value : (r[m] ?? ''))) : r)))} />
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
  if (b.type === 'patient' || b.type === 'stamps' || b.type === 'labs' || b.type === 'notes' || b.type === 'billing') {
    return <AutoBlockEditor b={b} d={d} view={view} onPatch={onPatch} />
  }
  if (b.type === 'checklist') {
    const all: any[] = d.r.visit?.checklist ?? []
    const hide = new Set(b.data?.hide ?? [])
    const rows = b.data?.rows?.length ? b.data.rows : null
    if (rows) return <ChecklistRowsEditor title={b.title} placeholder={blockDef(b.type).label} onTitle={(title) => onPatch({ title })} rows={rows} onChange={(next) => onPatch({ data: { rows: next } })} />
    // start editing from exactly what the sheet shows (hidden steps left out)
    const startEdit = () => {
      const time = (x?: string) => (x ? new Date(x).toLocaleTimeString('en-US', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' }) : '')
      const seed = all
        .filter((c) => !hide.has(c.key))
        .map((c) => [c.done ? '1' : '', `${c.label}${c.mandatory ? ' *' : ''}`, c.note ?? '', c.done ? [time(c.doneAt), d.names[String(c.doneBy)]].filter(Boolean).join(' · ') : ''])
      onPatch({ data: { rows: seed.length ? seed : [['', '', '', '']] } })
    }
    return (
      <div>
        {view}
        <button type="button" onClick={startEdit} className="hc-edit-ui mt-1.5 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-primary-700 shadow-sm ring-1 ring-primary/25 transition hover:bg-primary-50">
          <PenLine size={12} /> Edit text
        </button>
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

/** A block heading you can rename in place (empty = the block's usual name). */
function TitleInput({ value, placeholder, onChange, className, size }: { value?: string; placeholder: string; onChange: (t: string) => void; className?: string; size?: number }) {
  return (
    <input
      aria-label="Heading"
      title="Click to rename this heading"
      size={size}
      className={cx('mb-1.5 w-full rounded border border-transparent bg-transparent px-0.5 text-[11px] font-bold uppercase tracking-[.08em] text-primary-700 outline-none placeholder:text-primary-700 hover:border-slate-200 focus:border-primary focus:bg-white', className)}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

/** The checklist written by hand: tick / untick, the step, a note, and when / by whom — rows can be added and removed. */
function ChecklistRowsEditor({ title, placeholder, onTitle, rows, onChange }: { title?: string; placeholder: string; onTitle: (t: string) => void; rows: string[][]; onChange: (rows: string[][]) => void }) {
  const field = 'w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-1 outline-none hover:border-slate-200 focus:border-primary focus:bg-white'
  const set = (i: number, j: number, val: string) => onChange(rows.map((r, k) => (k === i ? [0, 1, 2, 3].map((m) => (m === j ? val : (r[m] ?? ''))) : r)))
  const done = rows.filter((x) => x[0] === '1').length
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1">
        <TitleInput value={title} placeholder={placeholder} onChange={onTitle} className="mb-0 w-auto min-w-[120px] flex-none" size={Math.max((title || placeholder).length, 8)} />
        <span className="text-[11px] font-bold uppercase tracking-[.08em] text-primary-700">
          · {done} / {rows.length}
        </span>
      </div>
      <div className="flex flex-col">
        <div className="hc-edit-ui grid grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)_22px] gap-1 px-0.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[.04em] text-slate-400">
          <span />
          <span>Step</span>
          <span>Note</span>
          <span>Time · by</span>
          <span />
        </div>
        {rows.map((x, i) => (
          <div key={i} className="group/r grid grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)_22px] items-center gap-1 border-t border-slate-100 py-0.5 text-[12px]">
            <button
              type="button"
              aria-label={x[0] === '1' ? 'Mark not done' : 'Mark done'}
              onClick={() => set(i, 0, x[0] === '1' ? '' : '1')}
              className={cx('mx-auto flex size-5 items-center justify-center rounded-md text-[12px] font-bold', x[0] === '1' ? 'bg-[#16A34A] text-white' : 'border-2 border-slate-300 bg-white')}
            >
              {x[0] === '1' ? '✓' : ''}
            </button>
            <input aria-label="Step" className={cx(field, x[0] !== '1' && 'text-slate-500')} value={x[1] ?? ''} placeholder="Step" onChange={(e) => set(i, 1, e.target.value)} />
            <input aria-label="Note" className={cx(field, 'text-slate-500')} value={x[2] ?? ''} placeholder="Note" onChange={(e) => set(i, 2, e.target.value)} />
            <input aria-label="Time and by whom" className={cx(field, 'text-right text-slate-500')} value={x[3] ?? ''} placeholder={x[0] === '1' ? '10:20 AM · name' : 'not done'} onChange={(e) => set(i, 3, e.target.value)} />
            <button type="button" aria-label="Remove step" onClick={() => onChange(rows.filter((_, k) => k !== i))} className="hc-edit-ui text-slate-300 hover:text-[#B91C1C]">
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...rows, ['', '', '', '']])} className="hc-edit-ui mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-primary-700 hover:underline">
        <Plus size={13} /> Add a step
      </button>
    </div>
  )
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Blocks filled from the visit (patient & visit, visit times, labs, notes, billing) show the visit's data until
 * someone taps "Edit text" — then they become editable fields, prefilled with what was shown. "Back to the visit's
 * data" in the block toolbar drops the edit again.
 */
function AutoBlockEditor({ b, d, view, onPatch }: { b: ReportBlock; d: ReportData; view: ReactNode; onPatch: (p: Partial<ReportBlock>) => void }) {
  const viewRef = useRef<HTMLDivElement>(null)
  const def = blockDef(b.type)
  const editedRows = b.data?.rows?.length ? b.data.rows : null
  const editedHtml = b.data?.html != null ? b.data.html : null

  const start = () => {
    if (b.type === 'patient') return onPatch({ data: { rows: patientParts(d) } })
    if (b.type === 'stamps') return onPatch({ data: { rows: stampCells(d).map(([l, v]) => [l, v]) } })
    // labs / notes / billing: start from the text the block shows (without its heading)
    const lines = (viewRef.current?.innerText ?? '')
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
    onPatch({ data: { html: (b.type === 'billing' ? lines : lines.slice(1)).map(escapeText).join('<br>') } })
  }
  const editBtn = (
    <button type="button" onClick={start} className="hc-edit-ui mt-1.5 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-primary-700 opacity-0 shadow-sm ring-1 ring-primary/25 transition hover:bg-primary-50 group-hover:opacity-100">
      <PenLine size={12} /> Edit text
    </button>
  )
  const field = 'w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 outline-none hover:border-slate-200 focus:border-primary focus:bg-white'

  if (b.type === 'patient' && editedRows) {
    const set = (i: number, j: number, val: string) => onPatch({ data: { rows: editedRows.map((r, k) => (k === i ? [0, 1, 2].map((m) => (m === j ? val : (r[m] ?? ''))) : r)) } })
    return (
      <div className="grid grid-cols-2 gap-5">
        {editedRows.slice(0, 2).map((c, i) => (
          <div key={i}>
            <input aria-label="Label" className={cx(field, 'text-[11px] font-bold uppercase tracking-[.08em] text-primary-700')} value={c[0] ?? ''} onChange={(e) => set(i, 0, e.target.value)} />
            <input aria-label="Heading" className={cx(field, 'text-[16px] font-bold')} value={c[1] ?? ''} onChange={(e) => set(i, 1, e.target.value)} />
            <AiTextarea aiContext="report" aria-label="Details" rows={Math.max(3, (c[2] ?? '').split('\n').length + 1)} className={cx(field, 'resize-y text-[12px] leading-[18px] text-slate-700')} value={c[2] ?? ''} onChange={(e) => set(i, 2, e.target.value)} />
          </div>
        ))}
      </div>
    )
  }
  if (b.type === 'stamps' && editedRows) {
    const set = (next: string[][]) => onPatch({ data: { rows: next } })
    return (
      <div>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(Math.max(editedRows.length, 1), 6)}, minmax(0, 1fr))` }}>
          {editedRows.map((c, i) => (
            <div key={i} className="group/s relative rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 focus-within:border-primary">
              <input aria-label="Label" className={cx(field, 'text-[10px] font-semibold uppercase tracking-[.05em] text-slate-500')} value={c[0] ?? ''} onChange={(e) => set(editedRows.map((r, k) => (k === i ? [e.target.value, r[1] ?? ''] : r)))} />
              <input aria-label="Value" className={cx(field, 'text-[13px] font-bold')} value={c[1] ?? ''} onChange={(e) => set(editedRows.map((r, k) => (k === i ? [r[0] ?? '', e.target.value] : r)))} />
              <button type="button" aria-label="Remove" onClick={() => set(editedRows.filter((_, k) => k !== i))} className="hc-edit-ui absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full bg-white text-slate-400 shadow ring-1 ring-slate-200 hover:text-[#B91C1C] group-hover/s:flex">
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
        {editedRows.length < 6 && (
          <button type="button" onClick={() => set([...editedRows, ['Label', '']])} className="hc-edit-ui mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-primary-700 hover:underline">
            <Plus size={13} /> Add a time
          </button>
        )}
      </div>
    )
  }
  if (editedHtml != null) {
    return (
      <div>
        <TitleInput value={b.title} placeholder={def.label} onChange={(title) => onPatch({ title })} />
        <RichEditor html={editedHtml} placeholder={def.hint} onChange={(html) => onPatch({ data: { html } })} />
      </div>
    )
  }
  return (
    <div>
      <div ref={viewRef}>{view}</div>
      {editBtn}
    </div>
  )
}

/**
 * Vital signs, made for quick bedside entry: tap a vital to add it (label + unit filled in), type the value, and each
 * reading shows at once whether it is normal, high or low against the adult range. BMI is offered from weight + height.
 * Rows stay plain [label, value, unit] so the saved report and the print sheet are unchanged.
 */
function VitalsEditor({ title, onTitle, rows, edited, recordedAt, onChange }: { title: string; onTitle?: (t: string) => void; rows: string[][]; edited: boolean; recordedAt?: string; onChange: (rows: string[][]) => void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const focusValue = (i: number) =>
    setTimeout(() => {
      const el = wrap.current?.querySelector<HTMLInputElement>(`[data-vital-value="${i}"]`)
      el?.focus()
      el?.select()
    }, 30)
  const present = new Set(rows.map((r) => presetFor(r[0] ?? '')?.key).filter(Boolean))
  const missing = VITAL_PRESETS.filter((p) => !present.has(p.key))
  const missingCommon = COMMON_VITALS.filter((k) => !present.has(k))
  const bmi = bmiFrom(rows)
  const flags = rows.map((r) => vitalFlag(r[0] ?? '', r[1] ?? '', r[2] ?? ''))
  const out = flags.filter((f) => f.status === 'high' || f.status === 'low').length
  const filled = rows.filter((r) => (r[1] ?? '').trim()).length

  const setCell = (i: number, j: number, val: string) => onChange(rows.map((r, k) => (k === i ? [0, 1, 2].map((m) => (m === j ? val : (r[m] ?? ''))) : r)))
  const addRows = (more: string[][], focus = true) => {
    onChange([...rows, ...more])
    if (focus) focusValue(rows.length)
  }
  const moveRow = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= rows.length) return
    const next = [...rows]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  const fillUnit = (i: number) => {
    const p = presetFor(rows[i]?.[0] ?? '')
    if (p && !(rows[i]?.[2] ?? '').trim()) setCell(i, 2, p.unit)
  }

  return (
    <div ref={wrap}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.08em] text-primary-700">
          <HeartPulse size={14} /> {onTitle ? <TitleInput value={title} placeholder="Vital signs" onChange={onTitle} className="mb-0 w-auto" size={Math.max(title.length, 8)} /> : title}
          {recordedAt && !edited ? <span className="font-semibold normal-case tracking-normal text-slate-400">· from the visit</span> : null}
        </span>
        {rows.length > 0 && (
          <span className="hc-edit-ui flex gap-1">
            <span className="rounded-full bg-slate-100 px-2 py-px text-[10.5px] font-bold text-slate-600">
              {filled} / {rows.length} filled
            </span>
            {filled > 0 && <span className={cx('rounded-full px-2 py-px text-[10.5px] font-bold', out ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#DCFCE7] text-[#15803D]')}>{out ? `${out} out of range` : 'All in range'}</span>}
          </span>
        )}
      </div>

      {/* one-tap add */}
      <div className="hc-edit-ui mb-2.5 flex flex-wrap items-center gap-1.5 rounded-xl bg-gradient-to-r from-primary-50 to-[#ECFDF5] p-2 ring-1 ring-primary/10">
        {missingCommon.length > 0 && (
          <button type="button" onClick={() => addRows(missingCommon.map((k) => VITAL_PRESETS.find((p) => p.key === k)!).map((p) => [p.label, '', p.unit]))} className="inline-flex h-7 items-center gap-1 rounded-full bg-primary px-2.5 text-[11.5px] font-bold text-white shadow-sm hover:bg-primary-700">
            <Sparkles size={13} /> Add common set
          </button>
        )}
        {missing.map((p) => (
          <button key={p.key} type="button" title={p.range ? `Normal ${vitalFlag(p.label, '', p.unit).range} ${p.unit}` : p.unit} onClick={() => addRows([[p.label, '', p.unit]])} className="inline-flex h-7 items-center gap-1 rounded-full bg-white px-2.5 text-[11.5px] font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:-translate-y-px hover:text-primary-700 hover:ring-primary/40">
            <Plus size={12} /> {p.label}
          </button>
        ))}
        {bmi != null && !present.has('bmi') && (
          <button type="button" onClick={() => addRows([['BMI', String(bmi), 'kg/m²']], false)} className="inline-flex h-7 items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 text-[11.5px] font-bold text-[#047857] ring-1 ring-[#A7F3D0] hover:bg-[#D1FAE5]">
            <Plus size={12} /> BMI {bmi} · from weight & height
          </button>
        )}
        <button type="button" onClick={() => addRows([['', '', '']])} className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold text-primary-700 hover:underline">
          <Plus size={12} /> Custom
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-[12px] text-slate-500">No vitals yet — tap “Add common set” or any vital above.</div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {rows.map((row, i) => {
            const f = flags[i]
            const s = FLAG_STYLE[f.status]
            const p = presetFor(row[0] ?? '')
            return (
              <div key={i} className={cx('group/v rounded-xl border px-2.5 py-2 transition focus-within:shadow-[0_0_0_3px_rgba(0,144,202,.15)]', s.tile)}>
                <div className="flex items-center gap-1">
                  <input
                    list="hc-vital-names"
                    aria-label="Vital"
                    placeholder="Vital name"
                    value={row[0] ?? ''}
                    onChange={(e) => setCell(i, 0, e.target.value)}
                    onBlur={() => fillUnit(i)}
                    className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] font-bold uppercase tracking-[.05em] text-slate-600 outline-none hover:border-slate-200 focus:border-primary focus:bg-white"
                  />
                  <span className="hc-edit-ui flex opacity-0 transition group-hover/v:opacity-100 group-focus-within/v:opacity-100">
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => moveRow(i, -1)} className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30">
                      <ChevronUp size={14} />
                    </button>
                    <button type="button" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => moveRow(i, 1)} className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30">
                      <ChevronDown size={14} />
                    </button>
                    <button type="button" aria-label="Remove" onClick={() => onChange(rows.filter((_, k) => k !== i))} className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-[#FEF2F2] hover:text-[#B91C1C]">
                      <Trash2 size={13} />
                    </button>
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <input
                    data-vital-value={i}
                    aria-label={`${row[0] || 'Vital'} value`}
                    inputMode={p?.key === 'bp' ? 'text' : 'decimal'}
                    placeholder={p?.hint ?? 'Value'}
                    value={row[1] ?? ''}
                    onChange={(e) => setCell(i, 1, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        if (i < rows.length - 1) focusValue(i + 1)
                      }
                    }}
                    className={cx('w-0 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[17px] font-bold tabular-nums outline-none placeholder:font-normal placeholder:text-slate-300 focus:border-primary', (f.status === 'high' || f.status === 'low') && s.text)}
                  />
                  <input aria-label="Unit" placeholder="unit" value={row[2] ?? ''} onChange={(e) => setCell(i, 2, e.target.value)} className="w-[64px] rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[12px] text-slate-500 outline-none hover:border-slate-200 focus:border-primary focus:bg-white" />
                </div>
                <div className="mt-1 flex min-h-[18px] items-center justify-between gap-2 text-[10.5px]">
                  <span className="truncate text-slate-400">{f.range ? `Normal ${f.range}${row[2] ? ` ${row[2]}` : ''}` : p ? '' : 'Custom reading'}</span>
                  {f.status !== 'none' && <span className={cx('flex-none rounded-full px-1.5 py-px font-bold', s.pill)}>{s.label}</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      <datalist id="hc-vital-names">
        {VITAL_PRESETS.map((p) => (
          <option key={p.key} value={p.label} />
        ))}
      </datalist>
      {rows.length > 0 && <div className="hc-edit-ui mt-1.5 text-[10.5px] text-slate-400">Enter jumps to the next value · BP as 120/80 · ranges are adult reference values</div>}
    </div>
  )
}

/** A small word processor: bold, italic, underline, heading, bullet and numbered lists. */
/** the request this report belongs to (AI masks its patient's name and numbers) */
const ReportReq = createContext('')
/** "Common here" lines per writing block (learned from finished reports of this service) and how to add one */
const PhraseCtx = createContext<{ phrases: Record<string, string[]>; append: (id: string, line: string) => void }>({ phrases: {}, append: () => {} })

/** chips under a writing block: lines staff often wrote here in this service's reports — one tap adds the line */
function CommonLines({ b }: { b: ReportBlock }) {
  const { phrases, append } = useContext(PhraseCtx)
  const now = htmlToText(b.data?.html ?? '').toLowerCase()
  const list = (phrases[b.type] ?? []).filter((p) => !now.includes(p.toLowerCase()))
  if (!list.length) return null
  return (
    <div className="hc-edit-ui mt-1.5 flex flex-wrap items-center gap-1.5">
      <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Common here</span>
      {list.map((p) => (
        <button key={p} type="button" onClick={() => append(b.id, p)} title={p} className="max-w-[260px] truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] text-slate-700 hover:bg-primary-50 hover:text-primary-700">
          + {p}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- AI: write the whole report
const AI_PARTS = ['complaint', 'findings', 'assessment', 'plan', 'followup'] as const
type AiParts = Partial<Record<(typeof AI_PARTS)[number], string>>
/** where a new writing block goes: after the last of these that is on the report */
const AI_AFTER: Record<(typeof AI_PARTS)[number], BlockType[]> = {
  complaint: ['patient', 'visit', 'stamps'],
  findings: ['patient', 'visit', 'stamps', 'complaint', 'checklist', 'vitals'],
  assessment: ['findings', 'labs', 'medications', 'vitals', 'checklist', 'complaint', 'stamps'],
  plan: ['assessment', 'findings', 'labs', 'medications', 'complaint', 'stamps'],
  followup: ['plan', 'assessment', 'findings', 'complaint', 'stamps'],
}

/**
 * The AI's parts into the report: missing writing blocks are added in the usual order, empty ones filled, ones a
 * person already wrote are kept; parts the AI had nothing for are hidden; data blocks with nothing in them (no vitals,
 * no medicines, no notes…) are hidden — never removed, the eye icon shows them again.
 */
function applyAiReport(blocks: ReportBlock[], parts: AiParts, d: ReportData) {
  let next = [...blocks]
  const wrote: string[] = []
  const kept: string[] = []
  const hid: string[] = []
  const hasText = (b?: ReportBlock) => !!b?.data?.html && htmlToText(b.data.html).trim().length > 0
  for (const t of AI_PARTS) {
    const text = String(parts[t] ?? '').trim()
    const label = blockDef(t).label
    const existing = next.find((b) => b.type === t)
    if (existing) {
      if (hasText(existing)) kept.push(label)
      else if (text) {
        next = next.map((b) => (b.id === existing.id ? { ...b, hidden: false, data: { ...b.data, html: sanitizeHtml(textToHtml(text)) } } : b))
        wrote.push(label)
      } else if (!existing.hidden) {
        next = next.map((b) => (b.id === existing.id ? { ...b, hidden: true } : b))
        hid.push(label)
      }
      continue
    }
    if (!text) continue
    const nb: ReportBlock = { id: newBlockId(), type: t, data: { html: sanitizeHtml(textToHtml(text)) } }
    const at = Math.max(-1, ...AI_AFTER[t].map((x) => next.map((b) => b.type).lastIndexOf(x)))
    if (at >= 0) next.splice(at + 1, 0, nb)
    else {
      const end = next.findIndex((b) => ['notes', 'billing', 'signature'].includes(b.type))
      next.splice(end >= 0 ? end : next.length, 0, nb)
    }
    wrote.push(label)
  }
  // data blocks with nothing to show
  const v = d.r.visit ?? {}
  const empty: Partial<Record<BlockType, boolean>> = {
    vitals: autoRows('vitals', d).length === 0,
    medications: autoRows('medications', d).length === 0,
    notes: !v.notes?.clinical && !v.notes?.nursing,
    checklist: !(v.checklist ?? []).length,
    labs: !(d.labs ?? []).length && !(d.r.tests ?? []).length && !(d.r.testItems ?? []).length,
  }
  next = next.map((b) => {
    const def = blockDef(b.type)
    const edited = (def.kind === 'table' && (b.data?.rows ?? []).length > 0) || (def.kind === 'auto' && b.data?.html != null && htmlToText(b.data.html).trim() !== '')
    if (!b.hidden && empty[b.type] && !edited) {
      hid.push(def.label)
      return { ...b, hidden: true }
    }
    return b
  })
  return { next, wrote, kept, hid }
}

/** the report written so far (person's text and edited tables) — the AI keeps to it and does not repeat it */
function reportSoFar(blocks: ReportBlock[]) {
  return blocks
    .filter((b) => !b.hidden)
    .map((b) => {
      const def = blockDef(b.type)
      if (def.kind === 'rich' && b.data?.html) return `${b.title || def.label}: ${htmlToText(b.data.html)}`
      if (def.kind === 'table' && b.data?.rows?.length) return `${def.label}: ${b.data.rows.map((r) => r.filter(Boolean).join(' ')).join('; ')}`
      return ''
    })
    .filter((x) => x.trim())
    .join('\n')
    .slice(0, 3500)
}

/** rich block HTML → plain text for the AI (paragraphs and bullets kept) */
function htmlToText(html: string) {
  const d = document.createElement('div')
  d.innerHTML = html.replace(/<li[^>]*>/gi, '\n• ').replace(/<\/(p|div|h3|li)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
  return (d.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}
/** the AI's plain text → simple HTML: "• " lines become a list, *bold* becomes bold */
function textToHtml(t: string) {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
  const out: string[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length) out.push(`<ul>${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`)
    list = []
  }
  for (const line of t.split('\n')) {
    const m = line.match(/^\s*(?:[•\-*]|\d+[.)])\s+(.*)$/)
    if (m) list.push(m[1])
    else {
      flush()
      if (line.trim()) out.push(`<p>${esc(line.trim())}</p>`)
    }
  }
  flush()
  return out.join('')
}

function RichEditor({ html, placeholder, onChange }: { html: string; placeholder: string; onChange: (html: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const requestId = useContext(ReportReq)
  const ai = useAiAssist({
    get: () => htmlToText(ref.current?.innerHTML ?? ''),
    put: (t) => {
      if (!ref.current) return
      ref.current.innerHTML = sanitizeHtml(textToHtml(t))
      onChange(ref.current.innerHTML)
    },
    context: 'report',
    requestId: requestId || undefined,
  })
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
        {ai.button && <span className="ml-auto">{ai.button}</span>}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={() => onChange(ref.current?.innerHTML ?? '')}
        className="hc-rich min-h-[56px] px-2.5 py-2 text-[12.5px] leading-[19px] text-slate-800 outline-none empty:before:text-slate-400 empty:before:content-[attr(data-placeholder)]"
      />
      {ai.panel && <div className="hc-edit-ui px-2 pb-2">{ai.panel}</div>}
    </div>
  )
}
