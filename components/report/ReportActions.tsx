'use client'
// Report toolbar actions: print / save as PDF (the browser's A4 print) and save the sheet as a PNG image.
import { useState } from 'react'
import { Image as ImageIcon, Loader2, Printer } from 'lucide-react'
import { btnClass } from '@/components/ui'
import { useToast } from '@/components/client'

/** Save every `.sheet` on the page as a PNG (2× for sharp text). */
export function ExportImageButton({ fileName, kind = 'o' }: { fileName: string; kind?: 'o' | 'p' }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      const { toPng } = await import('html-to-image')
      const sheets = [...document.querySelectorAll<HTMLElement>('.sheet')]
      if (!sheets.length) throw new Error('Nothing to export')
      document.body.classList.add('hc-exporting') // hides the editor's toolbars while drawing
      for (const [i, el] of sheets.entries()) {
        // draw the sheet alone at its own size: no centring margin (it shifted the page right and cut the edge), no shadow
        const url = await toPng(el, {
          pixelRatio: 2,
          backgroundColor: '#ffffff',
          cacheBust: true,
          width: el.offsetWidth,
          height: el.scrollHeight,
          style: { margin: '0', boxShadow: 'none', transform: 'none' },
        })
        const a = document.createElement('a')
        a.href = url
        a.download = `${fileName}${sheets.length > 1 ? `-${i + 1}` : ''}.png`
        a.click()
      }
    } catch (e: any) {
      toast(e?.message ?? 'Could not make the image', 'err')
    } finally {
      document.body.classList.remove('hc-exporting')
      setBusy(false)
    }
  }
  return (
    <button type="button" onClick={go} disabled={busy} className={btnClass(kind)}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : <ImageIcon size={16} />} Image
    </button>
  )
}

export function PrintPdfButton({ kind = 'p' }: { kind?: 'o' | 'p' }) {
  return (
    <button type="button" onClick={() => window.print()} className={btnClass(kind)}>
      <Printer size={16} /> Print / PDF
    </button>
  )
}
