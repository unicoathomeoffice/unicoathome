/**
 * Cuts the service badge sheet (assets/badges/service-badges-sheet.jpg — a grid of round stickers on white, made in
 * Google Flow) into one round, transparent WebP per service: public/badges/<key>.webp (256 px).
 *
 *   npx tsx scripts/slice-badges.ts [sheet]
 *
 * The stickers are not on an exact grid, so their discs are found: pixels darker than the white page, the white sticker
 * rims and the pale shadows are "ink"; the columns and rows of ink give the bands, and each band crossing holds one
 * disc. Each disc is squared on its centre, inset a hair and masked to a circle (the app draws its own ring).
 * The order is BADGE_ORDER in lib/service-badges.ts (left to right, top to bottom).
 */
import sharp from 'sharp'
import path from 'node:path'
import { BADGE_ORDER } from '../lib/service-badges'

const SIZE = 256
const INK = 222 // a channel below this = part of a disc (page / rims / shadows are lighter)

/** runs of an axis profile above `min`, the widest `n` in order */
function bands(profile: number[], min: number, n: number) {
  const runs: [number, number][] = []
  let s = -1
  profile.forEach((v, i) => {
    if (v > min && s < 0) s = i
    if ((v <= min || i === profile.length - 1) && s >= 0) {
      runs.push([s, v > min ? i : i - 1])
      s = -1
    }
  })
  return runs
    .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    .slice(0, n)
    .sort((a, b) => a[0] - b[0])
}

async function main() {
  const src = process.argv[2] ?? path.join('assets', 'badges', 'service-badges-sheet.jpg')
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: W, height: H, channels: C } = info
  const ink = (x: number, y: number) => {
    const o = (y * W + x) * C
    return Math.min(data[o], data[o + 1], data[o + 2]) < INK
  }
  // part of a pastel disc: coloured (not the white / grey rim and shadow) or dark line work
  const tint = (x: number, y: number) => {
    const o = (y * W + x) * C
    const hi = Math.max(data[o], data[o + 1], data[o + 2])
    const lo = Math.min(data[o], data[o + 1], data[o + 2])
    return hi - lo > 22 || hi < 150
  }
  const colP = new Array(W).fill(0)
  const rowP = new Array(H).fill(0)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (ink(x, y)) {
        colP[x]++
        rowP[y]++
      }
  const cols = bands(colP, 3, 4)
  const rows = bands(rowP, 3, 4)
  if (cols.length !== 4 || rows.length !== 4) throw new Error(`found ${cols.length} columns × ${rows.length} rows, expected 4 × 4`)
  const mask = Buffer.from(`<svg width="${SIZE}" height="${SIZE}"><circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2}" fill="#fff"/></svg>`)
  let i = 0
  for (const [y0, y1] of rows)
    for (const [x0, x1] of cols) {
      const key = BADGE_ORDER[i++]
      if (!key) continue
      // the coloured disc's exact box inside this band crossing (the white rim and its grey shadow are left out)
      let l = x1, r = x0, t = y1, b = y0
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++)
          if (tint(x, y)) {
            if (x < l) l = x
            if (x > r) r = x
            if (y < t) t = y
            if (y > b) b = y
          }
      const d = Math.max(r - l, b - t) + 1
      const cx = (l + r) / 2
      const cy = (t + b) / 2
      const side = Math.round(d * 0.985) // a hair inside the edge: no rim pixels
      const left = Math.max(0, Math.min(W - side, Math.round(cx - side / 2)))
      const top = Math.max(0, Math.min(H - side, Math.round(cy - side / 2)))
      const out = path.join('public', 'badges', `${key}.webp`)
      await sharp(src)
        .extract({ left, top, width: side, height: side })
        .resize(SIZE, SIZE)
        .ensureAlpha()
        .composite([{ input: mask, blend: 'dest-in' }])
        .webp({ quality: 88, alphaQuality: 90 })
        .toFile(out)
      console.log(`${key.padEnd(13)} disc ${r - l + 1}×${b - t + 1} centre ${Math.round(cx)},${Math.round(cy)} → ${out}`)
    }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
