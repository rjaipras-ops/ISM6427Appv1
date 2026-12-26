// IDX sync engine.
//
// Phases (stored in the "state" blob so work resumes across runs):
//   initial    page through every active listing (first run, or after switching mock ↔ live)
//   delta      only listings modified or re-photographed since lastSyncTimestamp (5-min overlap);
//              anything no longer Active is removed immediately (off-market purge)
//   reconcile  once a day: list the keys of every active listing and remove index entries that
//              are gone (deleted, withdrawn without an update, or opted out of IDX). When many are missing at once,
//              only homes missing from two complete checks, an hour or more apart, are removed.
//
// Every run also keeps track of which tour reviews may be shown (visibility.mjs), and once a day removes tour requests
// past their retention period (leads.mjs).
//
// Each run stops before `budgetMs` (scheduled functions are cut off at 30 s) and saves a
// resume cursor; the next run continues. The index and state are saved together at the end
// of each run, so a run that's cut off just repeats a little work next time.

import { idxConfig, ACTIVE } from "./config.mjs";
import { firstPageUrl, fetchPage } from "./spark.mjs";
import { normalizeListing, capDirections } from "./normalize.mjs";
import { INDEX_SCHEMA } from "./index-format.mjs";
import { RemarksWriter } from "./remarks.mjs";
import { getState, setState, getIndex, setIndex, getJSON, setJSON, del, flDay } from "./store.mjs";
import { toRow, INDEX_FIELDS, INDEX_FLAGS } from "./index-format.mjs";
const NOPIN_BIT = 1 << INDEX_FLAGS.indexOf("NoPin"), HIDDEN_BIT = 1 << INDEX_FLAGS.indexOf("AddressHidden");
import { warmParcels, fetchParcelNumber } from "./detail.mjs";
import { saveHidden, syncHomes, restrict, recordHome, clearPages, clearing, OFF_KEY, OFF_SLACK } from "./visibility.mjs";
import { cleanLeads } from "./leads.mjs";
import { isWrongPoint, CHECKS_KEY } from "./geocheck.mjs";
import { refreshOpenHouses, OPEN_EVERY_MS, OPEN_KEY } from "./openhouses.mjs";

const OVERLAP_MS = 5 * 60 * 1000;
const INDEX_STREET = INDEX_FIELDS.indexOf("StreetAddress");
const INDEX_CITY = INDEX_FIELDS.indexOf("City");
const INDEX_LAT = INDEX_FIELDS.indexOf("Latitude"), INDEX_LNG = INDEX_FIELDS.indexOf("Longitude");
const RUN_MAX_MS = 32000;
// A daily check that would remove more homes than this (the larger of the two) has to be confirmed home by home. Homes
// that sell or are withdrawn are removed within a minute by the delta runs, so few are left for the daily check.
const DROP_MIN = 20, DROP_SHARE = 0.01;
const MISSING_KEY = "reconcile-missing"; // the homes missing from the last check that wasn't acted on
const RECHECK_MS = 3600e3;
const SAFETY_MS = 7000; // leaves time to write the index and description shards

const log = (...a) => console.log("[IDX]", ...a);

function freshState(mode) {
  return {
    mode, phase: "initial", next: null, lastSyncTimestamp: null, runStartedAt: null, schema: INDEX_SCHEMA,
    initialCompletedAt: null, lastReconcileAt: null, activeCount: 0, lastRun: null, version: 0,
  };
}

/** Is a sync due? (Always true while a multi-run phase is in progress.) */
export function isDue(state, cfg = idxConfig()) {
  if (state.mode !== (cfg.mock ? "mock" : "live")) return true;
  if (state.phase !== "idle") return true;
  if (state.schema !== INDEX_SCHEMA) return true;
  const last = Date.parse(state.lastRun?.finishedAt || 0);
  return Date.now() - last >= cfg.intervalMinutes * 60 * 1000;
}

// What keyword search looks through: the description plus a few descriptive MLS fields.
const asText = (v) => (Array.isArray(v) ? v.join(" ") : v == null ? "" : String(v));
function searchText(rec) {
  return [rec.PublicRemarks, rec.SubdivisionName, rec.ArchitecturalStyle, rec.View, rec.WaterfrontFeatures,
    rec.ConstructionMaterials, rec.SecurityFeatures, rec.ParkingFeatures, rec.LotFeatures,
    rec.Storm_sp_Protection_sp_Details_co_Storm_sp_Protection_sp_Details,
    rec.Boat_sp_and_sp_Dock_sp_Features_co_Boat_sp_and_sp_Dock_sp_Features].map(asText).join(" ");
}

async function removeListing(index, key, remarks) {
  if (!index[key]) return false;
  delete index[key];
  await remarks?.remove(key);
  await Promise.all([del(`listing/${key}`), del(`parcel/${key}`), del(`land/${key}`), del(`about/${key}`)]);
  return true;
}

/** Clears the pages that Netlify still has to clear; the ones it doesn't take are tried again a minute later. */
async function clearNow() {
  const n = await clearPages().catch((e) => { log("pages not cleared:", e.message); return -1; });
  if (n > 0) log(`${n} page tag(s) cleared: a seller stopped showing the address or the listing`);
  else if (n < 0) log("pages not cleared yet: trying again in a few minutes");
}

/** Runs (part of) a sync. Returns a summary of what happened. */
export async function runSync({ budgetMs, force = false, reason = "scheduled" } = {}) {
  const cfg = idxConfig();
  const mode = cfg.mock ? "mock" : "live";
  const started = Date.now();
  const hardDeadline = started + (budgetMs ?? cfg.budgetMs);
  const deadline = hardDeadline - SAFETY_MS;
  // Test mode with sample data turned off: nothing to do (the public site shows "coming soon").
  if (cfg.mock && !cfg.sampleData) return { skipped: true, reason: "feed not configured", state: await getState() };
  let state = await getState();

  if (state.mode !== mode) {
    log(`mode changed (${state.mode || "none"} → ${mode}); rebuilding the index`);
    await setIndex({});
    state = freshState(mode);
  }
  if (!force && !isDue(state, cfg)) {
    if (state.purgeDue) await clearNow(); // Netlify didn't take it last time
    return { skipped: true, reason: "not due", state };
  }
  // Another run is still working (Netlify stops one after 30 s): two at once read the same pages twice and undo each
  // other's progress (seen live on Dec 23, 2026).
  // (A forced run waits too, except while the site shows sample listings.)
  if (!(force && cfg.mock) && state.lastAttemptAt && state.lastAttemptAt !== state.lastRun?.startedAt && started - Date.parse(state.lastAttemptAt) < RUN_MAX_MS) return { skipped: true, reason: "already running", state };

  if (cfg.mock) {
    log("MOCK MODE: SPARK_API_BEARER_TOKEN is not set. Serving sample listings; no MLS data is being fetched.");
    const { mockRecords, mockOpenHouses } = await import("./mock.mjs");
    const now = new Date().toISOString();
    const index = {};
    for (const rec of mockRecords()) {
      const l = normalizeListing(rec, { syncedAt: now });
      if (l && l.demo.StandardStatus === ACTIVE) index[l.ListingKey] = toRow(l);
    }
    const remarks = new RemarksWriter();
    for (const rec of mockRecords()) if (index[String(rec.ListingKey)]) await remarks.set(String(rec.ListingKey), searchText(rec));
    await remarks.flush();
    await setIndex(index);
    await setJSON(OPEN_KEY, { at: now, homes: mockOpenHouses(index) });
    state = {
      ...state, mode, phase: "idle", next: null, lastSyncTimestamp: now, initialCompletedAt: state.initialCompletedAt || now,
      lastReconcileAt: now, activeCount: Object.keys(index).length, version: (state.version || 0) + 1,
      lastRun: { startedAt: new Date(started).toISOString(), finishedAt: now, reason, phase: "mock", fetched: 0, upserted: Object.keys(index).length, removed: 0, ms: Date.now() - started, error: null },
    };
    await setState(state);
    await syncHomes(index, state, { hidden: await saveHidden(index), deadline: hardDeadline }).catch((e) => log("reviews' homes not updated:", e.message));
    await warmParcels(deadline).catch(() => 0);
    return { ok: true, state };
  }

  // New fields added to the index: refresh every listing (the current index stays up meanwhile).
  // (An in-progress first load restarts too, since its saved next-page links ask for the old fields.)
  if ((state.phase === "idle" || state.phase === "initial") && state.schema !== INDEX_SCHEMA && !cfg.mock) {
    log(`index schema ${state.schema || 1} → ${INDEX_SCHEMA}: refreshing all listings`);
    state.schema = INDEX_SCHEMA;
    state.phase = "initial";
    state.next = null;
    state.runStartedAt = new Date().toISOString();
  }
  // Pick the phase for this run.
  if (state.phase === "idle") {
    const reconcileDue = !state.lastReconcileAt || Date.now() - Date.parse(state.lastReconcileAt) >= cfg.reconcileHours * 3600e3;
    state.phase = state.lastSyncTimestamp ? (reconcileDue ? "reconcile" : "delta") : "initial";
    state.next = null;
    state.runStartedAt = new Date().toISOString();
  }
  if (!state.runStartedAt) state.runStartedAt = new Date().toISOString();
  // Record the attempt up front, so the status page shows runs even if one is cut off.
  state.lastAttemptAt = new Date(started).toISOString();
  await setState(state);

  const index = await getIndex(), baseVersion = state.version || 0;
  // Once: addresses saved before Dec 23 2026 said "Nw 14th Avenue". Corrected in place, without asking the MLS again.
  const fixCaps = !state.streetCaps;
  if (fixCaps) for (const row of Object.values(index)) row[INDEX_STREET] = capDirections(row[INDEX_STREET]);
  state.streetCaps = true;
  const geoChecks = (await getJSON(CHECKS_KEY)) || {}; // MLS map points found to be wrong (geocheck.mjs)
  const remarks = new RemarksWriter(); // searchable descriptions (see remarks.mjs)
  const stats = { fetched: 0, upserted: 0, removed: 0, pages: 0 }, hiddenKeys = {};
  // Told to visibility.mjs restrict() before anything is saved: `off` every listing that left the site, `nowHidden` the ones
  // that hid their address, `withheld` [listing, city] the ones whose seller asked for it (Netlify's saved copies are cleared).
  const withheld = [], off = new Set(), nowHidden = {};
  // Listings whose MLS map point was found to be wrong (idx-geocheck-scheduled.mjs) stay on the site without a map pin
  // (NoPin flag): found by searching the address, never on the map. The next sync with a fixed point clears it.
  for (const [key, row] of Object.entries(index)) {
    if (isWrongPoint(geoChecks, key, row[INDEX_LAT], row[INDEX_LNG])) row[row.length - 1] |= NOPIN_BIT;
  }
  // The daily check removes every home it didn't see, so it may only go on with the homes seen so far in hand. If they
  // are missing or from another check (a run was cut off), it starts over: on Dec 23 2026 a test showed homes still for
  // sale disappearing here.
  let seen = null;
  if (state.phase === "reconcile") {
    const saved = state.next ? await getJSON("reconcile-keys") : null;
    if (state.next && !(saved?.run === state.runStartedAt && Array.isArray(saved.keys))) {
      log("daily check: the homes seen so far are missing, starting it over");
      state.next = null;
      state.runStartedAt = new Date().toISOString();
    }
    seen = new Set(state.next ? saved.keys : []);
  }
  let url = state.next || (
    state.phase === "initial" ? firstPageUrl("active")
    : state.phase === "delta" ? firstPageUrl("changed", { since: new Date(Date.parse(state.lastSyncTimestamp) - OVERLAP_MS).toISOString() })
    : firstPageUrl("keys")
  );
  const phase = state.phase;
  let error = null;
  let finished = false;

  try {
    while (url && Date.now() < deadline) {
      const { records, next } = await fetchPage(url, { deadline: hardDeadline });
      stats.pages++;
      stats.fetched += records.length;
      const syncedAt = new Date().toISOString(), changed = [];
      for (const rec of records) {
        if (phase === "reconcile") { if (rec.ListingKey) seen.add(String(rec.ListingKey)); continue; }
        const key = String(rec.ListingKey);
        const l = normalizeListing(rec, { syncedAt });
        if (l && l.demo.StandardStatus === ACTIVE) {
          if (isWrongPoint(geoChecks, key, l.Latitude, l.Longitude)) l.NoPin = true;
          // The seller stopped showing the address: the county record saved for it would still give it away.
          if (l.AddressHidden && index[key] && !((index[key][index[key].length - 1] || 0) & HIDDEN_BIT)) { withheld.push([key, index[key][INDEX_CITY]]); nowHidden[key] = recordHome(rec, l); await Promise.all([del(`parcel/${key}`), del(`land/${key}`)]); }
          if (l.AddressHidden) hiddenKeys[key] = recordHome(rec, l); // kept on the server only (visibility.mjs)
          index[key] = toRow(l);
          await remarks.set(key, searchText(rec));
          stats.upserted++;
          // Drop any cached detail so photos/price changes show on next open.
          if (phase === "delta") changed.push(key);
        } else {
          if (index[key] && rec.InternetEntireListingDisplayYN === false) withheld.push([key, index[key][INDEX_CITY]]);
          if (await removeListing(index, key, remarks)) { stats.removed++; off.add(key); } // off-market (Pending/Closed/Withdrawn/…) or no longer displayable
        }
      }
      // 25 at a time: one by one, a page of 200 changed listings took a whole 17-second run.
      for (let i = 0; i < changed.length; i += 25) await Promise.all(changed.slice(i, i + 25).map((k) => del(`listing/${k}`)));
      url = next;
      state.next = next;
    }
    finished = !url;
  } catch (e) {
    error = e.message;
    log("sync error:", e.message);
  }

  // Another run took over in the meantime (this one took too long): its list is the newer one, so nothing is saved here.
  let latest;
  const takenOver = async () => { latest = await getState(); return Boolean(latest.lastAttemptAt && latest.lastAttemptAt !== state.lastAttemptAt); };
  const giveWay = () => { log("another run took over; nothing saved"); return { skipped: true, reason: "another run took over", state: latest }; };
  if (await takenOver()) return giveWay();

  if (finished) {
    if (phase === "reconcile") {
      const keys = Object.keys(index), gone = keys.filter((key) => !seen.has(key));
      const many = (n) => n > Math.max(DROP_MIN, keys.length * DROP_SHARE), again = () => { state.lastReconcileAt = new Date(Date.now() - cfg.reconcileHours * 3600e3 + RECHECK_MS).toISOString(); };
      if (!seen.size && keys.length) {
        // An empty list is never "every home was sold", and says nothing about any home.
        error = `The daily check got an empty list; checking again before removing any of ${keys.length} homes`;
        log(error);
        again();
      } else {
        // More likely a bad answer from the feed than that many homes gone at once: only the ones missing from the
        // previous check as well are removed; the others are kept and checked again in an hour.
        const before = many(gone.length) ? await getJSON(MISSING_KEY) : null;
        const last = new Set(before && before.run !== state.runStartedAt && Array.isArray(before.keys) ? before.keys : []);
        const sure = many(gone.length) ? gone.filter((key) => last.has(key)) : gone, unsure = gone.length - sure.length;
        const remove = many(unsure) || !many(gone.length) ? sure : gone;
        // (A few at a time may be sellers who took the listing off the internet: it just isn't in the feed any more.)
        if (!many(remove.length)) for (const key of remove) withheld.push([key, index[key][INDEX_CITY]]);
        for (const key of remove) if (await removeListing(index, key, remarks)) { stats.removed++; off.add(key); }
        if (remove.length < gone.length) {
          error = `The daily check would remove ${unsure} of ${keys.length} homes; checking again before removing ${sure.length ? "those" : "any"}`;
          log(error);
          state.bigDrop = unsure;
          await setJSON(MISSING_KEY, { run: state.runStartedAt, keys: gone.filter((key) => index[key]) });
          again();
        } else {
          if (state.bigDrop) await del(MISSING_KEY).catch(() => {});
          state.bigDrop = null;
          state.lastReconcileAt = new Date().toISOString();
        }
      }
      // Reconcile doesn't advance lastSyncTimestamp; the next run does a delta.
    } else {
      // Everything changed up to when this phase began is now in the index.
      state.lastSyncTimestamp = state.runStartedAt;
      if (phase === "initial") { state.initialCompletedAt = new Date().toISOString(); state.lastReconcileAt = state.initialCompletedAt; }
    }
    state.phase = "idle";
    state.next = null;
    state.runStartedAt = null;
  } else if (phase === "reconcile") {
    await setJSON("reconcile-keys", { run: state.runStartedAt, keys: [...seen] });
  }

  // Open houses: the whole list, at most once an hour, when this run has time to spare (openhouses.mjs).
  let openChanged = false;
  if (!error && !(Date.now() - Date.parse(state.openHousesAt || 0) < OPEN_EVERY_MS) && hardDeadline - Date.now() > 6000) {
    try {
      const oh = await refreshOpenHouses(index, { deadline: hardDeadline });
      openChanged = oh.changed;
      state.openHousesAt = new Date().toISOString();
      log(`open houses: ${Object.keys(oh.homes).length} listings`);
    } catch (e) { log("open houses not read:", e.message); } // the next run tries again; ended ones stop showing by themselves
  }

  state.activeCount = Object.keys(index).length;
  if (fixCaps || openChanged || stats.upserted || stats.removed || finished) state.version = (state.version || 0) + 1;
  state.lastRun = {
    startedAt: new Date(started).toISOString(), finishedAt: new Date().toISOString(), reason, phase,
    completedPhase: finished, ...stats, ms: Date.now() - started, error,
  };
  if (await takenOver()) return giveWay();
  if ((latest.version || 0) > baseVersion) state.version = Math.max(state.version || 0, latest.version + 1);
  // Meanwhile a listing page heard of a home that left the site or hid its address (detail.mjs): that stays so.
  try {
    const noted = Object.entries((await getJSON(OFF_KEY))?.homes || {}).filter(([key, until]) => until > started + OFF_SLACK && index[key]).map(([key]) => key);
    if (noted.length) {
      const now = await getIndex();
      for (const key of noted) if (now[key]) index[key] = now[key]; else delete index[key];
      state.activeCount = Object.keys(index).length;
    }
  } catch (e) { log("nothing saved, what changed meanwhile couldn't be read:", e.message); return { ok: false, finished: false, state: latest }; }
  try { await remarks.flush(); } catch (e) { log("description index write failed:", e.message); }
  // First of all, so no page can go on showing them. Without that note nothing is saved, and the next run does it all again.
  let notes;
  try { notes = off.size || withheld.length ? await restrict({ hidden: nowHidden, off: [...off], pages: withheld }) : await getJSON(OFF_KEY).catch(() => ({ purge: { "?": 0 } })); } catch (e) {
    log("nothing saved, the listings that left the site couldn't be noted:", e.message);
    return { ok: false, finished: false, state: latest };
  }
  state.purgeDue = Object.keys(notes?.purge || {}).length > 0;
  await setIndex(index);
  // Which tour reviews may be shown: whenever a listing changed, or it's time to ask the MLS about one again.
  if (stats.upserted || stats.removed || !state.homesAt || (state.homesDue && state.homesDue <= Date.now())) {
    try {
      const hidden = await saveHidden(index, hiddenKeys);
      state.homesDue = await syncHomes(index, state, { hidden, deadline: hardDeadline, parcelOf: (key) => fetchParcelNumber(key, { deadline: hardDeadline }) });
      state.homesAt = new Date().toISOString();
    } catch (e) { log("reviews' homes not updated:", e.message); state.homesAt = null; } // the next run tries again
  }
  // Once a day: tour requests past the retention period.
  if (state.leadsCleaned !== flDay() && hardDeadline - Date.now() > 3000) {
    try { const n = await cleanLeads(); state.leadsCleaned = flDay(); if (n) log(`${n} tour request(s) past the retention period removed`); } catch (e) { log("tour requests not cleaned:", e.message); }
  }
  await setState(state);
  if (finished && phase === "reconcile") await del("reconcile-keys").catch(() => {}); // only now that the state says it's done
  // Netlify's saved copies of the pages go last: what is made from now on is right.
  if (state.purgeDue) await clearNow();
  // Spare time: look up public records that were too slow to load on request.
  const warmed = await warmParcels(deadline).catch(() => 0);
  if (warmed) log(`public records cached for ${warmed} queued listing(s)`);
  log(`${phase}${finished ? " complete" : " (continuing next run)"}: ${stats.pages} pages, +${stats.upserted} / -${stats.removed}, ${state.activeCount} active${error ? `, error: ${error}` : ""}`);
  return { ok: !error, finished, state };
}

/** Public status (safe to expose). */
export async function syncStatus() {
  const cfg = idxConfig();
  const state = await getState();
  if (cfg.mock && !cfg.sampleData) return { mode: "pending", lastSyncTimestamp: null, activeListings: 0, phase: "idle", version: 0, intervalMinutes: cfg.intervalMinutes };
  const current = state.mode === (cfg.mock ? "mock" : "live");
  return {
    mode: cfg.mock ? "mock" : "live",
    lastSyncTimestamp: current ? state.lastSyncTimestamp : null,
    activeListings: current ? state.activeCount || 0 : 0,
    phase: state.phase,
    version: state.version || 0,
    intervalMinutes: cfg.intervalMinutes,
    lastReconcileAt: state.lastReconcileAt,
    lastAttemptAt: state.lastAttemptAt || null,
    ...(state.purgeDue ? { clearing: await clearing() } : {}), // pages Netlify still has to clear (visibility.mjs)
    lastRun: state.lastRun && {
      startedAt: state.lastRun.startedAt, finishedAt: state.lastRun.finishedAt, phase: state.lastRun.phase,
      completedPhase: state.lastRun.completedPhase, upserted: state.lastRun.upserted, removed: state.lastRun.removed,
      error: state.lastRun.error ? String(state.lastRun.error).replace(/Bearer\s+\S+/gi, "Bearer ***").slice(0, 200) : null,
    },
  };
}
