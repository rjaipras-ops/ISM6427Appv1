// One snapshot for the public date index and verified parcel sale prices. The
// /api/lastsale endpoint explicitly selects date/source/sales, never details.
import { getJSON, setJSON } from "./store.mjs";
import { COUNTY_NO, parcelKey } from "./parcels.mjs";

const MONTH = /^(19|20)\d\d-(0[1-9]|1[0-2])$/;
const validId = id => /^[\w-]{1,64}$/.test(id) && !Object.hasOwn(Object.prototype, id);

function verifiedDetail(d, value) {
  if (!d || !Object.hasOwn(COUNTY_NO, d.county) || !Array.isArray(d.history)) return null;
  const parcelId = parcelKey(d.parcelId);
  if (!parcelId || parcelId.length > 64 || !d.history.length || d.history.length > 6) return null;
  const history = [];
  for (const row of d.history) {
    if (!Array.isArray(row)) return null;
    const [date, price] = row;
    if (typeof date !== "string" || !MONTH.test(date) || (history.length && date >= history.at(-1)[0])) return null;
    if (price !== null && !(Number.isSafeInteger(price) && price > 100)) return null;
    history.push([date, price]);
  }
  return value === "~" + history[0][0] ? { county: d.county, parcelId, history } : null;
}

export async function saveLastSale(data) {
  if (!data?.sales || typeof data.sales !== "object" || Array.isArray(data.sales)) return 0;
  const sales = {}, details = {};
  let n = 0;
  for (const [id, v] of Object.entries(data.sales)) {
    if (!validId(id) || typeof v !== "string" || (v !== "" && !MONTH.test(v.replace(/^~/, "")))) continue;
    if (data.details?.[id]) {
      const detail = verifiedDetail(data.details[id], v);
      if (!detail) continue;
      details[id] = detail;
    }
    sales[id] = v; n++;
  }
  if (!n) return 0;
  if (data.retain && Object.keys(data.retain).length) {
    const old = await getJSON("lastsale/all");
    for (const [id, pair] of Object.entries(data.retain)) {
      if (!validId(id) || Object.hasOwn(sales, id) || !Array.isArray(pair)) continue;
      const d = old?.details?.[id];
      if (!d || d.county !== pair[0] || d.parcelId !== pair[1]) continue;
      sales[id] = old.sales[id]; details[id] = d; n++;
    }
  }
  if (n > 120000) throw new Error("Last sold snapshot too large");
  await setJSON("lastsale/all", { date: String(data.date || "").slice(0, 10), source: String(data.source || "").slice(0, 160), sales, details });
  memo = null;
  return n;
}

let memo;
export async function loadLastSale() {
  if (memo && Date.now() - memo.at < 10 * 60000) return memo.data;
  const data = await getJSON("lastsale/all").catch(() => null);
  if (!data) return { date: null, source: null, sales: {} };
  memo = { at: Date.now(), data };
  return data;
}

// Called only after the public parcel lookup has checked address visibility.
// A different unit or a partial ID match must never inherit another unit's price.
export async function withStateSales(key, result) {
  if (result.status !== "matched" || !result.parcel?.ParcelId) return result;
  const d = (await loadLastSale()).details?.[key];
  if (!d || d.parcelId !== parcelKey(result.parcel.ParcelId)) return result;
  return { ...result, parcel: { ...result.parcel, StateSales: { county: d.county, history: d.history } } };
}
