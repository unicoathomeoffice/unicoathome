'use client'
// Visit notes on the request page: the office writes a note on this visit ("family wants a female nurse", "bill paid
// tomorrow") and picks who reads it — Office only (coordinators & admins) or Office + care team (shown in the app
// under this visit's Notes). Team notes written in the app show here too. Backed by lib/services/notes.ts.
import { useState } from 'react'
import { Loader2, Lock, NotebookPen, Pencil, Trash2, Users } from 'lucide-react'
import { api, useAction, Toggle } from '@/components/client'
import { Avatar, btnClass } from '@/components/ui'
import { ago, cx } from '@/lib/format'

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

function Badge({ v }: { v: string }) {
  return v === 'TEAM' ? (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#DCFCE7] px-1.5 py-px text-[10.5px] font-bold text-[#15803D]" title="The care team sees it in the app">
      <Users size={10} strokeWidth={2.6} /> Team
    </span>
  ) : v === 'PRIVATE' ? (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-1.5 py-px text-[10.5px] font-bold text-slate-600" title="Only the author sees it">
      <Lock size={10} strokeWidth={2.6} /> Only me
    </span>
  ) : (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E0F2FE] px-1.5 py-px text-[10.5px] font-bold text-[#0369A1]" title="Coordinators and admins only">
      <Lock size={10} strokeWidth={2.6} /> Office
    </span>
  )
}

export function VisitNotes({ requestId, notes, canAdd }: { requestId: string; notes: VisitNote[]; canAdd: boolean }) {
  const { run, busy } = useAction()
  const [text, setText] = useState('')
  const [team, setTeam] = useState(false)
  const [all, setAll] = useState(false)
  const [edit, setEdit] = useState<{ id: string; text: string; team: boolean } | null>(null)
  const shown = all ? notes : notes.slice(0, SHOW)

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
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <NotebookPen size={17} className="text-primary-700" />
        <h3 className="text-[15px] font-bold">Visit notes{notes.length ? ` · ${notes.length}` : ''}</h3>
      </div>
      {canAdd && (
        <div className="border-b border-slate-100 p-3">
          <textarea
            className="hc-input min-h-[64px] resize-y py-2 text-[13.5px]"
            rows={2}
            maxLength={4000}
            placeholder="Add a note for this visit…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add()
            }}
            aria-label="Add a note for this visit"
          />
          <div className="mt-2 flex items-center gap-2">
            <Toggle on={team} onChange={setTeam} label="Show to the care team in the app" />
            <span className="min-w-0 flex-1 text-[12px] leading-4 text-slate-600">{team ? 'Office + care team (in the app)' : 'Office only'}</span>
            <button type="button" className={btnClass('p', 'sm')} disabled={busy || !text.trim()} onClick={add}>
              {busy && !edit ? <Loader2 size={14} className="animate-spin" /> : null} Save
            </button>
          </div>
        </div>
      )}
      {notes.length === 0 ? (
        <div className="px-4 py-4 text-[13px] text-slate-400">No notes on this visit yet.</div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((n) => (
            <li key={n.id} className="flex gap-2.5 px-4 py-3">
              <Avatar name={n.author.name} size={28} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-slate-500">
                  <span className="font-semibold text-slate-800">{n.author.name}</span>
                  <span>· {ago(n.createdAt)}</span>
                  {n.edited && <span>· edited</span>}
                  <Badge v={n.visibility} />
                </div>
                {edit?.id === n.id ? (
                  <div className="mt-1.5">
                    <textarea className="hc-input min-h-[60px] resize-y py-2 text-[13.5px]" rows={2} maxLength={4000} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} aria-label="Edit note" autoFocus />
                    <div className="mt-2 flex items-center gap-2">
                      <Toggle on={edit.team} onChange={(v) => setEdit({ ...edit, team: v })} label="Show to the care team in the app" />
                      <span className="min-w-0 flex-1 text-[12px] text-slate-600">{edit.team ? 'Office + care team' : 'Office only'}</span>
                      <button type="button" className={btnClass('o', 'sm')} onClick={() => setEdit(null)} disabled={busy}>
                        Cancel
                      </button>
                      <button type="button" className={btnClass('p', 'sm')} onClick={save} disabled={busy || !edit.text.trim()}>
                        {busy ? <Loader2 size={14} className="animate-spin" /> : null} Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-0.5 whitespace-pre-line break-words text-[13.5px] leading-[19px] text-slate-800">{n.text}</div>
                )}
              </div>
              {n.mine && edit?.id !== n.id && (
                <div className="flex flex-none items-start gap-0.5">
                  <button type="button" className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit" aria-label="Edit note" onClick={() => setEdit({ id: n.id, text: n.text, team: n.visibility === 'TEAM' })}>
                    <Pencil size={14} />
                  </button>
                  <button type="button" className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-[#FEE2E2] hover:text-[#B91C1C]" title="Delete" aria-label="Delete note" onClick={() => remove(n)} disabled={busy}>
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {notes.length > SHOW && (
        <button type="button" className={cx('w-full border-t border-slate-100 py-2 text-[12.5px] font-semibold text-primary-700 hover:bg-slate-50')} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${notes.length} notes`}
        </button>
      )}
    </section>
  )
}
