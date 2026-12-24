'use client'
// Visit notes on the request page: the office writes a note on this visit ("family wants a female nurse", "bill paid
// tomorrow") and picks who reads it — Office only (coordinators & admins) or Office + care team (shown in the app
// under this visit's Notes). Team notes written in the app show here too. Backed by lib/services/notes.ts.
// Long notes fold to a few lines (Read more); lines starting with •, -, * or 1. show as a list.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Loader2, Lock, NotebookPen, Pencil, Trash2, Users } from 'lucide-react'
import { api, useAction } from '@/components/client'
import { Avatar, btnClass } from '@/components/ui'
import { ago, cx, dateTime } from '@/lib/format'

export type VisitNote = {
  id: string
  text: string
  visibility: 'TEAM' | 'COORDINATOR' | 'PRIVATE' | string
  createdAt: string
  edited?: boolean
  mine: boolean
  author: { name: string; designation?: string }
}

const SHOW = 3
const MAX = 4000

const TONE = {
  TEAM: { edge: 'border-l-[#22C55E]', badge: 'bg-[#DCFCE7] text-[#15803D]', label: 'Team', title: 'The care team sees it in the app', Icon: Users },
  PRIVATE: { edge: 'border-l-slate-300', badge: 'bg-slate-100 text-slate-600', label: 'Only me', title: 'Only the author sees it', Icon: Lock },
  COORDINATOR: { edge: 'border-l-[#38BDF8]', badge: 'bg-[#E0F2FE] text-[#0369A1]', label: 'Office', title: 'Coordinators and admins only', Icon: Lock },
}
const tone = (v: string) => TONE[v as keyof typeof TONE] ?? TONE.COORDINATOR

function Badge({ v }: { v: string }) {
  const t = tone(v)
  return (
    <span className={cx('inline-flex flex-none items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold', t.badge)} title={t.title}>
      <t.Icon size={10} strokeWidth={2.6} /> {t.label}
    </span>
  )
}

/** Plain text → paragraphs and lists (no HTML from the note itself). */
const BULLET = /^\s*([•\-*–]|\d{1,2}[.)])\s+/
function NoteText({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let para: string[] = []
  const flushPara = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`}>{para.join('\n')}</p>)
    para = []
  }
  const flushList = () => {
    if (list) {
      const items = list.items.map((it, i) => (
        <li key={i} className="pl-0.5">
          {it}
        </li>
      ))
      blocks.push(
        list.ordered ? (
          <ol key={`l${blocks.length}`} className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-slate-400">{items}</ol>
        ) : (
          <ul key={`l${blocks.length}`} className="list-disc space-y-1.5 pl-5 marker:text-primary">{items}</ul>
        ),
      )
    }
    list = null
  }
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = line.match(BULLET)
    if (m) {
      flushPara()
      const ordered = /\d/.test(m[1])
      if (!list || list.ordered !== ordered) {
        flushList()
        list = { ordered, items: [] }
      }
      list.items.push(line.slice(m[0].length).trim())
    } else if (!line.trim()) {
      flushPara()
      flushList()
    } else if (list && /^\s{2,}/.test(line)) {
      // an indented line continues the point above
      list.items[list.items.length - 1] += ` ${line.trim()}`
    } else {
      flushList()
      para.push(line)
    }
  }
  flushPara()
  flushList()
  return <div className="space-y-2 whitespace-pre-line text-[13.5px] leading-[20px] text-slate-800 [overflow-wrap:anywhere]">{blocks}</div>
}

/** A note's body, folded to about 5 lines when long. */
function Folded({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (el) setLong(el.scrollHeight > 128)
  }, [text])
  return (
    <div>
      <div ref={ref} className={cx('relative overflow-hidden', long && !open && 'max-h-[112px]')}>
        <NoteText text={text} />
        {long && !open && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-white/0" />}
      </div>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary-700 hover:underline">
          {open ? 'Show less' : 'Read more'} <ChevronDown size={14} className={cx('transition-transform', open && 'rotate-180')} />
        </button>
      )}
    </div>
  )
}

/** Who reads the note: two pills (Office only · Office + team) with a one-line hint. */
function Audience({ team, onChange }: { team: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="inline-flex rounded-full bg-slate-100 p-[3px]" role="radiogroup" aria-label="Who reads this note">
        <button
          type="button"
          role="radio"
          aria-checked={!team}
          onClick={() => onChange(false)}
          className={cx('inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold', !team ? 'bg-white text-[#0369A1] shadow-[0_1px_3px_rgba(15,23,42,.12)]' : 'text-slate-500 hover:text-slate-700')}
        >
          <Lock size={12} strokeWidth={2.4} /> Office only
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={team}
          onClick={() => onChange(true)}
          className={cx('inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold', team ? 'bg-white text-[#15803D] shadow-[0_1px_3px_rgba(15,23,42,.12)]' : 'text-slate-500 hover:text-slate-700')}
        >
          <Users size={12} strokeWidth={2.4} /> Office + team
        </button>
      </div>
      <div className="mt-1 pl-1 text-[11.5px] leading-4 text-slate-500">{team ? 'The care team sees it in the app under this visit' : 'Coordinators & admins only'}</div>
    </div>
  )
}

export function VisitNotes({ requestId, notes, canAdd }: { requestId: string; notes: VisitNote[]; canAdd: boolean }) {
  const { run, busy } = useAction()
  const [text, setText] = useState('')
  const [team, setTeam] = useState(false)
  const [focus, setFocus] = useState(false)
  const [all, setAll] = useState(false)
  const [edit, setEdit] = useState<{ id: string; text: string; team: boolean } | null>(null)
  const shown = all ? notes : notes.slice(0, SHOW)
  const teamN = notes.filter((n) => n.visibility === 'TEAM').length
  const officeN = notes.length - teamN
  const expanded = focus || !!text

  async function add() {
    const t = text.trim()
    if (!t) return
    const ok = await run(() => api('/notes', { body: { type: 'CLINICAL', text: t, requestId, visibility: team ? 'TEAM' : 'COORDINATOR' } }), team ? 'Note saved · the care team sees it' : 'Note saved · office only')
    if (ok !== undefined) {
      setText('')
      setTeam(false)
    }
  }
  async function save() {
    if (!edit || !edit.text.trim()) return
    const ok = await run(() => api(`/notes/${edit.id}`, { method: 'PATCH', body: { text: edit.text.trim(), visibility: edit.team ? 'TEAM' : 'COORDINATOR' } }), 'Note updated')
    if (ok !== undefined) setEdit(null)
  }
  async function remove(n: VisitNote) {
    if (!window.confirm('Delete this note?')) return
    await run(() => api(`/notes/${n.id}`, { method: 'DELETE' }), 'Note deleted')
  }

  return (
    <section className="overflow-hidden rounded-card bg-white shadow-card ring-1 ring-slate-200/60">
      <div className="flex items-center gap-2.5 border-b border-slate-100 bg-gradient-to-r from-primary-50 to-white px-4 py-3">
        <span className="flex size-8 flex-none items-center justify-center rounded-lg bg-white text-primary-700 shadow-[0_1px_2px_rgba(15,23,42,.08)] ring-1 ring-primary/15">
          <NotebookPen size={16} />
        </span>
        <h3 className="text-[15px] font-bold text-slate-900">Visit notes</h3>
        {notes.length > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-[11.5px] font-bold text-white">{notes.length}</span>}
        {notes.length > 0 && (
          <span className="ml-auto flex items-center gap-2 text-[11.5px] font-semibold text-slate-500">
            {officeN > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[#38BDF8]" /> {officeN} office
              </span>
            )}
            {teamN > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[#22C55E]" /> {teamN} team
              </span>
            )}
          </span>
        )}
      </div>

      {canAdd && (
        <div className="border-b border-slate-100 p-3">
          <div className={cx('rounded-xl bg-slate-50 ring-1 transition', expanded ? 'bg-white ring-primary/40 shadow-[0_0_0_3px_rgba(0,144,202,0.08)]' : 'ring-slate-200 hover:ring-slate-300')}>
            <textarea
              className="block w-full resize-none bg-transparent px-3 py-2.5 text-[13.5px] leading-[20px] text-slate-800 outline-none placeholder:text-slate-400"
              rows={expanded ? 3 : 1}
              maxLength={MAX}
              placeholder="Add a note for this visit…"
              value={text}
              onFocus={() => setFocus(true)}
              onBlur={() => setFocus(false)}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add()
              }}
              aria-label="Add a note for this visit"
            />
            {text.length > MAX - 500 && <div className="px-3 pb-1 text-right text-[11px] text-slate-400">{text.length} / {MAX}</div>}
          </div>
          {expanded && (
            // mouse down here keeps the focus in the note box (the row would otherwise close before the click lands)
            <div className="hc-enter mt-2.5 flex items-start gap-2" onMouseDown={(e) => e.preventDefault()}>
              <Audience team={team} onChange={setTeam} />
              <div className="flex flex-none flex-col items-end gap-1">
                <button type="button" className={btnClass('p', 'sm')} disabled={busy || !text.trim()} onClick={add}>
                  {busy && !edit ? <Loader2 size={14} className="animate-spin" /> : null} Save note
                </button>
                <span className="text-[10.5px] text-slate-400">Ctrl + Enter</span>
              </div>
            </div>
          )}
        </div>
      )}

      {notes.length === 0 ? (
        <div className="flex flex-col items-center px-4 py-6 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-primary-50 text-primary">
            <NotebookPen size={20} />
          </span>
          <div className="mt-2 text-[13.5px] font-semibold text-slate-700">No notes yet</div>
          <div className="text-[12.5px] text-slate-500">{canAdd ? 'Add the first one for this visit.' : 'Notes on this visit will show here.'}</div>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5 p-3">
          {shown.map((n) => (
            <li key={n.id} className={cx('group rounded-xl border border-l-[3px] border-slate-200/80 bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,.04)]', tone(n.visibility).edge)}>
              <div className="flex items-start gap-2.5">
                <Avatar name={n.author.name} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-bold text-slate-900">{n.author.name}</div>
                  <div className="truncate text-[11.5px] text-slate-500">
                    {n.author.designation ? `${n.author.designation} · ` : ''}
                    <span title={dateTime(n.createdAt)}>{ago(n.createdAt)}</span>
                    {n.edited && ' · edited'}
                  </div>
                </div>
                <div className="flex flex-none items-center gap-0.5">
                  {n.mine && edit?.id !== n.id && (
                    <span className="flex items-center gap-0.5 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100">
                      <button type="button" className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit" aria-label="Edit note" onClick={() => setEdit({ id: n.id, text: n.text, team: n.visibility === 'TEAM' })}>
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-[#FEE2E2] hover:text-[#B91C1C]" title="Delete" aria-label="Delete note" onClick={() => remove(n)} disabled={busy}>
                        <Trash2 size={14} />
                      </button>
                    </span>
                  )}
                  <Badge v={n.visibility} />
                </div>
              </div>
              <div className="mt-2">
                {edit?.id === n.id ? (
                  <div>
                    <textarea
                      className="block w-full resize-y rounded-xl bg-white px-3 py-2.5 text-[13.5px] leading-[20px] text-slate-800 outline-none ring-1 ring-primary/40 shadow-[0_0_0_3px_rgba(0,144,202,0.08)]"
                      rows={4}
                      maxLength={MAX}
                      value={edit.text}
                      onChange={(e) => setEdit({ ...edit, text: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
                        if (e.key === 'Escape') setEdit(null)
                      }}
                      aria-label="Edit note"
                      autoFocus
                    />
                    <div className="mt-2.5 flex items-start gap-2">
                      <Audience team={edit.team} onChange={(v) => setEdit({ ...edit, team: v })} />
                      <div className="flex flex-none gap-1.5">
                        <button type="button" className={btnClass('o', 'sm')} onClick={() => setEdit(null)} disabled={busy}>
                          Cancel
                        </button>
                        <button type="button" className={btnClass('p', 'sm')} onClick={save} disabled={busy || !edit.text.trim()}>
                          {busy ? <Loader2 size={14} className="animate-spin" /> : null} Save
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <Folded text={n.text} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {notes.length > SHOW && (
        <div className="px-3 pb-3">
          <button type="button" className="flex h-9 w-full items-center justify-center gap-1 rounded-full bg-slate-50 text-[12.5px] font-semibold text-primary-700 ring-1 ring-slate-200 hover:bg-primary-50" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${notes.length} notes`} <ChevronDown size={14} className={cx('transition-transform', all && 'rotate-180')} />
          </button>
        </div>
      )}
    </section>
  )
}
