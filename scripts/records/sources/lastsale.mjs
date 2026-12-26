// "Last sold" date for each listing (the newest recorded sale with a real price), for the site's
// Last sold filter. The public filter receives dates only. Verified state prices travel separately to matching parcels.
//
//  - Broward and Palm Beach: the county property appraiser's sale history (netlify/lib/sale-sources.mjs,
//    the same records the listing page shows), looked up once per listing and kept while it's listed.
//  - All Florida counties with active listings: the state tax roll (DOR NAL/SDF) only has the last year or
//    two of sales, so a sale found there is stored as "~YYYY-MM" (sold then; older sales unknown).
//
// Stored values: "YYYY-MM" (appraiser), "" (appraiser has no priced sale on record), "~YYYY-MM" (tax roll).
// The job prints counts only.

import { SALE_FETCHERS, lastSaleOf } from "../../../netlify/lib/sale-sources.mjs";

export const LASTSALE_SOURCE = "County property appraiser sale records (Broward, Palm Beach); Florida DOR tax roll (recent sales)";
const UA = { "User-Agent": "iToured record check (last sale dates)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What the site already has: { [ListingId]: value }. Skip publishing on a read failure so the last complete snapshot survives. */
export async function previousSales(siteUrl) {
  try {
    const res = await fetch(`${siteUrl}/api/lastsale?all=1`, { headers: UA, signal: AbortSignal.timeout(60000) });
    if (res.status === 404) return null; // the site has no /api/lastsale yet (not deployed): skip
    if (!res.ok) return null;
    const j = await res.json();
    return j?.sales && typeof j.sales === "object" && !Array.isArray(j.sales) ? j.sales : null;
  } catch { return null; }
}

// No transfers for a token amount, multi-parcel deals, splits/combines or land
// purchases represented as a sale of the finished home. A month is never invented.
export function stateHistory(sales, type) {
  const byMonth = new Map();
  for (const s of sales || []) {
    const price = Number(s?.price), month = Number(s?.month), year = Number(s?.year);
    if (!Number.isSafeInteger(price) || price <= 100 || !Number.isInteger(month) || month < 1 || month > 12 ||
        !Number.isInteger(year) || year < 1900 || year > new Date().getFullYear()) continue;
    if (s.multiParcel || [1, 2, 4].includes(s.changeCode) || (s.vacantOrImproved === "V" && type !== "Land")) continue;
    if (![1, 2, 3, 4, 5, 6].includes(Number(s.qualCode))) continue;
    const date = year + "-" + String(month).padStart(2, "0");
    // State files give no day. Never choose one of two different prices for the same month.
    byMonth.set(date, byMonth.has(date) && byMonth.get(date) !== price ? null : price);
  }
  return [...byMonth].sort(([a], [b]) => b.localeCompare(a)).slice(0, 6);
}

export function dorLastSale(sales, type) {
  const date = stateHistory(sales, type)[0]?.[0];
  return date ? "~" + date : null;
}

/**
 * items: [{ id, county, parcelId, dorSales }] (matched listings from the record check).
 * Known appraiser values are kept; the rest are looked up (a couple at a time per county) until the
 * time budget runs out, falling back to the tax roll's sale. Listings no longer active are dropped.
 */
export async function buildLastSale(items, previous = {}, { budgetMs = 25 * 60000, perCounty = 2, fetchers = SALE_FETCHERS } = {}) {
  const sales = {}, queues = {}, details = {};
  const stats = { listings: items.length, known: 0, lookedUp: 0, failed: 0, taxRoll: 0, unknown: 0, left: 0 };
  for (const it of items) {
    const id = String(it.id), prev = previous[id];
    if (fetchers[it.county] && typeof prev === "string" && !prev.startsWith("~") && Object.prototype.hasOwnProperty.call(previous, id)) { sales[id] = prev; stats.known++; continue; }
    if (fetchers[it.county] && it.parcelId) (queues[it.county] ||= []).push(it);
    const history = stateHistory(it.dorSales, it.type);
    if (history.length) {
      sales[id] = "~" + history[0][0];
      details[id] = { county: it.county, parcelId: it.parcelId, history };
    }
  }
  const deadline = Date.now() + budgetMs;
  const runCounty = async (county, todo) => {
    let next = 0, failedInARow = 0;
    const worker = async () => {
      while (next < todo.length && Date.now() < deadline && failedInARow < 25) {
        const it = todo[next++];
        try {
          const r = await fetchers[county](String(it.parcelId).replace(/[^0-9A-Za-z]/g, ""));
          sales[String(it.id)] = lastSaleOf(r.sales) || "";
          delete details[String(it.id)];
          stats.lookedUp++; failedInARow = 0;
        } catch { stats.failed++; failedInARow++; await sleep(1000 * Math.min(failedInARow, 10)); }
        await sleep(100); // be gentle with the county's site
      }
    };
    await Promise.all(Array.from({ length: perCounty }, worker));
    stats.left += Math.max(0, todo.length - next);
  };
  await Promise.all(Object.entries(queues).map(([c, todo]) => runCounty(c, todo)));
  for (const v of Object.values(sales)) if (String(v).startsWith("~")) stats.taxRoll++;
  stats.unknown = items.length - Object.keys(sales).length;
  return { sales, details, stats };
}
