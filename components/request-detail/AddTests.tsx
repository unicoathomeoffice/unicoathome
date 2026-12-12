'use client'
// "Add test" during the visit (web request page + phone app): search H360 or type a test, see at once which tube it
// needs, save. Tests are appended (POST /requests/:id/add-tests) — never replacing the list — and the answer says
// which tubes to draw now. On the phone it also works without signal (queued; the tube preview is worked out here).
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FlaskConical, Loader2, Plus } from 'lucide-react'
import { Drawer, Sheet, useToast } from '@/components/client'
import { H360TestPicker } from '@/components/client/H360TestPicker'
import { sendOrQueue } from '@/components/field/live'
import { TubeIcon } from '@/components/tubes/TubeRack'
import { btnClass } from '@/components/ui'
import { cx } from '@/lib/format'
import type { TestItem } from '@/lib/schemas'
import { tubesFor, type Tube, type TubeConfig } from '@/lib/tubes'

type T = { name: string; code?: string; dept?: string }
type Change = { key: string; name: string; cap: string; shape: Tube['shape']; band?: string; isNew: boolean; extra: boolean; tests: string[] }

/** the tubes the new tests need, compared with what the visit already needs */
function preview(current: T[], add: T[], cfg: TubeConfig): Change[] {
  const before = tubesFor(current, cfg).needs
  const lower = new Set(current.map((t) => t.name.toLowerCase()))
  const fresh = add.filter((t) => !lower.has(t.name.toLowerCase()))
  return tubesFor([...current, ...fresh], cfg)
    .needs.map((n) => {
      const was = before.find((x) => x.tube.key === n.tube.key)
      return { key: n.tube.key, name: n.tube.name, cap: n.tube.cap, shape: n.tube.shape, band: n.tube.band, isNew: !was, extra: !!was && n.count > was.count, tests: n.tests.filter((t) => !was?.tests.includes(t)) }
    })
    .filter((c) => c.tests.length || c.isNew || c.extra)
}

function TubeLines({ changes, unknown }: { changes: Change[]; unknown: string[] }) {
  if (!changes.length && !unknown.length) return <div className="text-[13px] text-slate-500">No blood tube or container needed for these.</div>
  return (
    <div className="flex flex-col gap-1.5">
      {changes.map((c) => (
        <div key={c.key} className={cx('flex items-center gap-3 rounded-lg px-3 py-2 ring-1', c.isNew || c.extra ? 'bg-[#FFFBEB] ring-[#FDE68A]' : 'bg-slate-50 ring-slate-200')}>
          <span className="flex h-[44px] w-[28px] flex-none items-end justify-center">
            <TubeIcon tube={c} h={42} />
          </span>
          <span className="min-w-0 flex-1 text-[13px] leading-snug">
            <b className="text-slate-800">{c.name}</b>
            <span className={cx('ml-1.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold', c.isNew || c.extra ? 'bg-[#F59E0B] text-white' : 'bg-slate-200 text-slate-600')}>{c.isNew ? 'Draw 1 more tube' : c.extra ? 'One more of this tube' : 'Same tube as before'}</span>
            <span className="block text-slate-600">{c.tests.join(', ')}</span>
          </span>
        </div>
      ))}
      {unknown.length > 0 && <div className="rounded-lg bg-[#FEF3C7] px-3 py-2 text-[12.5px] text-[#92400E]">Ask the lab which tube: {unknown.join(', ')}</div>}
    </div>
  )
}

export function AddTests({
  requestId,
  current,
  cfg,
  uhid,
  category,
  phone = false,
  label = 'Add test',
  className,
}: {
  requestId: string
  /** the visit's tests now (visitTests) */
  current: T[]
  /** tube config (Settings → Sample tubes) for the preview */
  cfg: TubeConfig
  uhid?: string
  category?: string
  /** phone app: a bottom sheet, big buttons, works offline */
  phone?: boolean
  label?: string
  className?: string
}) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<TestItem[]>([])
  const [names, setNames] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ added: string[]; tubes: Change[]; queued: boolean } | null>(null)
  const add: T[] = useMemo(() => [...items.map((i) => ({ name: i.name, code: i.code || undefined, dept: i.dept })), ...names.map((name) => ({ name }))], [items, names])
  const changes = useMemo(() => preview(current, add, cfg), [current, add, cfg])
  const unknown = useMemo(() => {
    const u = new Set(tubesFor(current, cfg).unknown)
    return tubesFor([...current, ...add], cfg).unknown.filter((x) => !u.has(x))
  }, [current, add, cfg])

  function reset() {
    setItems([])
    setNames([])
    setDone(null)
  }
  async function save() {
    if (!add.length) return
    setBusy(true)
    try {
      const r = await sendOrQueue<{ result: { added: string[]; tubes: Change[] } }>(`/requests/${requestId}/add-tests`, { items, names }, { label: `${add.length} test${add.length === 1 ? '' : 's'} added` })
      // offline: queued; the tubes shown are the ones worked out here
      setDone(r.queued ? { added: add.map((a) => a.name), tubes: changes, queued: true } : { added: r.data?.result.added ?? [], tubes: (r.data?.result.tubes as Change[]) ?? changes, queued: false })
      toast(r.queued ? 'Saved on the phone — sends when there is signal' : `${add.length} test${add.length === 1 ? '' : 's'} added`, 'ok')
      router.refresh()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }

  const body = done ? (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg bg-[#F0FDF4] px-3 py-2.5 text-[13.5px] text-[#166534] ring-1 ring-[#BBF7D0]">
        <b>Added:</b> {done.added.join(', ')}
        {done.queued ? ' · saved on the phone, sends with signal' : ' · the coordinator and front desk are told to bill them in H360'}
      </div>
      <div className="text-[12px] font-semibold uppercase tracking-[.06em] text-slate-500">Draw now</div>
      <TubeLines changes={done.tubes} unknown={[]} />
    </div>
  ) : (
    <div className="flex flex-col gap-3">
      <H360TestPicker compact={!phone} value={items} onChange={setItems} plain={names} onPlainChange={setNames} uhid={uhid} patientType={category} corporate={/corporate/i.test(category ?? '')} />
      {add.length > 0 && (
        <>
          <div className="text-[12px] font-semibold uppercase tracking-[.06em] text-slate-500">Tubes for these tests</div>
          <TubeLines changes={changes} unknown={unknown} />
        </>
      )}
    </div>
  )
  const footer = done ? (
    <div className="flex w-full gap-2">
      <button type="button" className={btnClass('o', phone ? 'lg' : 'md', 'flex-1')} onClick={reset}>
        <Plus size={16} /> Add more
      </button>
      <button type="button" className={btnClass('p', phone ? 'lg' : 'md', 'flex-1')} onClick={() => (setOpen(false), reset())}>
        Done
      </button>
    </div>
  ) : (
    <button type="button" disabled={busy || !add.length} className={btnClass('p', phone ? 'lg' : 'md', phone ? 'w-full' : 'ml-auto')} onClick={save}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : <FlaskConical size={16} />} {add.length ? `Add ${add.length} test${add.length === 1 ? '' : 's'}` : 'Pick or type a test'}
    </button>
  )
  const title = 'Add a test to this visit'
  const sub = 'Search H360 or type the name — see which tube to draw'
  return (
    <>
      <button type="button" onClick={() => (reset(), setOpen(true))} className={className ?? 'inline-flex items-center gap-1 text-[13px] font-semibold text-primary-700 hover:underline'}>
        <Plus size={14} /> {label}
      </button>
      {phone ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={title} sub={sub} footer={footer}>
          {body}
        </Sheet>
      ) : (
        <Drawer open={open} onClose={() => setOpen(false)} title={title} sub={sub} footer={footer} width={560}>
          {body}
        </Drawer>
      )}
    </>
  )
}
