// "Last sold" dates per listing (worked out by the daily job, scripts/records/sources/lastsale.mjs, and
// sent with the record check report). Public records, dates only: { [ListingId]: value } where value is
// "YYYY-MM" (county appraiser's newest priced sale), "" (the appraiser has no priced sale on record) or
// "~YYYY-MM" (a recent sale from the state tax roll; older sales not known).
//
// Key (Netlify Blobs): lastsale/all  { date, source, sales }

import { getJSON, setJSON } from "./store.mjs";

const VALUE = /^(~?\d{4}-(0[1-9]|1[0-2]))?$/;

/** Checks and stores the Last sold part of an uploaded report. Returns the number of listings stored. */
export async function saveLastSale(data) {
  if (!data || typeof data !== "object" || !data.sales || typeof data.sales !== "object") return 0;
  const sales = {};
  let n = 0;
  for (const [id, v] of Object.entries(data.sales)) {
    if (n >= 120000) break;
    const key = String(id).slice(0, 40), val = String(v ?? "");
    if (!key || !VALUE.test(val)) continue;
    sales[key] = val; n++;
  }
  if (!n) return 0; // an empty upload (county sites down) must not wipe what we have
  await setJSON("lastsale/all", { date: String(data.date || "").slice(0, 10), source: String(data.source || "").slice(0, 160), sales });
  memo = { at: 0, data: null };
  return n;
}

let memo = { at: 0, data: null };
export async function loadLastSale() {
  if (memo.data && Date.now() - memo.at < 10 * 60000) return memo.data;
  const d = (await getJSON("lastsale/all").catch(() => null)) || { date: null, source: null, sales: {} };
  memo = { at: Date.now(), data: d };
  return d;
}
