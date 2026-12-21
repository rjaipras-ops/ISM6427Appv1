// Sale history and actual tax bill for a parcel, from the county property appraisers.
//  - Broward: BCPA's public JSON service (last 5 recorded transfers + the parcel's millage rate).
//  - Palm Beach: the PAPA property page (full sales table + actual ad valorem / non-ad valorem taxes).
//  - St. Lucie: its appraiser site doesn't allow automated requests, so nothing is fetched there
//    (the listing page links to the St. Lucie record card instead).
// Owner names are never returned (BeachesMLS IDX rule 20.3.8).

import { getJSON, setJSON } from "./store.mjs";
import { broward, palmBeach } from "./sale-sources.mjs";

const TTL = 7 * 864e5;
/** { sales: [{date, price, type, marketSale}], taxes: {year, adValorem, nonAdValorem, total} | null, millage } */
export async function getHistory(county, parcelId) {
  const id = String(parcelId || "").replace(/[^0-9A-Za-z]/g, "");
  if (!id || !/^[0-9A-Za-z]{8,24}$/.test(id)) return { status: "bad_request" };
  const fetcher = county === "Broward" ? broward : county === "Palm Beach" ? palmBeach : null;
  if (!fetcher) return { status: "unsupported", sales: [], taxes: null };
  const key = `history/${county.replace(/\W/g, "")}/${id}`;
  const cached = await getJSON(key);
  if (cached && Date.now() - Date.parse(cached.at) < TTL) return cached;
  try {
    const r = await fetcher(id);
    const entry = { at: new Date().toISOString(), status: "ok", ...r };
    await setJSON(key, entry);
    return entry;
  } catch (e) {
    if (cached) return cached; // stale is better than nothing
    return { status: "unavailable", sales: [], taxes: null, error: e.message };
  }
}
