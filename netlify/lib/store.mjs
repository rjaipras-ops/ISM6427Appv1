// Storage for the IDX cache.
//  - On Netlify: Netlify Blobs (store "idx").
//  - Locally (npm run dev / npm run idx:sync without Netlify credentials): files in .idx-cache/.
//
// Keys:
//   state            sync state (timestamps, resume cursor, counts)
//   index            compact entries for every active listing: { [ListingKey]: entry }
//   listing/<key>    full listing with photos
//   parcel/<key>     cached public-records lookup for a listing
//   reconcile-keys   keys seen during an in-progress reconcile

import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { INDEX_FIELDS } from "./index-format.mjs";
import { join, dirname } from "node:path";

let backendPromise;

function onNetlify() {
  return Boolean(process.env.NETLIFY_BLOBS_CONTEXT || (process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN));
}

async function backend() {
  if (!backendPromise) {
    backendPromise = (async () => {
      if (onNetlify()) {
        const { getStore } = await import("@netlify/blobs");
        const opts = { name: "idx", consistency: "strong" };
        if (!process.env.NETLIFY_BLOBS_CONTEXT) {
          opts.siteID = process.env.NETLIFY_SITE_ID;
          opts.token = process.env.NETLIFY_AUTH_TOKEN;
        }
        // Open the store on every call: Netlify passes a fresh, short-lived access token with each
        // invocation, and a store kept from an earlier invocation fails with "Token expired".
        const s = () => getStore(opts);
        return {
          kind: "netlify-blobs",
          get: (k) => s().get(k, { type: "json" }),
          set: (k, v) => s().setJSON(k, v),
          del: (k) => s().delete(k),
        };
      }
      const dir = process.env.IDX_CACHE_DIR || join(process.cwd(), ".idx-cache");
      const file = (k) => join(dir, `${k.replace(/[^a-zA-Z0-9_\-/]/g, "_")}.json`);
      return {
        kind: "local-files",
        get: async (k) => { try { return JSON.parse(await readFile(file(k), "utf8")); } catch { return null; } },
        set: async (k, v) => { await mkdir(dirname(file(k)), { recursive: true }); await writeFile(file(k), JSON.stringify(v)); },
        del: async (k) => { await rm(file(k), { force: true }); },
      };
    })();
  }
  return backendPromise;
}

export async function storeKind() { return (await backend()).kind; }
export async function getJSON(key) { return (await backend()).get(key); }
export async function setJSON(key, value) { return (await backend()).set(key, value); }
export async function del(key) { return (await backend()).del(key); }

export async function getState() {
  return (await getJSON("state")) || {
    mode: null, phase: "idle", next: null, lastSyncTimestamp: null, runStartedAt: null,
    initialCompletedAt: null, lastReconcileAt: null, activeCount: 0, lastRun: null, version: 0,
  };
}
export const setState = (s) => setJSON("state", s);
export async function getIndex() { return padIndexRows((await getJSON("index")) || {}); }
/**
 * Rows written before a field was appended to INDEX_FIELDS are one column short, so their flags
 * would be read from the new field's position. While a schema re-pull is still going, give those
 * rows empty values for the new fields, so the flags are always the last column.
 */
export function padIndexRows(index) {
  const want = INDEX_FIELDS.length + 1;
  for (const row of Object.values(index)) {
    if (Array.isArray(row) && row.length < want) row.splice(row.length - 1, 0, ...Array(want - row.length).fill(null));
  }
  return index;
}
// Read-only copy for pages and APIs: a warm function instance keeps it until the next sync bumps
// the version, instead of downloading and parsing ~50,000 listings on every request.
// (Never modify the object it returns; the sync uses getIndex()/setIndex().)
let indexMemo = null;
export async function readIndex() {
  const st = await getState();
  const tag = `${st.mode}-${st.version || 0}`;
  if (indexMemo?.tag !== tag) indexMemo = { tag, index: await getIndex() };
  return indexMemo.index;
}
export async function indexTag() { const st = await getState(); return `${st.mode}-${st.version || 0}`; }
export const setIndex = (idx) => setJSON("index", idx);

// Days run on Florida time (America/New_York), so "today" on the admin page starts at midnight there, not at 7 PM.
export const flDay = (offsetDays = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(Date.now() + offsetDays * 864e5));
