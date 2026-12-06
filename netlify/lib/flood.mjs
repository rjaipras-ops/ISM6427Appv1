// FEMA flood zones for listings (looked up by the daily job, scripts/records/sources/flood.mjs, and
// sent with the record check report). Public data: { [ListingId]: zone } where zone is a FEMA code
// ("X", "X0.2" for shaded X, "AE", "VE", "A", "AH", "AO", "D"...) or "" when FEMA maps no zone there.
//
// Key (Netlify Blobs): flood/zones  { date, source, zones }

import { getJSON, setJSON } from "./store.mjs";

const ZONE = /^[A-Z0-9.]{0,8}$/;

/** Checks and stores the flood part of an uploaded report. Returns the number of listings stored. */
export async function saveFlood(data) {
  if (!data || typeof data !== "object" || !data.zones || typeof data.zones !== "object") return 0;
  const zones = {};
  let n = 0;
  for (const [id, z] of Object.entries(data.zones)) {
    if (n >= 120000) break;
    const key = String(id).slice(0, 40), zone = String(z ?? "").toUpperCase();
    if (!key || !ZONE.test(zone)) continue;
    zones[key] = zone; n++;
  }
  // An empty upload (FEMA down all day) must not wipe what we have.
  if (!n) return 0;
  await setJSON("flood/zones", { date: String(data.date || "").slice(0, 10), source: String(data.source || "").slice(0, 120), zones });
  memo = { at: 0, data: null };
  return n;
}

let memo = { at: 0, data: null };
export async function loadFlood() {
  if (memo.data && Date.now() - memo.at < 10 * 60000) return memo.data;
  const d = (await getJSON("flood/zones").catch(() => null)) || { date: null, source: null, zones: {} };
  memo = { at: Date.now(), data: d };
  return d;
}

/** Plain-language risk for a zone code (for the listing page). */
export function floodRisk(zone) {
  if (!zone) return null;
  if (zone === "X") return "minimal";
  if (zone === "X0.2") return "moderate";
  if (zone === "D") return "undetermined";
  return "high"; // A and V zones: special flood hazard areas
}
