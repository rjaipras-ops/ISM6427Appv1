// Parks and busy roads near each listing (worked out by the daily job, scripts/records/sources/places.mjs,
// and sent with the record check report). Public data:
//   near: { [ListingId]: [parkMeters|null, parkNameIndex|null, busyRoadMeters|null, carsPerDay|null] }
//   parkNames: [name, ...]   (OpenStreetMap, © OpenStreetMap contributors, ODbL: credit shown on the site)
// null = nothing within the distance the job looks (2 miles for parks, 1 km for busy roads).
//
// Key (Netlify Blobs): places/near  { date, sources, busyAadt, near, parkNames }

import { getJSON, setJSON } from "./store.mjs";

const num = (v, max) => (v === null || v === undefined ? null : Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Math.round(Number(v)) : undefined);

/** Checks and stores the places part of an uploaded report. Returns the number of listings stored. */
export async function savePlaces(data) {
  if (!data || typeof data !== "object" || !data.near || typeof data.near !== "object" || !Array.isArray(data.parkNames)) return 0;
  const parkNames = data.parkNames.slice(0, 50000).map((s) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").slice(0, 80));
  const near = {};
  let n = 0;
  for (const [id, v] of Object.entries(data.near)) {
    if (n >= 120000) break;
    const key = String(id).slice(0, 40);
    if (!key || !Array.isArray(v) || v.length !== 4) continue;
    const p = num(v[0], 10000), pi = num(v[1], parkNames.length - 1), r = num(v[2], 10000), a = num(v[3], 2e6);
    if ([p, pi, r, a].includes(undefined) || (p === null) !== (pi === null) || (r === null) !== (a === null)) continue;
    near[key] = [p, pi, r, a]; n++;
  }
  if (!n) return 0; // an empty upload (a source down all day) must not wipe what we have
  const sources = { parks: String(data.sources?.parks || "").slice(0, 120), roads: String(data.sources?.roads || "").slice(0, 120) };
  await setJSON("places/near", { date: String(data.date || "").slice(0, 10), sources, busyAadt: num(data.busyAadt, 1e6) || 10000, near, parkNames });
  memo = { at: 0, data: null };
  return n;
}

let memo = { at: 0, data: null };
export async function loadPlaces() {
  if (memo.data && Date.now() - memo.at < 10 * 60000) return memo.data;
  const d = (await getJSON("places/near").catch(() => null)) || { date: null, sources: {}, busyAadt: 10000, near: {}, parkNames: [] };
  memo = { at: Date.now(), data: d };
  return d;
}

/** Compact form for the browser's filters: { [ListingId]: [parkMeters|null, busyRoadMeters|null] }. */
export function compact(d) {
  const out = {};
  for (const [id, v] of Object.entries(d.near || {})) out[id] = [v[0], v[2]];
  return out;
}

/** One listing: { known, park: { name, meters } | null, road: { carsPerDay, meters } | null }. */
export function forListing(d, id) {
  const v = d.near?.[String(id).slice(0, 40)];
  if (!v) return { known: false, park: null, road: null };
  return {
    known: true,
    park: v[0] === null ? null : { name: d.parkNames?.[v[1]] || "A park", meters: v[0] },
    road: v[2] === null ? null : { carsPerDay: v[3], meters: v[2] },
  };
}
