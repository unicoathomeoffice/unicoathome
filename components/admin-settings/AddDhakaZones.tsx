'use client'
// Settings → Zones: one click adds every Dhaka city area (lib/dhaka-areas.ts) that is not a zone yet.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, MapPinned } from 'lucide-react'
import { api, useToast } from '@/components/client'
import { btnClass } from '@/components/ui'

export function AddDhakaZones({ missing }: { missing: number }) {
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (!missing) return null
  async function add() {
    if (!window.confirm(`Add ${missing} Dhaka city areas as zones?\n\nEach is added active with a 45 min buffer. Staff who cover every current zone will cover the new ones too. Your current zones are not changed.`)) return
    setBusy(true)
    try {
      const r = await api<{ added: number; staff: number }>('/settings/zones/dhaka', { method: 'POST' })
      toast(r.added ? `Added ${r.added} zones${r.staff ? ` · ${r.staff} staff now cover them` : ''}` : 'Every Dhaka area is already a zone')
      router.refresh()
    } catch (e: any) {
      toast(e?.message ?? 'Could not add the areas', 'err')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className={btnClass('o')} disabled={busy} onClick={add} title="Add every Dhaka city area that is not a zone yet">
      {busy ? <Loader2 size={16} className="animate-spin" /> : <MapPinned size={16} />} Add all Dhaka areas · {missing}
    </button>
  )
}
