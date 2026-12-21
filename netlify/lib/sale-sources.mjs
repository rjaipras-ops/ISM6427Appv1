// Sale records from the county property appraisers, without any storage: used by the listing page's
// sale history (lib/history.mjs, cached in Netlify Blobs) and by the daily job's "Last sold" dates
// (scripts/records/sources/lastsale.mjs, GitHub Actions).
//  - Broward: BCPA's public JSON service (last 5 recorded transfers + the parcel's millage rate).
//  - Palm Beach: the PAPA property page (full sales table + actual ad valorem / non-ad valorem taxes).
// Owner names are never returned (BeachesMLS IDX rule 20.3.8).

const money = (s) => { const n = Number(String(s ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : null; };
const isoDate = (mdy) => { const m = String(mdy || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };
const clean = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** A recorded transfer counts as a market sale if it has a real price and isn't flagged as a non-sale. */
function sale(date, price, type, verification = "") {
  const p = money(price);
  // No real price (or flagged as a title change) = a transfer, not a sale.
  const nonSale = !p || p <= 100 || /non-?sale|title change/i.test(verification);
  // A priced transfer that isn't a normal open-market sale (family, quit claim, foreclosure deed…).
  const armsLength = !nonSale && !/disqualified|unqualified|quit ?claim|corrective|death|summary order|life estate|tax deed|certificate of title/i.test(`${type} ${verification}`);
  return { date: isoDate(date), price: p, type: clean(type) || null, marketSale: !nonSale, armsLength, note: clean(verification) || null };
}

export async function broward(parcelId) {
  // BCPA's site moved to an Angular app in 2026; this is the JSON service it reads.
  const year = new Date().getFullYear();
  const res = await fetch(`https://web.bcpa.net/bcpaclient/api/v1/PropertySearch/PropertyInfo?folioNumber=${encodeURIComponent(parcelId)}&taxYear=${year}&move=&use=`, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`BCPA ${res.status}`);
  const d = await res.json();
  const p = Array.isArray(d.parcelDetails) ? d.parcelDetails[0] : d.parcelDetails;
  if (!p) return { sales: [], taxes: null, millage: null };
  const sales = [];
  for (let i = 1; i <= 5; i++) {
    if (p[`saleDate${i}`]) sales.push(sale(p[`saleDate${i}`], p[`stampAmount${i}`], p[`deedType${i}`], p[`saleVerification${i}`]));
  }
  // "Recent sales" lists nearby sales; this parcel's own entries there can be newer than the five above
  // (the parcel record catches up later). Only the date, price and deed type are kept.
  for (const r of Array.isArray(d.recentSales) ? d.recentSales : []) {
    if (String(r?.folioNumber) !== String(parcelId) || !r.saleDate) continue;
    const s = sale(r.saleDate, r.price, r.type, /disqualified/i.test(r.qualified || "") ? "Disqualified Sale" : "");
    if (s.date && !sales.some((x) => x.date === s.date)) sales.push(s);
  }
  sales.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const uniq = sales.filter((s, i) => !sales.slice(0, i).some((x) => x.date === s.date && x.price === s.price)); // BCPA repeats some deeds
  const mr = (Array.isArray(d.millageRate) ? d.millageRate : []).find((m) => Number(m?.rate)) || null;
  return { sales: uniq, taxes: null, millage: mr ? Number(mr.rate) || null : null, millageYear: mr?.year || null };
}

export async function palmBeach(parcelId) {
  const res = await fetch(`https://pbcpao.gov/Property/Details?parcelId=${encodeURIComponent(parcelId)}`, {
    headers: { Accept: "text/html" }, signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`PAPA ${res.status}`);
  const h = await res.text();
  const sales = [];
  const t = h.match(/<table[^>]*id="salesTable"[^>]*>([\s\S]*?)<\/table>/i);
  if (t) {
    for (const row of t[1].split(/<tr[\s>]/i).slice(1)) {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => clean(m[1]));
      if (cells.length >= 4 && /\d{2}\/\d{2}\/\d{4}/.test(cells[0])) sales.push(sale(cells[0], cells[1], cells[3])); // cells[4] (owner) is ignored
    }
  }
  // Taxes table: first data column is the latest year.
  let taxes = null;
  const i = h.indexOf("NON AD VALOREM");
  if (i > 0) {
    const tbl = h.slice(h.lastIndexOf("<table", i), h.indexOf("</table>", i));
    const year = Number((tbl.match(/<th[^>]*>\s*(\d{4})\s*<\/th>/) || [])[1]) || null;
    const first = (label) => money((tbl.match(new RegExp(`<td>\\s*${label}\\s*</td>\\s*<td[^>]*>([^<]*)</td>`, "i")) || [])[1]);
    taxes = { year, adValorem: first("AD VALOREM"), nonAdValorem: first("NON AD VALOREM"), total: first("TOTAL TAX") };
    if (taxes.total == null) taxes = null;
  }
  return { sales, taxes, millage: null };
}


/** The county's fetcher for a parcel, or null where none is allowed (Miami-Dade, St. Lucie...). */
export const SALE_FETCHERS = { Broward: broward, "Palm Beach": palmBeach };

/** Last sale of record: the newest transfer with a real price, as "YYYY-MM" (null when there's none). */
export function lastSaleOf(sales) {
  let best = null;
  for (const s of sales || []) if (s.marketSale && /^\d{4}-\d{2}/.test(s.date || "") && (!best || s.date > best)) best = s.date;
  return best ? best.slice(0, 7) : null;
}
