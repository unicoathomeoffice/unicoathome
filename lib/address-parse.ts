// One line of address → the boxes of the address form (house, flat, road, area, landmark). Free and instant, runs in
// the browser: keywords in English, Banglish and Bangla ("H-68/A", "basha 12", "বাড়ি ১২", "5th floor", "near …",
// "…র পাশে"), the area matched against the zones + Dhaka areas + what the hospital has learned (aliases). Whatever
// is left goes to the road line. `sure` tells the form whether to offer the AI instead.
import { BD_DISTRICTS, BD_DIVISIONS, DHAKA_AREAS, DHAKA_PLACES } from './dhaka-areas'

/** East / West / North / South as written in Banglish (and a few common typos) */
const DIRECTIONS: [RegExp, string][] = [
  [/\b(?:purbo|porbo|purba|porba|porbor|purbor|purbo|purbe|east)\b/gi, 'East'],
  [/\b(?:poschim|paschim|pashchim|poshchim|pacchim|poscim|west)\b/gi, 'West'],
  [/\b(?:uttor|uttar|utter|north)\b(?!\s*(?:a\b|para))/gi, 'North'],
  [/\b(?:dokkhin|dakkhin|dakshin|dokhin|dakhin|south)\b/gi, 'South'],
]
/** local words for places people use as landmarks → English (kept with the local name) */
const PLACE_WORDS: [RegExp, string][] = [
  [/\b(?:koborstan|kabarstan|kobor\s*sthan|kabarsthan|goroston|gorosthan|gorostan)\b/i, 'graveyard'],
  [/\b(?:masjid|mosjid|moszid|mosque)\b/i, 'mosque'],
  [/\b(?:mondir|mandir|temple)\b/i, 'temple'],
  [/\b(?:madrasa|madrasha|madrassa)\b/i, 'madrasa'],
  [/\b(?:pukur|pond)\b/i, 'pond'],
  [/\b(?:math|maath|mathh|field)\b/i, 'field'],
  [/\b(?:school|college|university|hospital|clinic|bank|market|mall|park|bridge|petrol pump|filling station|bus stand|bus stop|thana|police station|post office|eidgah)\b/i, ''],
  [/\b(?:bazar|bazaar)\b/i, 'market'],
  [/\b(?:mor|moor|chottor|chattar|chowrasta|choirasta)\b/i, 'junction'],
]

export type ParsedAddress = { house: string; flat: string; road: string; area: string; landmark: string }
export type ParseResult = ParsedAddress & { filled: (keyof ParsedAddress)[]; sure: boolean; leftovers: string[] }
/** learned from staff corrections (lib/services/address-learn.ts): alias (lower case) → area */
export type AddressLearned = { aliases?: Record<string, string> }

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
const BN_WORDS: [RegExp, string][] = [
  [/বাড়ি|বাড়ী|বাসা|হোল্ডিং|প্লট/g, ' house '],
  [/ফ্ল্যাট|ফ্লাট|এপার্টমেন্ট/g, ' flat '],
  [/তলা|তলায়/g, ' floor '],
  [/রোড|সড়ক|সড়ক/g, ' road '],
  [/লেন/g, ' lane '],
  [/ব্লক/g, ' block '],
  [/সেক্টর/g, ' sector '],
  [/সেকশন/g, ' section '],
  [/এর পাশে|র পাশে|পাশে|কাছে|সামনে|বিপরীতে|পেছনে|পিছনে/g, ' near '],
  [/ঢাকা/g, ' Dhaka '],
  [/পূর্ব/g, ' East '],
  [/পশ্চিম/g, ' West '],
  [/উত্তর/g, ' North '],
  [/দক্ষিণ/g, ' South '],
  [/রাজাবাজার/g, ' Rajabazar '],
  [/গলি/g, ' Goli '],
  [/কবরস্থান/g, ' Koborstan '],
  [/মসজিদ/g, ' Masjid '],
  [/বাজার/g, ' Bazar '],
  [/মোড়/g, ' Mor '],
  [/মিরপুর/g, ' Mirpur '],
  [/ধানমন্ডি|ধানমণ্ডি/g, ' Dhanmondi '],
  [/মোহাম্মদপুর/g, ' Mohammadpur '],
  [/উত্তরা/g, ' Uttara '],
  [/গুলশান/g, ' Gulshan '],
  [/বনানী/g, ' Banani '],
  [/বাড্ডা/g, ' Badda '],
  [/বসুন্ধরা/g, ' Bashundhara R/A '],
  [/লালমাটিয়া/g, ' Lalmatia '],
  [/শ্যামলী/g, ' Shyamoli '],
  [/কলাবাগান/g, ' Kalabagan '],
  [/মগবাজার/g, ' Moghbazar '],
  [/মালিবাগ/g, ' Malibagh '],
  [/রামপুরা/g, ' Rampura '],
  [/খিলগাঁও/g, ' Khilgaon '],
  [/যাত্রাবাড়ী|যাত্রাবাড়ি/g, ' Jatrabari '],
  [/তেজগাঁও/g, ' Tejgaon '],
  [/মহাখালী/g, ' Mohakhali '],
  [/আজিমপুর/g, ' Azimpur '],
  [/পল্লবী/g, ' Pallabi '],
  [/বনশ্রী/g, ' Banasree '],
]

const NUM = '([0-9]+[0-9A-Za-z]*(?:\\s*[/-]\\s*[0-9A-Za-z]+)?)'
const KW_HOUSE = 'house|hse|h|holding|bari|baari|basha|basa|plot|bldg|building'
const KW_FLAT = 'flat|apt|apartment|unit|suite'
const KW_ROAD = 'road|rd|lane|ln|avenue|ave|street|st|block|blk|sector|sec|section|sarak|sorok'
const KW_NEAR = 'near|nearby|nearest|beside|besides|opposite|opp|behind|next to|in front of|infront of|adjacent to|close to|beside of|near to'

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,;.\-–]+|[\s,;.\-–]+$/g, '').trim()
const cap = (s: string) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase())
const norm = (s: string) => ` ${s.toLowerCase().replace(/[-_]/g, ' ').replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim()} `

function lev(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 9
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

/** Bangla digits and words → English, so one set of rules reads all three ways of writing */
export function toLatin(text: string) {
  let t = text.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
  // "১২৪/ক" — a house number with a Bangla letter after the slash → 124/Ka
  const BN_LETTER: Record<string, string> = { ক: 'Ka', খ: 'Kha', গ: 'Ga', ঘ: 'Gha', চ: 'Cha', ছ: 'Chha', জ: 'Ja', ঝ: 'Jha', ট: 'Ta', ঠ: 'Tha', ড: 'Da', ঢ: 'Dha', ত: 'Ta', থ: 'Tha', দ: 'Da', ধ: 'Dha' }
  t = t.replace(/(\d)\s*\/\s*([কখগঘচছজঝটঠডঢতথদধ])(?![ঀ-৿])/g, (_, d: string, l: string) => `${d}/${BN_LETTER[l]}`)
  // "মসজিদের পাশে" (the place, then the word) → "near মসজিদ"
  t = t.replace(/([ঀ-৿]+?)(?:এর|ের|র)?\s+(?:পাশে|কাছে|সামনে|বিপরীতে|পেছনে|পিছনে)/g, ' near $1 ')
  for (const [re, en] of BN_WORDS) t = t.replace(re, en)
  return t
}

/** the area named in the text: longest known name (zones, Dhaka areas, learned aliases), then a near spelling */
export function findArea(text: string, zones: string[] = [], learned: AddressLearned = {}): { area: string; match: string } | null {
  const n = norm(text)
  const names: [string, string][] = [
    ...Object.entries(learned.aliases ?? {}).map(([alias, area]) => [alias, area] as [string, string]),
    ...[...zones, ...DHAKA_AREAS, ...DHAKA_PLACES].map((a) => [a, a] as [string, string]),
  ]
  let best: { area: string; match: string; len: number } | null = null
  for (const [alias, area] of names) {
    const k = norm(alias).trim()
    if (k.length < 3) continue
    if (n.includes(` ${k} `) && (!best || k.length > best.len)) best = { area, match: alias, len: k.length }
  }
  if (best) return { area: best.area, match: best.match }
  // a near spelling of one word or two ("Dhanmondhi", "Mohammodpur", "Mirpur10")
  const words = n.trim().split(' ')
  for (let size = 2; size >= 1; size--)
    for (let i = 0; i + size <= words.length; i++) {
      const w = words.slice(i, i + size).join(' ').replace(/([a-z])(\d)/g, '$1 $2')
      if (w.replace(/\s/g, '').length < 5) continue
      for (const [alias, area] of names) {
        const k = norm(alias).trim()
        if (k.length >= 5 && lev(w, k) <= (k.length >= 8 ? 2 : 1)) return { area, match: words.slice(i, i + size).join(' ') }
      }
    }
  return null
}

/** Split one line of address into the form's boxes. */
export function parseAddress(input: string, zones: string[] = [], learned: AddressLearned = {}): ParseResult {
  let t = ` ${toLatin(input).replace(/\r?\n/g, ', ')} `
  for (const [re, en] of DIRECTIONS) t = t.replace(re, en)
  const out: ParsedAddress = { house: '', flat: '', road: '', area: '', landmark: '' }
  const take = (re: RegExp, f: (m: RegExpExecArray) => void) => {
    const m = re.exec(t)
    if (!m) return false
    f(m)
    t = `${t.slice(0, m.index)} , ${t.slice(m.index + m[0].length)}`
    return true
  }
  // landmark: "near …" up to the next comma (taken first, so its words don't become the road)
  take(new RegExp(`(?:^|[\\s,(])(?:${KW_NEAR})\\b[\\s:.-]*([^,;\\n]+)`, 'i'), (m) => (out.landmark = cap(clean(m[1]))))
  // "… er pashe" / "…র পাশে" written after the place
  if (!out.landmark) take(/([^,;]{3,40}?)\s+(?:er|r)?\s*(?:pashe|pase|samne|kache)\b/i, (m) => (out.landmark = cap(clean(m[1]))))
  // house: "House 68/A", "H-68/A", "H#12", "Holding 12", "basha 12"
  take(new RegExp(`(?:^|[\\s,(])(?:${KW_HOUSE})\\s*(?:no\\.?|#|:|-|number)?\\s*${NUM}`, 'i'), (m) => (out.house = clean(m[1]).replace(/\s+/g, '').toUpperCase()))
  // no keyword: a number first in the line is the house ("73/A/1, Central Road")
  if (!out.house) take(/^\s*(\d+[0-9A-Za-z]*(?:\/[0-9A-Za-z]+)*)\s*(?=,)/, (m) => (out.house = m[1].toUpperCase()))
  // flat: "Flat A4", "Apt 5B", "F-3B"; floor: "5th floor", "level 3", "3rd fl"
  take(new RegExp(`(?:^|[\\s,(])(?:${KW_FLAT}|f(?=\\s*[#:-]))\\s*(?:no\\.?|#|:|-)?\\s*([0-9A-Za-z]+(?:[/-][0-9A-Za-z]+)?)`, 'i'), (m) => (out.flat = clean(m[1]).toUpperCase()))
  take(/(?:^|[\s,(])(\d{1,2})\s*(?:st|nd|rd|th)?\s*(?:floor|fl|flr|tola|tala)\b|(?:^|[\s,(])(?:level|lvl)\s*(\d{1,2})\b/i, (m) => {
    const n = m[1] ?? m[2]
    const suf = n === '1' ? 'st' : n === '2' ? 'nd' : n === '3' ? 'rd' : 'th'
    out.flat = [out.flat, `${n}${suf} floor`].filter(Boolean).join(', ')
  })
  // road pieces: "Road 11/A", "Rd# 5", "Lane 3", "Sector 4", "Block C" (all of them, in order)
  const pieces: string[] = []
  const roadRe = new RegExp(`(?:^|[\\s,(])(${KW_ROAD})\\s*(?:no\\.?|#|:|-)?\\s*([0-9]+[0-9A-Za-z]*(?:\\s*[/-]\\s*[0-9A-Za-z]+)?|[A-Za-z](?=[\\s,;)]|$))`, 'i')
  for (let i = 0; i < 6 && take(roadRe, (m) => pieces.push(`${KW_CANON[m[1].toLowerCase()] ?? cap(m[1])} ${clean(m[2]).replace(/\s+/g, '').toUpperCase()}`)); i++);
  // still no house: a "124/ka", "68/A", "12/3" left in the line (road numbers are already taken) is the house
  if (!out.house) take(/(?:^|[\s,])(\d{1,4}\/[0-9A-Za-z]{1,4}(?:\/[0-9A-Za-z]{1,3})?)(?=[\s,;]|$)/, (m) => (out.house = m[1].toUpperCase()))
  // area (also when it was written inside the landmark: "Mirpur 10 golchottor er kache" — the landmark keeps it)
  const inLine = findArea(t, zones, learned)
  const a = inLine ?? (out.landmark ? findArea(out.landmark, zones, learned) : null)
  if (!inLine && a) out.area = a.area
  if (a) {
    out.area = a.area
    const k = norm(a.match).trim().replace(/ /g, '[\\s-]*')
    t = t.replace(new RegExp(`\\b${k}\\b`, 'i'), ' , ')
    // "Uttara Sector 4" as the area: its sector is not a road piece too
    for (let i = pieces.length - 1; i >= 0; i--) if (norm(out.area).includes(norm(pieces[i]).trim())) pieces.splice(i, 1)
  }
  // leftovers (not "Dhaka" / "Bangladesh" / a post code) → the road line, after the road pieces
  let leftovers = t
    .split(/[,;|\n]+/)
    .map(clean)
    .map((s) => clean(s.replace(/\b(?:model\s+)?thana\b|\bp\.?\s?s\.?$/gi, ' ')))
    // "gram / village / vill / গ্রাম: Chor Neyamot" → "Village Chor Neyamot"; "post / PO / upazila / zila" labels dropped
    .map((s) => clean(s.replace(/^(?:gram|gr|vill|village|গ্রাম)\.?\s*[:\-.]?\s*(.*)$/i, (_, rest: string) => `Village ${cap(rest.toLowerCase())}`).replace(/^(?:post|p\.?\s?o\.?|upazila|upojela|upozila|zila|jela|district|dist)\.?\s*[:\-.]?\s*/i, '')))
    .filter((s) => s && !/^(dhaka|bangladesh|bd|dhaka city|dhaka north|dhaka south|\d{4})$/i.test(s) && !/^(dhaka|bangladesh)[\s-]*\d{0,4}$/i.test(s))
  // outside Dhaka: "…, Ramgati, Lakshmipur, Chattagram" — the district and the place before it are the area
  if (!out.area) {
    const isDiv = (s: string) => BD_DIVISIONS.some((d) => d.toLowerCase() === s.toLowerCase().replace(/\s*division$/i, ''))
    const di = leftovers.findIndex((s) => BD_DISTRICTS.some((d) => d.toLowerCase() === s.toLowerCase().replace(/\s*(?:district|zila|sadar)$/i, '')) && !(isDiv(s) && leftovers.length > 1 && s === leftovers[leftovers.length - 1] && leftovers.slice(0, -1).some((x) => BD_DISTRICTS.some((d) => d.toLowerCase() === x.toLowerCase()))))
    if (di >= 0) {
      const before = di > 0 && !/^village\b/i.test(leftovers[di - 1]) ? leftovers[di - 1] : ''
      out.area = [before, leftovers[di]].filter(Boolean).map(cap).join(', ')
      leftovers = leftovers.filter((s, i) => i !== di && (i !== di - 1 || !before) && !(i > di && isDiv(s)))
    }
  }
  out.road = [...pieces, ...leftovers.map((s) => (/[a-z]/.test(s) && s === s.toLowerCase() ? cap(s) : s.replace(/\b(road|lane|avenue|street)\b/g, (w) => cap(w))))].join(', ')
  // no "near …": a well-known place named in the road line (a mosque, graveyard, school, bazar, mor…) is the landmark,
  // kept in the local name with the English word ("Koborstan Goli" → landmark "Koborstan (graveyard)")
  if (!out.landmark) {
    for (const s of leftovers) {
      for (const [re, en] of PLACE_WORDS) {
        const m = s.match(re)
        if (!m) continue
        // the place name: the words up to and including the place word ("Rajabazar Jame Masjid", "Koborstan")
        const upto = s.slice(0, (m.index ?? 0) + m[0].length).split(/\s+/).slice(-4).join(' ')
        out.landmark = `${cap(upto.toLowerCase())}${en && !upto.toLowerCase().includes(en) ? ` (${en})` : ''}`
        break
      }
      if (out.landmark) break
    }
  }
  // Banglish "goli / gali" = lane, "rasta" = road in the road line
  out.road = out.road.replace(/\b(?:goli|gali|golli)\b/gi, 'Goli (lane)').replace(/\brasta\b/gi, 'Road')
  const filled = (Object.keys(out) as (keyof ParsedAddress)[]).filter((k) => out[k])
  // sure: an area and at least one of house / road numbers, and not much unexplained text
  const loose = leftovers.join(' ').split(' ').filter(Boolean).length
  const sure = !!out.area && (!!out.house || pieces.length > 0) && loose <= 6
  return { ...out, filled, sure, leftovers }
}

const KW_CANON: Record<string, string> = { road: 'Road', rd: 'Road', lane: 'Lane', ln: 'Lane', avenue: 'Avenue', ave: 'Avenue', street: 'Street', st: 'Street', block: 'Block', blk: 'Block', sector: 'Sector', sec: 'Sector', section: 'Section', sarak: 'Road', sorok: 'Road' }

/** the parts that matter for "the same place": house + first road piece + area, lower case */
export const placeKey = (a: { house?: string | null; road?: string | null; area?: string | null }) =>
  [a.house, String(a.road ?? '').split(',')[0], a.area].map((x) => norm(String(x ?? '')).trim()).join('|')

/** straight-line km between two points */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}
