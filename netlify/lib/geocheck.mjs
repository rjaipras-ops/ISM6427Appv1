// Wrong MLS map points.
//
// Listing agents type the map point into the MLS, and a few are far from the home (Dec 18, 2026:
// a Fort Lauderdale townhouse sat in the ocean off Cape Canaveral, 242 km north). A wrong point
// also gives the home the wrong flood zone, schools, places and public records.
//
// A scheduled function (idx-geocheck-scheduled.mjs) checks listings that sit unusually far from the
// other listings in their ZIP code, farthest first; the sync then marks the wrong ones NoPin in the index. The check finds the county parcel with the listing's own MLS parcel
// number (Florida DOR statewide layer). When that parcel is in the listing's ZIP area and the MLS
// point is more than 2 km from it, the MLS point is wrong, and the listing is shown without a map pin (NoPin flag),
// found only by searching its address. Placing the pin on the county parcel instead would change
// MLS data, which is an open IDX question (knowledge/idx-compliance-expert/open-questions.md).

import { INDEX_FIELDS } from "./index-format.mjs";
import { parcelPointById } from "./parcels.mjs";
import { getJSON, setJSON } from "./store.mjs";

export const CHECKS_KEY = "geo-checks";
const LAT = INDEX_FIELDS.indexOf("Latitude"), LNG = INDEX_FIELDS.indexOf("Longitude");
const ZIP = INDEX_FIELDS.indexOf("PostalCode"), ADDR = INDEX_FIELDS.indexOf("StreetAddress"), COUNTY = INDEX_FIELDS.indexOf("County");
const MIN_LISTINGS = 5;   // ZIPs with fewer listings have no reliable middle
const MIN_KM = 8;         // never flag a listing closer than this to its ZIP's middle...
const SPREAD_TIMES = 4;   // ...or closer than 4x the ZIP's typical distance (large rural ZIPs)
const WRONG_KM = 2;       // MLS point this far from its own parcel: wrong
const RECHECK_DAYS = 30;  // retry listings the parcel layer couldn't settle
const PARALLEL = 4;       // lookups at a time

export const km = (lat1, lng1, lat2, lng2) => {
  const t = Math.PI / 180;
  return 6371 * Math.hypot((lng2 - lng1) * t * Math.cos(((lat1 + lat2) / 2) * t), (lat2 - lat1) * t);
};
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
export const pointKey = (lat, lng) => `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
const zip5 = (z) => String(z ?? "").trim().slice(0, 5);

/** The middle of each ZIP's listings, and how far a listing may be from it: Map(zip -> { lat, lng, limit }). */
export function zipCenters(index) {
  const by = new Map();
  for (const row of Object.values(index)) {
    const z = zip5(row[ZIP]);
    if (!/^\d{5}$/.test(z) || !Number.isFinite(row[LAT]) || !Number.isFinite(row[LNG])) continue;
    (by.get(z) || by.set(z, []).get(z)).push([row[LAT], row[LNG]]);
  }
  const out = new Map();
  for (const [z, pts] of by) {
    if (pts.length < MIN_LISTINGS) continue;
    const lat = median(pts.map((p) => p[0])), lng = median(pts.map((p) => p[1]));
    const spread = median(pts.map((p) => km(p[0], p[1], lat, lng)));
    out.set(z, { lat, lng, limit: Math.max(MIN_KM, SPREAD_TIMES * spread) });
  }
  return out;
}

/** Is this point unusually far from the other listings in its ZIP? */
export function isOutlier(lat, lng, zip, centers) {
  const c = centers.get(zip5(zip));
  return !!c && km(lat, lng, c.lat, c.lng) > c.limit;
}

const houseNumber = (s) => { const m = String(s || "").trim().match(/^(\d+)\b/); return m && Number(m[1]) > 0 ? m[1] : ""; };

/**
 * Compares an MLS point with the county parcel that has the listing's MLS parcel number.
 * Returns "wrong" (the parcel is in the listing's ZIP area and the MLS point is far from it),
 * "ok" (the point is on or near its parcel: the ZIP is what's off) or "unknown".
 */
export function judge({ lat, lng, zip, address }, parcel, centers) {
  if (!parcel) return "unknown";
  // Distance from the MLS point to the parcel (to its outline's box, so a point on a large lot counts as on it).
  const [s, w, n, e] = parcel.box || [parcel.lat, parcel.lng, parcel.lat, parcel.lng];
  if (km(lat, lng, Math.min(Math.max(lat, s), n), Math.min(Math.max(lng, w), e)) <= WRONG_KM) return "ok";
  const c = centers.get(zip5(zip));
  if (!c || km(parcel.lat, parcel.lng, c.lat, c.lng) > c.limit) return "unknown"; // the parcel doesn't fit the ZIP either
  // A mistyped MLS parcel number would point at another home: where both have a house number, they must agree.
  const a = houseNumber(address), b = houseNumber(parcel.situs);
  if (a && b && a !== b) return "unknown";
  return "wrong";
}

/** Was this listing's current MLS point found to be wrong? */
export const isWrongPoint = (checks, key, lat, lng) => checks?.[key]?.v === "wrong" && checks[key].pt === pointKey(lat, lng);

/**
 * Checks listings far from their ZIP until `deadline`. `parcelNumberFor(key)` returns the MLS parcel
 * number (or null). Returns { checked, wrong: [keys whose point is wrong] }; results are saved.
 */
export async function checkLocations(index, deadline, { parcelNumberFor, lookup = parcelPointById } = {}) {
  const checks = (await getJSON(CHECKS_KEY)) || {};
  const centers = zipCenters(index);
  const now = Date.now();
  const due = [];
  for (const [key, row] of Object.entries(index)) {
    const z = centers.get(zip5(row[ZIP]));
    if (!z) continue;
    const d = km(row[LAT], row[LNG], z.lat, z.lng);
    if (!(d > z.limit)) continue;
    const c = checks[key], pt = pointKey(row[LAT], row[LNG]);
    if (c && c.pt === pt && (c.v !== "unknown" || now - Date.parse(c.at) < RECHECK_DAYS * 864e5)) continue;
    due.push([key, d]);
  }
  due.sort((a, b) => b[1] - a[1]); // farthest off first
  const wrong = [];
  let checked = 0, next = 0;
  const worker = async () => {
    while (next < due.length && Date.now() < deadline) {
      const key = due[next++][0];
      const row = index[key];
      let v = "unknown";
      try {
        const id = await parcelNumberFor(key);
        if (id && Date.now() < deadline) {
          const parcel = await lookup(id, row[COUNTY]);
          v = judge({ lat: row[LAT], lng: row[LNG], zip: row[ZIP], address: row[ADDR] }, parcel, centers);
        }
      } catch { continue; } // the MLS or the parcel layer is slow: try again next run
      checks[key] = { pt: pointKey(row[LAT], row[LNG]), v, at: new Date().toISOString() };
      if (v === "wrong") wrong.push(key);
      checked++;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  // Forget listings that left the index.
  for (const key of Object.keys(checks)) if (!index[key] && checks[key].v !== "wrong") delete checks[key];
  if (checked) await setJSON(CHECKS_KEY, checks);
  return { checked, wrong, due: due.length };
}

let memo = { at: 0, checks: null };
/** The saved results, re-read at most every 5 minutes (for the listing page). */
export async function savedChecks() {
  if (!memo.checks || Date.now() - memo.at > 5 * 60e3) memo = { at: Date.now(), checks: (await getJSON(CHECKS_KEY)) || {} };
  return memo.checks;
}
