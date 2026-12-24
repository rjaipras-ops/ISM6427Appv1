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

import { mkdir, readFile, writeFile, rename, readdir, rm } from "node:fs/promises";
import { INDEX_FIELDS } from "./index-format.mjs";
import { join, dirname } from "node:path";

let backendPromise, writes = 0;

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
        const s = (fetch) => getStore(fetch ? { ...opts, fetch } : opts);
        return {
          kind: "netlify-blobs",
          get: (k) => s().get(k, { type: "json" }),
          set: (k, v) => s().setJSON(k, v),
          del: (k) => s().delete(k),
          // (A weak tag, W/"…", is only a mark the network adds on the way; the storage service knows it without.)
          read: async (k) => { const r = await s().getWithMetadata(k, { type: "json" }); return r ? { value: r.data, etag: r.etag?.replace(/^W\//, "") } : { value: null, etag: null }; },
          // Saves only if nobody else saved since that read. True when it was saved, false when it wasn't (read again and
          // try again), null when this service can't check. Goes by the service's own answer: the library calls every
          // answer but 412 a success, also "409: somebody else is saving right now" and errors.
          setIf: async (k, v, was, note) => {
            if (!was.etag && was.value !== null) return null;
            let code = 0;
            await s(async (...a) => { const r = await fetch(...a); code = r.status; return r; }).setJSON(k, v, was.etag ? { onlyIfMatch: was.etag } : { onlyIfNew: true });
            note?.(code);
            if (code >= 200 && code < 300) return true;
            if (code === 412 || code === 409 || (code === 404 && was.etag)) return false;
            if (JSON.stringify(await s().get(k, { type: "json" })) === JSON.stringify(v)) return true; // saved, then the answer got lost
            return code === 429 || code >= 500 ? false : null;
          },
          list: async (prefix) => (await s().list({ prefix })).blobs.map((b) => b.key),
        };
      }
      const dir = process.env.IDX_CACHE_DIR || join(process.cwd(), ".idx-cache");
      const file = (k) => join(dir, `${k.replace(/[^a-zA-Z0-9_\-/]/g, "_")}.json`);
      return {
        kind: "local-files",
        get: async (k) => { try { return JSON.parse(await readFile(file(k), "utf8")); } catch { return null; } },
        // (Written beside the file, then moved into place, so nobody reads half a file.)
        set: async (k, v) => { const f = file(k), tmp = `${f}.${process.pid}-${++writes}.tmp`; await mkdir(dirname(f), { recursive: true }); await writeFile(tmp, JSON.stringify(v)); await rename(tmp, f); },
        del: async (k) => { await rm(file(k), { force: true }); },
        list: async (prefix) => (await readdir(join(dir, dirname(`${prefix}x`))).catch(() => [])).filter((f) => f.endsWith(".json")).map((f) => `${dirname(`${prefix}x`)}/${f.slice(0, -5)}`).filter((k) => k.startsWith(prefix)),
      };
    })();
  }
  return backendPromise;
}

export async function storeKind() { return (await backend()).kind; }
export async function getJSON(key) { return (await backend()).get(key); }
export async function setJSON(key, value) { return (await backend()).set(key, value); }
export async function del(key) { return (await backend()).del(key); }
/** The keys that start with `prefix` (a folder, like "leads/item/"). */
export async function listKeys(prefix) { return (await backend()).list(prefix); }

const turns = new Map(); // key -> the last change under way in this process
/**
 * Changes a stored value without losing anyone else's change: `change(current)` gets the value as it is now and
 * returns the new one (undefined = leave it as it is). When somebody else saved in between, it runs again on their
 * version, so it must not have side effects other than filling in its answer. Returns the value now stored.
 * Use this, never getJSON + setJSON, for anything two people or two devices can change at once.
 */
export async function updateJSON(key, change) {
  const before = turns.get(key), run = (async () => { await before?.catch(() => {}); return changeOnce(await backend(), key, change); })();
  turns.set(key, run);
  try { return await run; } finally { if (turns.get(key) === run) turns.delete(key); }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const LOCK_MS = 10e3;
/**
 * For when the storage service gives no version tags, or refuses the ones it gave: take turns with a lock (an entry only
 * one of us can create), and read the value back before saying it was saved. Never written blindly: on a busy moment the
 * other person's review would be gone without anyone knowing.
 */
async function changeLocked(b, key, change) {
  const lock = `locks/${key.replace(/[^\w-]/g, "_")}`, mine = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const holder = async () => (await b.read(lock)).value;
  for (let i = 0; i < 40; i++) {
    const now = await holder();
    if (now && Date.now() - now.at > LOCK_MS) await b.del(lock); // left by a function that was cut off
    else if (!now) {
      const got = await b.setIf(lock, { by: mine, at: Date.now() }, { value: null, etag: null }).catch(() => false);
      if (got === null) await b.set(lock, { by: mine, at: Date.now() }); // no "only if new" here either: the last one to write holds it
      await pause((got === null ? 250 : 60) + Math.random() * 40); // (if two got through, the later one holds it)
      if ((await holder())?.by === mine) {
        try {
          // Others may still be saving the ordinary way, without this lock: the version check first, and a plain write only
          // when it was refused although the value is still the one we read.
          for (let n = 0; n < 10; n++) {
            const was = await b.read(key), next = await change(was.value);
            if (next === undefined) return was.value;
            if (await b.setIf(key, next, was).catch(() => false)) return next;
            if (JSON.stringify((await b.read(key)).value) !== JSON.stringify(was.value)) continue;
            await b.set(key, next);
            if (JSON.stringify((await b.read(key)).value) !== JSON.stringify(next)) throw new Error(`Couldn't save ${key.split("/")[0]}`);
            return next;
          }
          break;
        } finally { await b.del(lock).catch(() => {}); }
      }
    }
    await pause(40 + Math.random() * 120);
  }
  throw new Error("Couldn't save safely. Please try again.");
}
export async function changeOnce(b, key, change, tries = 12) {
  if (!b.setIf) { // files on this computer: one process, already taking turns
    const was = await b.get(key), next = await change(was);
    if (next !== undefined) await b.set(key, next);
    return next === undefined ? was : next;
  }
  let last, same = 0;
  for (let i = 0; i < tries; i++) {
    const was = await b.read(key), next = await change(was.value);
    if (next === undefined) return was.value;
    // Refused three times although nobody changed it: the version check itself isn't working.
    same = i > 0 && was.etag === last ? same + 1 : 0;
    last = was.etag;
    const saved = same >= 3 ? null : await b.setIf(key, next, was);
    if (saved) return next;
    if (saved === null) { console.warn("[store] no version check, taking turns instead:", key.split("/")[0]); return changeLocked(b, key, change); }
    await pause(20 + Math.random() * 60 * (i + 1));
  }
  throw new Error("Too many people are saving at once. Please try again.");
}

/**
 * Admin > Site health: does the storage service here give version tags, and refuse a save based on an old one? Uses a
 * small entry of its own. { kind, tags, refusesOld, createsOnce, single, together, codes }: `single` = one ordinary save is
 * kept, `together` = eight at once all are; `codes` = the service's answers to: create, create again, replace, replace an old one.
 */
export async function storageCheck() {
  const b = await backend(), key = "health/storage-check", out = { kind: b.kind, at: new Date().toISOString() };
  if (b.setIf) {
    const none = { value: null, etag: null }, codes = (out.codes = []), note = (c) => codes.push(c);
    const step = (v, was) => b.setIf(key, v, was, note).catch((e) => { note(String(e.message).slice(0, 80)); return "error"; });
    await b.del(key).catch(() => {});
    out.createsOnce = [await step({ n: 0 }, none), await step({ n: 9 }, none)].join() === "true,false";
    const was = await b.read(key);
    out.tags = Boolean(was.etag);
    out.refusesOld = out.tags && [await step({ n: 1 }, was), await step({ n: 2 }, was)].join() === "true,false";
  }
  await b.set(key, { list: [] });
  const add = (i) => changeOnce(b, key, (v) => ({ list: [...(v?.list || []), i] }), 40).catch((e) => { out.error = String(e.message).slice(0, 120); });
  await add("one");
  out.single = (await b.get(key))?.list?.length === 1;
  // (Straight to storage, not one after the other as updateJSON does within one function.)
  await Promise.all(Array.from({ length: b.setIf ? 8 : 1 }, (_, i) => add(i)));
  out.together = (await b.get(key))?.list?.length === (b.setIf ? 9 : 2);
  await b.del(key).catch(() => {});
  return out;
}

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
let indexMemo = null; // { tag, index, at: when it was read }
/** When readIndex() read the listings it gives now (what changed later isn't in them). */
export const indexReadAt = () => indexMemo?.at || 0;
export async function readIndex() {
  const st = await getState();
  const tag = `${st.mode}-${st.version || 0}`;
  if (indexMemo?.tag !== tag) { const at = Date.now(); indexMemo = { tag, index: await getIndex(), at }; }
  return indexMemo.index;
}
export async function indexTag() { const st = await getState(); return `${st.mode}-${st.version || 0}`; }
export const setIndex = (idx) => setJSON("index", idx);

// Days run on Florida time (America/New_York), so "today" on the admin page starts at midnight there, not at 7 PM.
export const flDay = (offsetDays = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(Date.now() + offsetDays * 864e5));
