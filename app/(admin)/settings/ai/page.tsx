import { redirect } from 'next/navigation'
import { requireWebUser } from '@/lib/auth'
import { getSettings } from '@/lib/settings'
import { canOpenSettings } from '@/lib/constants'
import { aiReport } from '@/lib/ai/usage'
import { aiKeyInfo, aiKeySet } from '@/lib/ai/deepseek'
import { AI_ACTIONS } from '@/lib/ai/actions'
import { AdminPage } from '@/components/admin/AdminPage'
import { Bars, Card, CardHeader, Tag } from '@/components/ui'
import { AiSettingsForm, AiKeyCard, AiLearned, WebSearchKeyCard } from '@/components/admin-settings/AiClient'
import { webKeyInfo, webSearchesThisMonth } from '@/lib/websearch'
import { cx } from '@/lib/format'

export const metadata = { title: 'AI writing help · Unico HomeCare' }

const usd = (n: number) => (n === 0 ? '$0' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`)
const tok = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
const when = (d: Date | string) => new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const label = (id: string) => AI_ACTIONS.find((a) => a.id === id)?.label ?? id

/** Settings → AI: DeepSeek writing help — status, spend against the budget, where the money goes, limits, learning. */
export default async function AiSettingsPage() {
  const user = await requireWebUser()
  if (!canOpenSettings(user)) redirect('/dashboard?denied=1')
  const s = await getSettings()
  const [r, keySet, keyInfo, webInfo, webMonth] = await Promise.all([aiReport(30), aiKeySet(), aiKeyInfo(), webKeyInfo(), webSearchesThisMonth()])
  const rate = s.ai.bdtPerUsd
  // taka first, dollars beside
  const tk = (n: number) => `৳${(n * rate).toFixed(n * rate < 10 ? 2 : 0)}`
  const dailyUsd = s.ai.dailyUsd > 0 ? s.ai.dailyUsd : s.ai.monthlyUsd / 15
  const monthPct = s.ai.monthlyUsd > 0 ? Math.min(100, (r.month.usd / s.ai.monthlyUsd) * 100) : 0
  const freeShare = r.month.calls ? Math.round(((r.month.calls - r.month.aiCalls) / r.month.calls) * 100) : 0
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }))
  const series = days.map((d) => r.series.find((x: any) => x._id === d)?.usd ?? 0)
  const status = !keySet ? (['Not set up · add the API key', 'red'] as const) : !s.ai.enabled ? (['Switched off', 'slate'] as const) : monthPct >= 100 ? (['Monthly budget used', 'red'] as const) : monthPct >= s.ai.economyAtPct || s.ai.economy ? (['Economy mode', 'amber'] as const) : (['On', 'green'] as const)

  return (
    <AdminPage title="AI writing help" crumbs="Settings">
      <div className="mb-4 rounded-lg bg-[#F5F3FF] px-4 py-3 text-[13px] text-[#5B21B6] ring-1 ring-[#DDD6FE]">
        DeepSeek helps write in every text box (✨ AI button) — improve, fix spelling, shorten, tone, WhatsApp style, chief complaint, remarks, Banglish → English, translate for the patient, check before sending, visit summary, handover note, reply suggestions. <b>It runs only when someone presses an AI button</b>, nothing changes until they press Replace, patient names and numbers are hidden from DeepSeek, and answers people accept are remembered so the same request is free next time. Who may use it: Settings → Roles → &ldquo;AI writing help&rdquo;.
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader title="Spend" sub={`In taka (৳ ${rate} = US$ 1) · US$ beside`} right={<Tag tone={status[1]}>{status[0]}</Tag>} />
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ['Today', r.today, dailyUsd],
                  ['This month', r.month, s.ai.monthlyUsd],
                  ['All time', r.all, 0],
                ] as const
              ).map(([k, x, lim]) => (
                <div key={k} className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[12px] font-semibold uppercase text-slate-500">{k}</div>
                  <div className="mt-1 text-[22px] font-bold">{tk(x.usd)}</div>
                  <div className="text-[12px] text-slate-500">
                    {usd(x.usd)} · {x.calls} presses · {tok(x.tokIn + x.tokOut)} tokens
                  </div>
                  {lim > 0 && (
                    <>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div className={cx('h-full rounded-full', x.usd >= lim ? 'bg-[#DC2626]' : x.usd >= lim * 0.8 ? 'bg-[#F59E0B]' : 'bg-[#7C3AED]')} style={{ width: `${Math.min(100, (x.usd / lim) * 100)}%` }} />
                      </div>
                      <div className="mt-1 text-[11.5px] text-slate-500">of {tk(lim)} limit ({usd(lim)})</div>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-2 text-[12.5px] text-slate-600 sm:grid-cols-3">
              <div>
                Free from learning this month: <b>{freeShare}%</b> of presses
              </div>
              <div>
                Saved by learned answers: <b>{tk(r.month.saved)}</b>
              </div>
              <div>
                Errors: <b>{r.errors}</b> · average answer <b>{(r.avgMs / 1000).toFixed(1)} s</b>
              </div>
            </div>
            <div className="mt-4">
              <Bars values={series.map((v) => Number((v * rate).toFixed(2)))} labels={days.map((d) => d.slice(8))} height={130} color="#7C3AED" unit="৳" />
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="By action · this month" sub="Accepted = Replace / Insert / Copy pressed" />
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase text-slate-500">
                    <th className="pb-1.5 font-semibold">Action</th>
                    <th className="pb-1.5 text-right font-semibold">Presses</th>
                    <th className="pb-1.5 text-right font-semibold">Free</th>
                    <th className="pb-1.5 text-right font-semibold">Accepted</th>
                    <th className="pb-1.5 text-right font-semibold" title="The AI found nothing to change (NO_CHANGE) — shown as already fine">No change</th>
                    <th className="pb-1.5 text-right font-semibold">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.byAction.map((a: any) => {
                    // "no change" answers are not judged by the person: left out of the acceptance rate
                    const judged = a.judged - (a.unchanged ?? 0)
                    const rate2 = judged > 0 ? Math.round((a.accepted / judged) * 100) : null
                    const same = a.calls >= 5 && (a.unchanged ?? 0) / a.calls >= 0.4
                    return (
                      <tr key={a._id}>
                        <td className="py-1.5">{label(a._id)}</td>
                        <td className="py-1.5 text-right">{a.calls}</td>
                        <td className="py-1.5 text-right">{a.free}</td>
                        <td className={cx('py-1.5 text-right', rate2 != null && rate2 < 60 && 'font-bold text-[#B45309]')} title={rate2 != null && rate2 < 60 ? 'Needs tuning — edit its instruction below' : undefined}>
                          {rate2 == null ? '—' : `${rate2}%`}
                        </td>
                        <td className={cx('py-1.5 text-right', same && 'font-bold text-[#B45309]')} title={same ? 'Often nothing to change — check where this action is used, or its instruction below' : undefined}>
                          {a.unchanged ?? 0}
                        </td>
                        <td className="py-1.5 text-right">{tk(a.usd)}</td>
                      </tr>
                    )
                  })}
                  {!r.byAction.length && (
                    <tr>
                      <td colSpan={6} className="py-3 text-center text-slate-500">
                        No AI use yet this month
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
            <Card>
              <CardHeader title="By person · this month" />
              <table className="w-full text-[12.5px]">
                <tbody className="divide-y divide-slate-100">
                  {r.byUser.map((u: any) => (
                    <tr key={u._id ?? 'x'}>
                      <td className="py-1.5">{u._id ?? '—'}</td>
                      <td className="py-1.5 text-right">{u.calls} presses</td>
                      <td className="py-1.5 text-right font-semibold">{tk(u.usd)}</td>
                      <td className="py-1.5 text-right text-slate-500">{when(u.last)}</td>
                    </tr>
                  ))}
                  {!r.byUser.length && (
                    <tr>
                      <td className="py-3 text-center text-slate-500">No AI use yet this month</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="mt-4 text-[12px] font-bold uppercase text-slate-500">Dearest presses this month</div>
              <div className="mt-1 flex flex-col gap-1 text-[12px]">
                {r.dear.map((c: any) => (
                  <div key={String(c._id)} className="flex gap-2">
                    <span className="min-w-0 flex-1 truncate">
                      {c.userName} · {label(c.action)} · {c.context}
                    </span>
                    <span className="text-slate-500">{tok(c.promptTokens + c.completionTokens)}</span>
                    <b>{tk(c.costUsd)}</b>
                  </div>
                ))}
                {!r.dear.length && <span className="text-slate-500">—</span>}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader title="Recent presses" sub="Who, which action, which box and the cost — the text itself is never stored" />
            <div className="flex flex-col divide-y divide-slate-100 text-[12.5px]">
              {r.recent.map((c: any) => (
                <div key={String(c._id)} className="flex items-center gap-2 py-1.5">
                  <span className="w-[110px] flex-none text-slate-500">{when(c.at)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {c.userName} · {label(c.action)} · {c.context}
                  </span>
                  {c.source !== 'ai' && <Tag tone="green">{c.source === 'memory' ? 'memory' : 'learned'}</Tag>}
                  {!c.ok && <Tag tone="red">{c.error?.slice(0, 30) ?? 'error'}</Tag>}
                  {c.outcome && <span className="text-[11px] text-slate-500">{c.outcome}</span>}
                  <b className="w-[64px] text-right">{tk(c.costUsd)}</b>
                </div>
              ))}
              {!r.recent.length && <div className="py-3 text-center text-slate-500">Nothing yet</div>}
            </div>
          </Card>
          <AiLearned />
        </div>
        <div className="flex flex-col gap-5">
          <AiKeyCard initial={keyInfo} />
          <WebSearchKeyCard initial={{ ...webInfo, month: webMonth }} />
          <AiSettingsForm initial={JSON.parse(JSON.stringify(s.ai))} actions={AI_ACTIONS.map((a) => ({ id: a.id, label: a.label, prompt: a.prompt }))} />
        </div>
      </div>
    </AdminPage>
  )
}
