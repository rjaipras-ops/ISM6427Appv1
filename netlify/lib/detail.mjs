// Full details for one listing (remarks, every photo, office contact), fetched from
// Spark when a listing is opened and cached for one sync interval, so photos and
// details on the listing page are always current. Public parcel records are looked
// up separately (getParcel) because the state parcel server can take 20+ seconds.

import { idxConfig, ACTIVE } from "./config.mjs";
import { sparkGet, RESO_SELECT, qs } from "./spark.mjs";
import { normalizeListing } from "./normalize.mjs";
import { getJSON, setJSON, updateJSON, del, readIndex } from "./store.mjs";
import { lookupParcel, stillFits } from "./parcels.mjs";
import { INDEX_FIELDS, INDEX_FLAGS, toRow } from "./index-format.mjs";
import { savedChecks, isWrongPoint } from "./geocheck.mjs";
import { HIDDEN_KEY, addressHiddenIn, restrict, clearPages, recordHome } from "./visibility.mjs";
import { addressOf } from "../../js/place.js";

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

// Structure details shown on the listing page (standard RESO fields; skipped if the feed lacks them).
const DETAIL_EXTRA = ["Roof", "FoundationDetails", "WindowFeatures"];
let extrasOffUntil = 0;

export async function fetchRecord(key) {
  const cfg = idxConfig();
  if (cfg.mock) {
    if (!cfg.sampleData) return null;
    const { mockRecords } = await import("./mock.mjs");
    return mockRecords().find((r) => r.ListingKey === key) || null;
  }
  try {
    if (cfg.flavor === "reso") {
      const get = (fields) => sparkGet(`${cfg.baseUrl}/Property('${encodeURIComponent(key)}')?${qs({ $select: fields.join(","), $expand: "Media" })}`);
      if (Date.now() > extrasOffUntil) {
        try { return await get([...RESO_SELECT, ...DETAIL_EXTRA]); } catch (e) {
          if (!/Spark API 400/.test(e.message)) throw e;
          extrasOffUntil = Date.now() + 6 * 3600e3; // the feed doesn't know one of the extra fields
          console.warn("[detail] extra structure fields not available:", e.message.slice(0, 160));
        }
      }
      return await get(RESO_SELECT);
    }
    const json = await sparkGet(`${cfg.baseUrl}/listings/${encodeURIComponent(key)}?_expand=PrimaryPhoto,Photos`);
    const r = (json.D || json.d)?.Results?.[0];
    return r ? { ...r.StandardFields, ListingKey: r.StandardFields?.ListingKey || r.Id } : null;
  } catch (e) {
    if (/Spark API 404/.test(e.message)) return null;
    throw e;
  }
}

/** The MLS parcel number of one listing: from the cached listing page, else one small MLS request. */
export async function fetchParcelNumber(key, { deadline } = {}) {
  const cached = (await getJSON(`listing/${key}`))?.listing;
  if (cached) return cached.ParcelNumber || null;
  const cfg = idxConfig();
  if (cfg.mock) return null;
  try {
    if (cfg.flavor === "reso") {
      const r = await sparkGet(`${cfg.baseUrl}/Property('${encodeURIComponent(key)}')?${qs({ $select: "ListingKey,ParcelNumber" })}`, { attempts: 2, deadline });
      return r?.ParcelNumber ? String(r.ParcelNumber).trim() : null;
    }
    return (await fetchRecord(key))?.ParcelNumber || null;
  } catch (e) {
    if (/Spark API 404/.test(e.message)) return null;
    throw e;
  }
}

/**
 * The listing's description for its server-made page (/homes/…): the saved one, else one small MLS request (text only, no
 * photos), saved so the next visit needs none. Null when it can't be had in time; "" when the broker gave none.
 * After an MLS error nothing is asked for 2 minutes, so a crawler can't add to the MLS's trouble.
 */
let aboutOffUntil = 0;
export async function fetchRemarks(key, modified, { deadline = Date.now() + 2200 } = {}) {
  const same = (t) => Date.parse(t) >= Date.parse(modified); // the same version, or a newer one than the index has yet; compared as times: the MLS writes "…35.000Z", the index "…35Z"
  const [full, about] = await Promise.all([getJSON(`listing/${key}`), getJSON(`about/${key}`)]);
  if (full?.listing && same(full.listing.ModificationTimestamp)) return String(full.listing.demo?.PublicRemarks || "").trim();
  if (about && same(about.modified)) return about.text;
  const cfg = idxConfig();
  if (cfg.mock || cfg.flavor !== "reso" || Date.now() < aboutOffUntil) return null;
  try {
    const r = await sparkGet(`${cfg.baseUrl}/Property('${encodeURIComponent(key)}')?${qs({ $select: "ListingKey,PublicRemarks,ModificationTimestamp,StandardStatus,InternetEntireListingDisplayYN" })}`, { attempts: 1, deadline });
    if (r?.StandardStatus && (r.StandardStatus !== ACTIVE || r.InternetEntireListingDisplayYN === false)) { await purge(key).catch(() => {}); return null; } // heard of it before the sync
    if (r?.StandardStatus !== ACTIVE) return null;
    const text = String(r.PublicRemarks || "").trim();
    await setJSON(`about/${key}`, { modified: r.ModificationTimestamp, text });
    return text;
  } catch (e) {
    if (!/Spark API 404/.test(e.message)) aboutOffUntil = Date.now() + 2 * 60e3;
    return null;
  }
}

const CITY = INDEX_FIELDS.indexOf("City"), NOPIN = 1 << INDEX_FLAGS.indexOf("NoPin");
/** Netlify's copies of the pages go right away; what it doesn't take, the next sync run sends again (state.purgeDue). */
const clearNow = () => clearPages().catch(() => {});

/** Removes a listing that is no longer active/displayable from the index right away. */
async function purge(key) {
  const row = (await readIndex())[key];
  if (!row) return;
  try { await restrict({ off: [key], pages: [[key, row[CITY]]] }); } catch { return; } // pages made earlier must leave it out first (the sync takes it out otherwise)
  // (A sync may be saving at the same moment: only this home is taken out, whatever else changed.)
  let left = null;
  await updateJSON("index", (index) => {
    left = null;
    if (!index?.[key]) return undefined;
    delete index[key];
    left = Object.keys(index).length;
    return index;
  });
  if (left === null) return;
  await updateJSON("state", (state) => (state ? { ...state, activeCount: left, version: (state.version || 0) + 1, purgeDue: true } : undefined));
  await Promise.all([del(`listing/${key}`), del(`parcel/${key}`), del(`land/${key}`), del(`about/${key}`)]);
  await clearNow();
}

/** The seller stopped showing the address, and the page heard of it before the sync did: hidden everywhere right away. */
async function hideAddress(key, rec, listing) {
  const row = (await readIndex())[key];
  await restrict({ hidden: { [key]: recordHome(rec, listing) }, pages: row ? [[key, row[CITY]]] : [] });
  let changed = false;
  if (row) await updateJSON("index", (index) => {
    changed = false;
    if (!index?.[key] || addressHiddenIn(index[key])) return undefined;
    const now = toRow(listing);
    now[now.length - 1] |= index[key][index[key].length - 1] & NOPIN;
    index[key] = now;
    return changed = index;
  });
  if (changed) await updateJSON("state", (state) => (state ? { ...state, version: (state.version || 0) + 1, purgeDue: true } : undefined));
  await Promise.all([del(`parcel/${key}`), del(`land/${key}`)]);
  await clearNow();
}
/** The home of a listing whose address is hidden, asked of the MLS. For the server only. */
export async function hiddenHome(key) {
  const rec = await fetchRecord(key), listing = rec?.ListingKey ? normalizeListing(rec) : null, home = listing && recordHome(rec, listing);
  if (home) await updateJSON(HIDDEN_KEY, (was) => (was && key in was && was[key] !== home ? { ...was, [key]: home } : undefined));
  return home || null;
}

/* ---------- public records (looked up separately; the county server can be slow) ---------- */

const QUEUE = "parcel-queue";

// Bump when the parcel matcher improves, so earlier results (matches included) are redone once.
// 3: uses the MLS parcel number (exact condo unit), so earlier wrong-unit matches are corrected.
// 4: Monroe short parcel numbers, unit check, Indian River ".0" (redoes the Nov 25 results).
// 5: buildings, condos with no unit given, and the street of an MLS parcel number (Dec 24).
// 6: the whole street (NW 10th Ave isn't NE 10th Ave or NW 10th St), and towers.
// 7: a street or unit written another way is fine when the county number, size and year agree (Dec 25). Matches of 6 stay good.
export const MATCH_VERSION = 7;
// Matches are kept; failures are tried again after a week, and anything from an older matcher is checked again: with what's saved
// when that settles it (parcels.mjs stillFits), else looked up. (Looking up every home again made records and sale history wait
// 4 to 20 seconds on the state's server for days, Dec 24.)
export const freshParcel = (c) => Boolean(c && ((c.v === MATCH_VERSION && (c.status === "matched" || Date.now() - Date.parse(c.at) < 7 * 864e5)) || (c.v === 6 && c.status === "matched")));
/** An older match the current rules agree with, saved as such; null = look it up. */
async function keepOld(cached, listing) {
  if (cached?.status !== "matched" || !cached.parcel || !stillFits(listing, cached.parcel)) return null;
  const entry = { ...cached, v: MATCH_VERSION };
  await setJSON(`parcel/${listing.ListingKey}`, entry).catch(() => {});
  return entry;
}

async function listingFromIndex(key, { fetchDetail = true } = {}) {
  const row = (await readIndex())[key];
  if (!row) return null;
  const o = Object.fromEntries(INDEX_FIELDS.map((f, i) => [f, row[i]]));
  const flags = Number(row[INDEX_FIELDS.length]) || 0;
  const base = { ListingKey: key, StreetAddress: o.StreetAddress, UnitNumber: null, ParcelNumber: null, PostalCode: o.PostalCode,
    Longitude: o.Longitude, Latitude: o.Latitude, County: o.County, ListPrice: o.ListPrice, PropertyType: o.PropertyType,
    LivingArea: Number(o.LivingArea) || null, YearBuilt: Number(o["demo.YearBuilt"]) || null, AddressHidden: !!(flags & (1 << INDEX_FLAGS.indexOf("AddressHidden"))) };
  // The unit and the MLS parcel number come from the full listing (cached when its page opens).
  // (The scheduled sync uses only what's cached, so it never waits on the MLS.)
  try {
    const d = fetchDetail ? await withTimeout(getListingDetail(key), 4000) : { listing: (await getJSON(`listing/${key}`))?.listing };
    if (d.listing) Object.assign(base, { UnitNumber: d.listing.UnitNumber || null, ParcelNumber: d.listing.ParcelNumber || null });
  } catch { /* slow or unavailable: match by location and address */ }
  return base;
}

// Owner name stays off MLS listings (BeachesMLS rule 20.3.8) unless explicitly allowed. Asked when a record is saved and
// again when it's given out, so turning it off also covers the ones saved while it was on.
const showOwner = () => process.env.IDX_SHOW_OWNER === "true";
const given = ({ status, parcel }) => ({ status, parcel: parcel && !showOwner() ? { ...parcel, Owner: null } : parcel });

async function lookupAndCache(listing, ms, later) {
  const includeOwner = showOwner();
  const work = lookupParcel(listing, { includeOwner }).then(async (r) => {
    const entry = { at: new Date().toISOString(), v: MATCH_VERSION, status: r.status, parcel: r.parcel };
    await setJSON(`parcel/${listing.ListingKey}`, entry);
    return entry;
  });
  // The page stops waiting after a while, but the answer is still saved when it comes: the page asks again shortly.
  later?.(work.catch(() => {}));
  return withTimeout(work, ms);
}

/**
 * Did the seller choose not to show this home's address? Hidden when anything we have says so: the sync's own short list
 * of hidden addresses (visibility.mjs), or the full listing saved for the page. Without that list: the listings index,
 * which is a big file.
 */
async function addressHidden(key) {
  const [d, list] = await Promise.all([getJSON(`listing/${key}`).catch(() => null), getJSON(HIDDEN_KEY).catch(() => null)]);
  return Boolean(d?.listing?.AddressHidden) || (list ? key in list : addressHiddenIn((await readIndex())[key]));
}
/** The listing as browsers may get it: nothing that gives a hidden address away. */
const forPage = (l, hidden) => (l && (hidden || l.AddressHidden)
  ? { ...l, AddressHidden: true, StreetAddress: "Address withheld", UnparsedAddress: `Address withheld, ${addressOf(l, { street: false, zip: false })}`, UnitNumber: null, ParcelNumber: null } : l);

/** Returns { status: "matched" | "no_match" | "ambiguous" | "unit_not_found" | "pending", parcel }. */
export async function getParcel(key, { later } = {}) {
  const [cached, hidden] = await Promise.all([getJSON(`parcel/${key}`), addressHidden(key)]);
  // County records would give the address away, also ones saved before the seller chose to hide it.
  if (hidden) { if (cached) await Promise.all([del(`parcel/${key}`), del(`land/${key}`)]); return { status: "no_match", parcel: null }; }
  if (freshParcel(cached)) return given(cached);
  const listing = await listingFromIndex(key);
  if (!listing) return { status: "gone", parcel: null };
  if (listing.AddressHidden) return { status: "no_match", parcel: null };
  const kept = await keepOld(cached, listing);
  if (kept) return given(kept);
  try {
    return given(await lookupAndCache(listing, 8000, later));
  } catch {
    // Too slow right now: queue it for the next scheduled sync run.
    await updateJSON(QUEUE, (q) => ((q || []).includes(key) ? undefined : [...(q || []), key].slice(-500)));
    return { status: "pending", parcel: null };
  }
}

/** Called by the sync with leftover time: look up queued parcels. */
export async function warmParcels(deadline) {
  const q = (await getJSON(QUEUE)) || [], all = q.length;
  if (!all) return 0;
  const tried = [...q];
  let done = 0;
  while (q.length && Date.now() < deadline - 2000) {
    const key = q[0];
    const listing = await listingFromIndex(key, { fetchDetail: false });
    try {
      const saved = await getJSON(`parcel/${key}`);
      if (listing && !listing.AddressHidden && !(await addressHidden(key)) && !freshParcel(saved) && !(await keepOld(saved, listing))) await lookupAndCache(listing, Math.max(1000, deadline - Date.now() - 1000));
      q.shift();
      done++;
    } catch {
      break; // still slow; keep it queued
    }
  }
  if (done) await updateJSON(QUEUE, (now) => (now || []).filter((k) => !tried.slice(0, done).includes(k))); // (more may have been added meanwhile)
  return done;
}

/** getListingDetail() for a page: the most restrictive address setting wins. */
export async function listingForPage(key) {
  const r = await getListingDetail(key);
  return r.listing ? { listing: forPage(r.listing, await addressHidden(key)) } : r;
}
/** Returns { listing } or { gone: true }. For the server's own use; pages get listingForPage(). */
export async function getListingDetail(key) {
  const cfg = idxConfig();
  const cached = await getJSON(`listing/${key}`);
  let listing = cached && Date.now() - Date.parse(cached.fetchedAt) < cfg.intervalMinutes * 60e3 ? cached.listing : null;
  if (!listing) {
    const rec = await fetchRecord(key);
    if (rec && !rec.ListingKey) throw new Error("The MLS answer had no listing in it"); // (not the same as "no longer listed")
    listing = rec ? normalizeListing(rec, { syncedAt: new Date().toISOString() }) : null;
    // Its MLS map point was found to be far from the home (geocheck.mjs): shown without a map, like the search page.
    if (listing && isWrongPoint(await savedChecks().catch(() => ({})), key, listing.Latitude, listing.Longitude)) listing.NoPin = true;
    if (!listing || listing.demo.StandardStatus !== ACTIVE) {
      await purge(key);
      return { gone: true };
    }
    if (listing.AddressHidden && !(key in ((await getJSON(HIDDEN_KEY).catch(() => null)) || {}))) {
      // (Not saved here when that fails: the next one to open it tries again. This page hides the address either way.)
      try { await hideAddress(key, rec, listing); } catch (e) { console.warn("[detail] a hidden address couldn't be noted:", e.message.slice(0, 120)); return { listing }; }
    }
    await setJSON(`listing/${key}`, { fetchedAt: new Date().toISOString(), listing });
  }
  return { listing };
}
