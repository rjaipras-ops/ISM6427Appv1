// IDX sync engine.
//
// Phases (stored in the "state" blob so work resumes across runs):
//   initial    page through every active listing (first run, or after switching mock ↔ live)
//   delta      only listings modified or re-photographed since lastSyncTimestamp (5-min overlap);
//              anything no longer Active is removed immediately (off-market purge)
//   reconcile  once a day: list the keys of every active listing and remove index entries that
//              are gone (deleted, withdrawn without an update, or opted out of IDX)
//
// Each run stops before `budgetMs` (scheduled functions are cut off at 30 s) and saves a
// resume cursor; the next run continues. The index and state are saved together at the end
// of each run, so a run that's cut off just repeats a little work next time.

import { idxConfig, ACTIVE } from "./config.mjs";
import { firstPageUrl, fetchPage } from "./spark.mjs";
import { normalizeListing, capDirections } from "./normalize.mjs";
import { INDEX_SCHEMA } from "./index-format.mjs";
import { RemarksWriter } from "./remarks.mjs";
import { getState, setState, getIndex, setIndex, getJSON, setJSON, del } from "./store.mjs";
import { toRow, INDEX_FIELDS, INDEX_FLAGS } from "./index-format.mjs";
const NOPIN_BIT = 1 << INDEX_FLAGS.indexOf("NoPin"), HIDDEN_BIT = 1 << INDEX_FLAGS.indexOf("AddressHidden");
import { warmParcels } from "./detail.mjs";
import { isWrongPoint, CHECKS_KEY } from "./geocheck.mjs";
import { refreshOpenHouses, OPEN_EVERY_MS, OPEN_KEY } from "./openhouses.mjs";

const OVERLAP_MS = 5 * 60 * 1000;
const INDEX_STREET = INDEX_FIELDS.indexOf("StreetAddress");
const INDEX_LAT = INDEX_FIELDS.indexOf("Latitude"), INDEX_LNG = INDEX_FIELDS.indexOf("Longitude");
const RUN_MAX_MS = 32000;
const DROP_MIN = 500, DROP_SHARE = 0.1; // a daily check that would remove more homes than this has to say so twice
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
  await Promise.all([del(`listing/${key}`), del(`parcel/${key}`), del(`about/${key}`)]);
  return true;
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
  if (!force && !isDue(state, cfg)) return { skipped: true, reason: "not due", state };
  // Another run is still working (Netlify stops one after 30 s): two at once read the same pages twice and undo each
  // other's progress (seen live on Dec 23, 2026).
  if (!force && state.lastAttemptAt && state.lastAttemptAt !== state.lastRun?.startedAt && started - Date.parse(state.lastAttemptAt) < RUN_MAX_MS) return { skipped: true, reason: "already running", state };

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

  const index = await getIndex();
  // Once: addresses saved before Dec 23 2026 said "Nw 14th Avenue". Corrected in place, without asking the MLS again.
  const fixCaps = !state.streetCaps;
  if (fixCaps) for (const row of Object.values(index)) row[INDEX_STREET] = capDirections(row[INDEX_STREET]);
  state.streetCaps = true;
  const geoChecks = (await getJSON(CHECKS_KEY)) || {}; // MLS map points found to be wrong (geocheck.mjs)
  const remarks = new RemarksWriter(); // searchable descriptions (see remarks.mjs)
  const stats = { fetched: 0, upserted: 0, removed: 0, pages: 0 };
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
          if (l.AddressHidden && index[key] && !((index[key][index[key].length - 1] || 0) & HIDDEN_BIT)) await del(`parcel/${key}`);
          index[key] = toRow(l);
          await remarks.set(key, searchText(rec));
          stats.upserted++;
          // Drop any cached detail so photos/price changes show on next open.
          if (phase === "delta") changed.push(key);
        } else if (await removeListing(index, key, remarks)) {
          stats.removed++; // off-market (Pending/Closed/Withdrawn/…) or no longer displayable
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

  if (finished) {
    if (phase === "reconcile") {
      const keys = Object.keys(index), gone = keys.filter((key) => !seen.has(key));
      if (gone.length > Math.max(DROP_MIN, keys.length * DROP_SHARE) && !state.bigDrop) {
        // More likely a bad answer from the feed than hundreds of homes gone at once: keep them, check again in an hour.
        error = `The daily check would remove ${gone.length} of ${keys.length} homes; checking again before removing any`;
        log(error);
        state.bigDrop = gone.length;
        state.lastReconcileAt = new Date(Date.now() - cfg.reconcileHours * 3600e3 + RECHECK_MS).toISOString();
      } else {
        for (const key of gone) if (await removeListing(index, key, remarks)) stats.removed++;
        state.bigDrop = null;
        state.lastReconcileAt = new Date().toISOString();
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
  try { await remarks.flush(); } catch (e) { log("description index write failed:", e.message); }
  await setIndex(index);
  await setState(state);
  if (finished && phase === "reconcile") await del("reconcile-keys").catch(() => {}); // only now that the state says it's done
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
    lastRun: state.lastRun && {
      startedAt: state.lastRun.startedAt, finishedAt: state.lastRun.finishedAt, phase: state.lastRun.phase,
      completedPhase: state.lastRun.completedPhase, upserted: state.lastRun.upserted, removed: state.lastRun.removed,
      error: state.lastRun.error ? String(state.lastRun.error).replace(/Bearer\s+\S+/gi, "Bearer ***").slice(0, 200) : null,
    },
  };
}
