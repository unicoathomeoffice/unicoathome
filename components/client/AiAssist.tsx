'use client'
// AI writing help on text boxes. A small ✨ button on the box opens the actions (improve, spelling, shorter, tone,
// WhatsApp, chief complaint, remarks, Banglish → English, translate for the patient, check, custom…). AI runs ONLY when
// a person presses an action; the answer shows in a panel and changes nothing until Replace / Insert below. Repeats
// within the session and learned answers are free. Shown only to people with the 'ai.use' permission (Settings → Roles).
import { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { Check, CornerDownLeft, Loader2, RotateCcw, Sparkles, ThumbsDown, ThumbsUp, Undo2, X } from 'lucide-react'
import { api } from './api'
import { actionsFor, aiAction, estimateUsd, isLabelledSheet, SHEET_OFF, type AiAction, type AiContext } from '@/lib/ai/actions'
import { cx } from '@/lib/format'
import { changeCount, wordDiff } from './wordDiff'

type AiCfg = { enabled: boolean; prices: { input: number; output: number }; bdtPerUsd: number; off: string[]; canManage?: boolean }
const AiCtx = createContext<AiCfg>({ enabled: false, prices: { input: 0.28, output: 0.42 }, bdtPerUsd: 120, off: [] })
/** layouts: whether this person may use AI and the prices for the estimate */
export function AiProvider({ value, children }: { value: AiCfg; children: ReactNode }) {
  return <AiCtx.Provider value={value}>{children}</AiCtx.Provider>
}
export const useAiCfg = () => useContext(AiCtx)

/** unchanged: nothing to change (shown as "already well written", no Replace) · cut: the answer hit its length cap */
type Result = { callId?: string; text: string; source: 'ai' | 'memory' | 'dictionary' | 'session'; costUsd: number; action: AiAction; input: string; instruction?: string; unchanged?: boolean; cut?: boolean }

const SESSION_KEY = 'hc:ai:recent'
const hashOf = (s: string) => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return String(h >>> 0)
}
function readRecent(): { k: string; text: string; label: string; at: number }[] {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || '[]')
  } catch {
    return []
  }
}
function remember(k: string, text: string, label: string) {
  try {
    const list = [{ k, text, label, at: Date.now() }, ...readRecent().filter((x) => x.k !== k)].slice(0, 20)
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(list))
  } catch {
    /* private window */
  }
}
const money = (usd: number, rate: number) => (usd <= 0 ? 'free' : usd * rate < 0.01 ? '< ৳0.01' : `≈ ৳${(usd * rate).toFixed(2)}`)

/** set a React-controlled field's value as if typed (works for controlled and uncontrolled boxes) */
function setNative(el: HTMLTextAreaElement | HTMLInputElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** The menu + result panel for any text source. `get` / `put` read and write the text. */
export function useAiAssist({ get, put, context = 'general', requestId, patientId }: { get: () => string; put: (text: string) => void; context?: AiContext; requestId?: string; patientId?: string }) {
  const cfg = useAiCfg()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [res, setRes] = useState<Result | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [undo, setUndo] = useState<string | null>(null)
  const [confirmAct, setConfirmAct] = useState<{ act: AiAction; est: number } | null>(null)
  const [instr, setInstr] = useState('')
  const [chips, setChips] = useState<string[] | null>(null)
  const all = useMemo(() => actionsFor(context, cfg.off), [context, cfg.off])
  // a message of labelled lines (*Patient:* …): actions that only copy it back are hidden
  const sheet = open && isLabelledSheet(get())
  const actions = sheet ? all.filter((x) => !SHEET_OFF.includes(x.id)) : all
  // the answer with what changed marked (added words green, removed struck through)
  const diff = useMemo(() => (res && !res.unchanged && res.action.rewrite ? wordDiff(res.input, res.text) : null), [res])
  const changes = diff ? changeCount(diff) : 0
  // the server says so, or the answer has not one real change in it
  const noChange = !!res && (!!res.unchanged || (diff != null && changes === 0))
  const [showDiff, setShowDiff] = useState(true)

  useEffect(() => {
    if (!open || chips) return
    api<{ items: string[] }>(`/ai/suggest?context=${context}${requestId ? `&requestId=${requestId}` : ''}`)
      .then((r) => setChips(r.items))
      .catch(() => setChips([]))
  }, [open, chips, context, requestId])

  async function run(act: AiAction, opts: { fresh?: boolean; confirmed?: boolean } = {}) {
    const text = get()
    if (act.id === 'custom' && !instr.trim()) return setErr('Write what the AI should do')
    if (!text.trim() && act.id !== 'template') return setErr('Write something in the box first')
    const k = hashOf(`${act.id}|${instr}|${text}`)
    // the same press on the same text this session: the earlier answer, free
    if (!opts.fresh) {
      const hit = readRecent().find((x) => x.k === k)
      if (hit) {
        setRes({ text: hit.text, source: 'session', costUsd: 0, action: act, input: text, instruction: instr, unchanged: !!act.rewrite && hit.text === text })
        setOpen(false)
        return
      }
    }
    // a big text: show the estimate first, the call starts on the second press
    if (!opts.confirmed && text.length > 1500) {
      setConfirmAct({ act, est: estimateUsd(act, text.length, cfg.prices) })
      return
    }
    setConfirmAct(null)
    setBusy(act.id)
    setErr(null)
    try {
      const r = await api<{ callId: string; text: string; source: 'ai' | 'memory' | 'dictionary'; costUsd: number; unchanged?: boolean; cut?: boolean }>('/ai/write', {
        body: { action: act.id, text, instruction: instr || undefined, context, requestId, patientId, fresh: opts.fresh },
      })
      setRes({ ...r, action: act, input: text, instruction: instr })
      remember(k, r.text, act.label)
      setOpen(false)
      window.dispatchEvent(new Event('ai:used'))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(null)
    }
  }
  const feedback = (outcome: string, output?: string) => {
    if (!res?.callId) return
    api('/ai/feedback', { body: { callId: res.callId, outcome, input: res.input, output } }).catch(() => {})
  }
  function apply(mode: 'replace' | 'insert') {
    if (!res) return
    const before = get()
    let out = res.text
    if (res.action.id === 'check' && out.includes('---')) out = out.split('---').slice(1).join('---').trim()
    const now = mode === 'replace' ? out : `${before.trimEnd()}${before.trim() ? '\n\n' : ''}${out}`
    put(now)
    setUndo(before)
    feedback('accepted', out)
    // if the person then edits the AI's words, the edited version is what the AI learns (on leaving the box)
    applied.current = res.callId ? { callId: res.callId, input: res.input, text: now } : null
    setRes(null)
  }
  const applied = useRef<{ callId: string; input: string; text: string } | null>(null)
  /** the box was left: an edit of the AI's words since Replace → 'edited' with the final text (the learning signal) */
  function noteFinal(value: string) {
    const a = applied.current
    if (!a || value.trim() === a.text.trim()) return
    applied.current = null
    api('/ai/feedback', { body: { callId: a.callId, outcome: 'edited', input: a.input, output: value } }).catch(() => {})
  }

  const button = cfg.enabled ? (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => setOpen((o) => !o)}
      title="AI writing help (Ctrl+J)"
      aria-label="AI writing help"
      className={cx('inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-bold transition', open ? 'bg-[#7C3AED] text-white' : 'bg-[#F5F3FF] text-[#6D28D9] hover:bg-[#EDE9FE]')}
    >
      {busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} AI
    </button>
  ) : null

  const groups: [AiAction['group'], string][] = [
    ['fix', 'Fix'],
    ['clinical', 'Clinical'],
    ['shape', 'Shape'],
    ['tone', 'Tone'],
    ['language', 'Language'],
    ['tools', 'More'],
  ]
  const recent = open ? readRecent().slice(0, 5) : []
  const panel = cfg.enabled ? (
    <>
      {open && (
        <div className="relative z-30 mt-1.5 rounded-xl bg-white p-2.5 text-left shadow-[0_12px_32px_rgba(15,23,42,.18)] ring-1 ring-slate-200">
          <div className="mb-2 flex items-center gap-1.5 px-1 text-[11.5px] font-bold uppercase tracking-wide text-[#6D28D9]">
            <Sparkles size={13} /> AI writing help
            <span className="ml-auto font-medium normal-case tracking-normal text-slate-400">runs only when you press · patient names hidden</span>
            <button type="button" onClick={() => setOpen(false)} className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100" aria-label="Close">
              <X size={14} />
            </button>
          </div>
          {sheet && <div className="mb-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11.5px] text-slate-500">A message of labelled lines — only the actions that can improve it are shown.</div>}
          {chips && chips.length > 0 && (
            <div className="mb-2">
              <div className="px-1 text-[10.5px] font-semibold uppercase text-slate-400">Common here · free</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {chips.map((c) => (
                  <button key={c} type="button" onClick={() => { put(get().trim() ? `${get().trimEnd()}\n${c}` : c); setOpen(false) }} className="max-w-full truncate rounded-full bg-slate-100 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-200" title={c}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid max-h-[300px] gap-x-2 overflow-y-auto sm:grid-cols-2">
            {groups.map(([g, gl]) => {
              const list = actions.filter((x) => x.group === g && x.id !== 'custom')
              if (!list.length) return null
              return (
                <div key={g} className="mb-1">
                  <div className="px-1 pt-1 text-[10.5px] font-semibold uppercase text-slate-400">{gl}</div>
                  {list.map((x) => (
                    <button key={x.id} type="button" disabled={!!busy} onClick={() => run(x)} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[#F5F3FF] disabled:opacity-50">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold text-slate-800">{x.label}</span>
                        <span className="block truncate text-[11px] text-slate-500">{x.sub}</span>
                      </span>
                      {busy === x.id && <Loader2 size={14} className="mt-1 animate-spin text-[#7C3AED]" />}
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
          {!cfg.off.includes('custom') && (
            <div className="mt-1.5 flex gap-1.5 border-t border-slate-100 pt-2">
              <input
                className="hc-input h-9 flex-1 text-[13px]"
                value={instr}
                onChange={(e) => setInstr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    run(aiAction('custom')!)
                  }
                }}
                placeholder={context === 'template' ? 'Describe the message (e.g. reminder the evening before the visit)' : 'Or tell it what to do… (e.g. make it a reminder for tomorrow)'}
              />
              <button type="button" disabled={!!busy || !instr.trim()} onClick={() => run(aiAction(context === 'template' && !get().trim() ? 'template' : 'custom')!)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#7C3AED] px-3 text-[12.5px] font-semibold text-white disabled:opacity-50">
                {busy === 'custom' || busy === 'template' ? <Loader2 size={14} className="animate-spin" /> : <CornerDownLeft size={14} />} Go
              </button>
            </div>
          )}
          {recent.length > 0 && (
            <div className="mt-2 border-t border-slate-100 pt-1.5">
              <div className="px-1 text-[10.5px] font-semibold uppercase text-slate-400">My recent results · this session</div>
              {recent.map((x) => (
                <button key={x.k} type="button" onClick={() => { setRes({ text: x.text, source: 'session', costUsd: 0, action: aiAction('improve')!, input: get() }); setOpen(false) }} className="block w-full truncate rounded px-2 py-1 text-left text-[12px] text-slate-600 hover:bg-slate-50" title={x.text}>
                  <b className="font-semibold text-slate-700">{x.label}:</b> {x.text}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {confirmAct && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg bg-[#F5F3FF] px-3 py-2 text-[12.5px] text-[#5B21B6] ring-1 ring-[#DDD6FE]">
          <Sparkles size={14} /> {confirmAct.act.label} on a long text costs {money(confirmAct.est, cfg.bdtPerUsd)}.
          <button type="button" onClick={() => run(confirmAct.act, { confirmed: true })} className="rounded-md bg-[#7C3AED] px-2.5 py-1 font-semibold text-white">
            Go ahead
          </button>
          <button type="button" onClick={() => setConfirmAct(null)} className="font-semibold">
            Cancel
          </button>
        </div>
      )}
      {err && (
        <div className="mt-1.5 flex items-start gap-2 rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#B91C1C] ring-1 ring-[#FECACA]">
          <span className="flex-1">{err}</span>
          <button type="button" onClick={() => setErr(null)} aria-label="Close">
            <X size={14} />
          </button>
        </div>
      )}
      {res && (
        <div className="mt-1.5 rounded-xl bg-[#FAF5FF] p-2.5 ring-1 ring-[#E9D5FF]">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#6D28D9]">
            <Sparkles size={13} /> {res.action.label}
            <span className={cx('rounded-full px-1.5 py-0.5 text-[10.5px] font-bold', res.source === 'ai' ? 'bg-white text-slate-500 ring-1 ring-slate-200' : 'bg-[#DCFCE7] text-[#15803D]')}>
              {res.source === 'memory' ? 'From memory · free' : res.source === 'dictionary' ? 'Learned words · free' : res.source === 'session' ? 'This session · free' : money(res.costUsd, cfg.bdtPerUsd)}
            </span>
            <button type="button" onClick={() => { feedback('cancelled'); setRes(null) }} className="ml-auto flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white" aria-label="Close">
              <X size={14} />
            </button>
          </div>
          {noChange ? (
            // nothing to change: no copy of the same text, no Replace — offer a different action instead
            <div className="rounded-lg bg-[#F0FDF4] px-3 py-2.5 text-[13px] text-[#166534] ring-1 ring-[#BBF7D0]">
              <div className="flex items-center gap-1.5 font-semibold">
                <Check size={14} /> {res.action.id === 'spelling' ? 'No spelling mistakes found' : 'Already well written — nothing to change'}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px]">
                <span className="text-[#166534]/80">Try instead:</span>
                {(['shorter', 'whatsapp', 'polite', 'bullets'] as const)
                  .filter((id) => id !== res.action.id)
                  .slice(0, 3)
                  .map((id) => aiAction(id)!)
                  .map((a) => (
                    <button key={a.id} type="button" disabled={!!busy} onClick={() => run(a)} className="rounded-full bg-white px-2.5 py-1 font-semibold text-[#6D28D9] ring-1 ring-[#DDD6FE] hover:bg-[#F5F3FF] disabled:opacity-50">
                      {busy === a.id ? <Loader2 size={12} className="inline animate-spin" /> : null} {a.label}
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            <>
              {diff && (
                <div className="mb-1 flex items-center gap-2 text-[11.5px] text-slate-500">
                  <span className="font-semibold text-slate-600">
                    {changes} change{changes === 1 ? '' : 's'}
                  </span>
                  <button type="button" onClick={() => setShowDiff((x) => !x)} className="font-semibold text-[#6D28D9] hover:underline">
                    {showDiff ? 'Show clean text' : 'Show changes'}
                  </button>
                </div>
              )}
              <div className="max-h-[260px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-white px-3 py-2 text-[13px] leading-[19px] text-slate-800 ring-1 ring-[#E9D5FF]">
                {diff && showDiff
                  ? diff.map((p, i) =>
                      p.k === 'same' ? (
                        <span key={i}>{p.t}</span>
                      ) : p.k === 'add' ? (
                        <span key={i} className="rounded-sm bg-[#DCFCE7] text-[#166534]">
                          {p.t}
                        </span>
                      ) : (
                        <span key={i} className="text-[#B91C1C] line-through decoration-[#B91C1C]/60 opacity-70">
                          {p.t}
                        </span>
                      ),
                    )
                  : res.text}
              </div>
            </>
          )}
          {res.cut && !noChange && <div className="mt-1.5 rounded-lg bg-[#FFFBEB] px-2.5 py-1.5 text-[12px] font-semibold text-[#92400E] ring-1 ring-[#FDE68A]">The answer was cut short — check the end, or Try again.</div>}
          {!noChange && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => apply('replace')} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#7C3AED] px-3 text-[12.5px] font-semibold text-white">
              <Check size={14} /> Replace
            </button>
            <button type="button" onClick={() => apply('insert')} className="h-8 rounded-lg px-3 text-[12.5px] font-semibold text-[#6D28D9] ring-1 ring-[#DDD6FE] hover:bg-white">
              Insert below
            </button>
            <button type="button" disabled={!!busy} onClick={() => { feedback('retried'); run(res.action, { fresh: true, confirmed: true }) }} className="inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[12.5px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-white disabled:opacity-50" title={res.source === 'ai' ? 'A new answer (a new AI press)' : 'Ask the AI instead of the free answer'}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} {res.source === 'ai' ? 'Try again' : 'Ask AI instead'}
            </button>
            <span className="ml-auto flex gap-0.5">
              <button type="button" onClick={() => feedback('liked')} className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-[#15803D]" title="Good answer">
                <ThumbsUp size={14} />
              </button>
              <button type="button" onClick={() => feedback('disliked')} className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-[#B91C1C]" title="Not good">
                <ThumbsDown size={14} />
              </button>
            </span>
          </div>
          )}
        </div>
      )}
      {undo != null && !res && (
        <button type="button" onClick={() => { put(undo); setUndo(null) }} className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-[#6D28D9] hover:underline">
          <Undo2 size={13} /> Undo AI change
        </button>
      )}
    </>
  ) : null

  return { button, panel, open: () => setOpen(true), enabled: cfg.enabled, noteFinal }
}

/** the box's own flex sizing (flex-1, self-*, basis-*…) moves to the wrapper, so the box still fills its row */
const LAYOUT_RX = /^(flex-1|flex-auto|flex-none|grow|grow-0|shrink-0|self-.+|basis-.+|order-.+|col-span-.+|row-span-.+)$/
function wrapClass(className?: string) {
  const lay = String(className ?? '').split(/\s+/).filter((c) => LAYOUT_RX.test(c))
  return cx('relative min-w-0', lay.length ? lay.join(' ') : 'w-full')
}

type AiProps = { aiContext?: AiContext; aiRequestId?: string; aiPatientId?: string }

/** A textarea with the AI button (top-right). Same props as <textarea>. */
export const AiTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & AiProps>(function AiTextarea({ aiContext, aiRequestId, aiPatientId, className, onKeyDown, onBlur, ...props }, ref) {
  const el = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => el.current as HTMLTextAreaElement)
  const put = (t: string) => {
    const x = el.current
    if (!x) return
    setNative(x, t)
    // boxes that save when you leave them (field notes) save the AI text too
    x.focus()
    requestAnimationFrame(() => x.blur())
  }
  const ai = useAiAssist({ get: () => el.current?.value ?? '', put, context: aiContext ?? 'general', requestId: aiRequestId, patientId: aiPatientId })
  if (!ai.enabled) return <textarea ref={el} className={className} onKeyDown={onKeyDown} onBlur={onBlur} {...props} />
  return (
    <div className={wrapClass(className)}>
      <textarea
        ref={el}
        className={cx(className, 'w-full pr-14')}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
            e.preventDefault()
            ai.open()
          }
          onKeyDown?.(e)
        }}
        onBlur={(e) => {
          ai.noteFinal(e.currentTarget.value)
          onBlur?.(e)
        }}
        {...props}
      />
      {!props.disabled && !props.readOnly && <div className={cx('absolute right-1.5 z-10', Number(props.rows) === 1 ? 'top-1/2 -translate-y-1/2' : 'top-1.5')}>{ai.button}</div>}
      {ai.panel}
    </div>
  )
})

/** A one-line input with the AI button (inside, right). Same props as <input>. */
export const AiInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & AiProps>(function AiInput({ aiContext, aiRequestId, aiPatientId, className, onKeyDown, ...props }, ref) {
  const el = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => el.current as HTMLInputElement)
  const ai = useAiAssist({ get: () => el.current?.value ?? '', put: (t) => el.current && setNative(el.current, t.replace(/\s*\n+\s*/g, ' ').trim()), context: aiContext ?? 'general', requestId: aiRequestId, patientId: aiPatientId })
  if (!ai.enabled) return <input ref={el} className={className} onKeyDown={onKeyDown} {...props} />
  return (
    <div className={wrapClass(className)}>
      <input
        ref={el}
        className={cx(className, 'w-full pr-14')}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
            e.preventDefault()
            ai.open()
          }
          onKeyDown?.(e)
        }}
        {...props}
      />
      {!props.disabled && !props.readOnly && <div className="absolute right-1.5 top-1/2 z-10 -translate-y-1/2">{ai.button}</div>}
      {ai.panel}
    </div>
  )
})
