// What a listing's server-made page (/homes/…, netlify/lib/seo.mjs) says beyond the basic facts: the description, open
// houses, flood zone, ground elevation, parks and traffic, zoned schools, and other homes for sale nearby. Search engines
// read this page without calling /api/, and visitors read it while the app loads.
//
// The same information the app's listing page shows, with the same sources named. Left out on purpose, because they
// are open questions for BeachesMLS (knowledge/idx-compliance-expert/open-questions.md): county values, last sale
// prices and dates, and anything that compares the price with other homes.
//
// Only saved data is read: no MLS or outside request, so a crawler's visit costs almost nothing. What isn't saved, or
// is slow to read, is left out.

import { getJSON, readIndex } from "./store.mjs";
import { INDEX_FIELDS, INDEX_FLAGS } from "./index-format.mjs";
import { loadFlood } from "./flood.mjs";
import { loadPlaces, forListing } from "./places.mjs";
import { loadSchools, schoolsForListing } from "./schools.mjs";
import { savedOpenHouses } from "./openhouses.mjs";
import { savedElevation } from "./elevation.mjs";
import { openHouseFrom } from "../../js/openhouse.js";

const WAIT_MS = 2500;
const soon = (p) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(() => r(null), WAIT_MS).unref?.())]);

// Open houses change at most once an hour; a warm function keeps them 10 minutes.
let openMemo = { at: 0, data: null };
async function openHouses() {
  if (!openMemo.data || Date.now() - openMemo.at > 10 * 60e3) openMemo = { at: Date.now(), data: await savedOpenHouses() };
  return openMemo.data;
}

/** The saved description, only when it is from the listing's current version. */
async function savedRemarks(l) {
  const d = (await getJSON(`listing/${l.ListingKey}`))?.listing;
  // Compared as times: the MLS writes "…35.000Z", the listing index "…35Z".
  return d && Date.parse(d.ModificationTimestamp) === Date.parse(l.ModificationTimestamp) ? String(d.demo?.PublicRemarks || "").trim() || null : null;
}

const COL = Object.fromEntries(INDEX_FIELDS.map((f, i) => [f, i]));
const bit = (f) => 1 << INDEX_FLAGS.indexOf(f);
/** The nearest homes for sale, like this one (homes with homes, land with land): index rows as [key, row]. */
export function nearbyRows(index, l, n = 6) {
  const land = l.PropertyType === "Land", skip = bit("AddressHidden") | bit("NoPin");
  const lat = Number(l.Latitude), lng = Number(l.Longitude);
  if (l.NoPin || !lat || !lng) return [];
  const best = [], squash = Math.cos((lat * Math.PI) / 180);
  for (const key in index) {
    const r = index[key], dy = r[COL.Latitude] - lat;
    if (dy > 0.05 || dy < -0.05 || key === l.ListingKey) continue; // about 3.5 miles
    const dx = (r[COL.Longitude] - lng) * squash;
    if (dx > 0.05 || dx < -0.05 || r[r.length - 1] & skip) continue;
    if ((r[COL.PropertyType] === "Land") !== land || r[COL["demo.StandardStatus"]] !== "Active" || !(r[COL.ListPrice] >= (land ? 5000 : 10000))) continue;
    const d = dx * dx + dy * dy;
    if (best.length === n && d >= best[n - 1][0]) continue;
    best.push([d, key, r]);
    best.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? 1 : -1));
    if (best.length > n) best.pop();
  }
  return best.map(([, key, r]) => [key, r]);
}

/** Everything saved about one listing. Never throws; missing parts are null. */
export async function listingExtras(l) {
  // The seller hid the address: the page is kept out of search engines, so it stays short.
  if (l.AddressHidden) return {};
  const pin = !l.NoPin; // a wrong MLS map point: nothing that depends on the location
  const [remarks, open, flood, places, schools, elevation, index] = await Promise.all([
    soon(savedRemarks(l)), soon(openHouses()),
    pin && soon(loadFlood()), pin && soon(loadPlaces()), pin && soon(loadSchools()), pin && soon(savedElevation(l.Latitude, l.Longitude)),
    soon(readIndex()),
  ]);
  const near = places && forListing(places, l.ListingKey), zoned = schools ? schoolsForListing(schools, l.ListingKey) : [];
  return {
    remarks,
    openHouse: openHouseFrom(open?.[l.ListingKey], l.County),
    floodZone: flood?.zones?.[l.ListingKey] || null,
    elevation: elevation || null,
    places: near?.known ? { ...near, busyAadt: places.busyAadt || 10000 } : null,
    schools: zoned.length ? { year: schools.gradesYear, rows: zoned } : null,
    nearby: index ? nearbyRows(index, l) : [],
  };
}
