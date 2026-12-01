import 'server-only'
import { getH360Config, h360, H360Error, type H360Profile } from './h360'
import { forget, memo } from './memo'

// H360's service / test / procedure catalog with prices — the same search as typing in H360's billing "Service" box.
//
// H360 IS READ-ONLY FOR THIS APP. We only search and view (prices, procedure list, patient details); we never save,
// create, update or delete anything in H360 — billing there stays a person's action. readOnlyPost() refuses every
// path that isn't a known search endpoint, so a mistake can't turn into an H360 invoice.

// '/doctor-info-autocomplete' is the Roster page's "Employee Search" (employee_ind=1): lib/h360-staff.ts
// '/inventory/search_stock_ledger_list_subStore' + '/inventory/stock_details' are the Sub Store Stock Ledger's Search and
// per-item transactions (read-only report); '/v1/item-autocomplete-store-wise' is the Department Indent page's item
// name search (inventory item list): lib/h360-store.ts
const READ_ONLY_POSTS = new Set(['/get-item-name-v1', '/patient-info-autocomplete', '/hospital-patient-search', '/doctor-info-autocomplete', '/inventory/search_stock_ledger_list_subStore', '/inventory/stock_details', '/v1/item-autocomplete-store-wise'])

/** POST to an H360 *search* endpoint only (form-encoded, AJAX headers, CSRF). Anything else throws. */
export async function readOnlyPost(path: string, fields: Record<string, string>, retry = true, as: H360Profile = 'main'): Promise<Response> {
  if (!READ_ONLY_POSTS.has(path)) throw new Error(`H360 is read-only for this app: ${path} is not an allowed search`)
  const t = await token(as)
  const res = await h360(
    path,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-csrf-token': t, 'x-requested-with': 'XMLHttpRequest', accept: 'application/json, text/html' },
      body: new URLSearchParams({ _token: t, ...fields }).toString(),
    },
    as,
  )
  if ((res.status === 419 || res.status === 401) && retry) {
    forget(`h360i:csrf:${as}`)
    return readOnlyPost(path, fields, false, as)
  }
  return res
}

/** CSRF token of the login's session — from a page that login can open (store login: the stock ledger). */
function token(as: H360Profile = 'main') {
  return memo(`h360i:csrf:${as}`, 30 * 60_000, async () => {
    const html = await (await h360(as === 'store' ? '/inventory/stock-ledger-subStore' : '/uhl/patient-list', { headers: { 'x-requested-with': 'XMLHttpRequest' } }, as)).text()
    const t = html.match(/name="_token"\s+value="([^"]+)"/)?.[1] ?? html.match(/csrf-token"\s+content="([^"]+)"/)?.[1]
    if (!t) throw new H360Error('PARSE', 'H360 page has no CSRF token')
    return t
  })
}

/** discountPct: what H360's billing gives this patient's corporate on the item (e.g. 40 on lab tests for "Unico senior
 *  citizens care", 0 on home care service charges) — only when searched with that corporate. */
export type H360Item = { code: string; name: string; price: number; dept?: string; type?: string; discountPct?: number }

// every billable kind except medicines — as H360's own billing screen searches
const ITEM_TYPES = 'GENERIC,SERVICE,LAB,RAD,IPD,BED,SUR,AMB,FOOD,PTET,PTTE,OPD,COMS,ADM'

/** Search H360's catalog by name or code (min 2 characters). Max 20, cached 10 min per term. */
export async function searchH360Items(q: string, o: { patientType?: string; corporateId?: string } = {}): Promise<H360Item[]> {
  const term = q.trim()
  if (term.length < 2) return []
  if (!(await getH360Config())) throw new H360Error('NOT_CONFIGURED', 'H360 is not connected')
  const corp = /^\d+$/.test(o.corporateId ?? '') ? o.corporateId! : ''
  return memo(`h360i:${(o.patientType ?? '').toUpperCase()}:${corp}:${term.toLowerCase()}`, 10 * 60_000, async () => {
    // corporate_id makes H360 answer with that corporate's discount per item (default_discount) — as its billing does
    const res = await readOnlyPost('/get-item-name-v1', { query: term, item_type: ITEM_TYPES, item_type_void: 'MED', su_no_id: '', corporate_id: corp, patient_type: o.patientType ?? '', admission_id: '', patient_id: '' })
    if (!res.ok) throw new H360Error('DOWN', `H360 service search answered ${res.status}`)
    let rows: any[]
    try {
      const j = JSON.parse(await res.text())
      rows = Array.isArray(j) ? j : j.data ?? []
    } catch {
      throw new H360Error('PARSE', 'H360 service search did not return a list')
    }
    return rows
      .map((r) => ({
        code: String(r.item_code ?? '').trim(),
        name: String(r.item_name ?? '').replace(/\s+/g, ' ').trim(),
        price: Number(r.item_rate) || 0,
        dept: String(r.item_dept ?? '').trim() || undefined,
        type: String(r.itemtype_code ?? r.item_type ?? '').trim() || undefined,
        discountPct: corp ? Math.min(100, Math.max(0, Number(r.default_discount) || 0)) : undefined,
      }))
      .filter((x) => x.name)
      .slice(0, 20)
  })
}

/** One catalog item by its exact H360 code, priced for a corporate (null when H360 has no such code). */
export async function h360ItemByCode(code: string, corporateId?: string): Promise<H360Item | null> {
  const c = code.trim()
  if (!c) return null
  const hits = await searchH360Items(c, { corporateId })
  return hits.find((h) => h.code.toLowerCase() === c.toLowerCase()) ?? null
}

const normName = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * One catalog item by the name printed on a bill: the full name first, then its first words (the bill may add
 * "… Unico @ Home (Selected Areas)" to the catalog name). Null when nothing in the catalog has that name.
 */
export async function catalogItemByName(name: string, corporateId?: string): Promise<H360Item | null> {
  const n = name.trim()
  if (n.length < 2) return null
  const short = n.split(/\s+/).slice(0, 3).join(' ')
  for (const term of [...new Set([n.slice(0, 60), short])]) {
    const hits = await searchH360Items(term, { corporateId })
    const hit = hits.find((h) => normName(h.name) === normName(n)) ?? hits.find((h) => normName(h.name).length >= 6 && normName(n).startsWith(normName(h.name)))
    if (hit) return hit
  }
  return null
}
