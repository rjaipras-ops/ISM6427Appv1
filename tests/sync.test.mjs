// The scheduled MLS sync (netlify/lib/sync.mjs): saved listing details are dropped together, and two runs never overlap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "sync-"));
process.env.SPARK_API_BEARER_TOKEN = "x"; process.env.SPARK_API_BASE_URL = "http://mls.test/Reso/OData";
const { runSync } = await import("../netlify/lib/sync.mjs");
const { getState, setState, setJSON, getJSON, getIndex } = await import("../netlify/lib/store.mjs");
const { INDEX_SCHEMA, INDEX_FIELDS } = await import("../netlify/lib/index-format.mjs");
const { searchRemarksAny } = await import("../netlify/lib/remarks.mjs");

const rec = (i) => ({ ListingKey: `202612${i}`, ListingId: `A${i}`, ListPrice: 300000, City: "Miami", PostalCode: "33101", StateOrProvince: "FL", CountyOrParish: "Miami-Dade", UnparsedAddress: `${i} Main St, Miami, FL 33101`, Latitude: 25.77, Longitude: -80.19,
  PropertyType: "Residential", StandardStatus: "Active", PublicRemarks: i % 2 ? "Assumable loan" : "Loan is not assumable" });
const pages = [Array.from({ length: 200 }, (_, i) => rec(100 + i)), Array.from({ length: 60 }, (_, i) => rec(300 + i))];
let asked = 0;
globalThis.fetch = async (url) => { asked++; const page = Number(new URL(url).searchParams.get("page") || 0);
  return Response.json(/OpenHouse/.test(url) ? { value: [] } : { value: pages[page], ...(pages[page + 1] ? { "@odata.nextLink": `http://mls.test/Reso/OData/Property?page=${page + 1}` } : {}) }); };
const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
const base = () => ({ mode: "live", phase: "idle", next: null, schema: INDEX_SCHEMA, lastSyncTimestamp: ago(1200), lastReconcileAt: ago(3600), initialCompletedAt: ago(9e5), openHousesAt: ago(60), version: 5, activeCount: 0, runStartedAt: null });

test("every changed listing's saved details are dropped, in one run", async () => {
  await setState({ ...base(), lastAttemptAt: ago(1000), lastRun: { startedAt: "x", finishedAt: ago(1000) } }); await setJSON("index", {});
  for (const i of [100, 299, 359]) await setJSON(`listing/202612${i}`, { listing: {} });
  const r = await runSync();
  assert.equal(r.finished, true); assert.equal(Object.keys(await getIndex()).length, 260);
  for (const i of [100, 299, 359]) assert.equal(await getJSON(`listing/202612${i}`), null, String(i));
  assert.equal((await getState()).version, 6);
});

test("a run that starts while another is working stops; a run that was cut off doesn't block the next", async () => {
  const working = { ...base(), phase: "delta", next: "http://mls.test/Reso/OData/Property?page=1", runStartedAt: ago(10), lastRun: { startedAt: ago(700), finishedAt: ago(690) } };
  await setState({ ...working, lastAttemptAt: ago(10) }); asked = 0;
  assert.equal((await runSync()).reason, "already running"); assert.equal(asked, 0);
  await setState({ ...working, lastAttemptAt: ago(45) });
  assert.equal((await runSync()).finished, true);
  const done = ago(5); // the last run ended with more pages to go: the next one starts right away
  await setState({ ...working, lastAttemptAt: done, lastRun: { startedAt: done, finishedAt: ago(1) } });
  assert.equal((await runSync()).finished, true);
});

test("description search leaves out the phrases it must not have", async () => {
  assert.equal((await searchRemarksAny(["assumable"])).keys.length, 260);
  assert.equal((await searchRemarksAny(["assumable"], ["not assumable"])).keys.length, 130);
});

test("addresses saved with \"Nw\" are corrected once, without asking the MLS again", async () => {
  await setState({ ...base(), lastAttemptAt: ago(1000), lastRun: { startedAt: "x", finishedAt: ago(1000) } });
  const at = INDEX_FIELDS.indexOf("StreetAddress"), row = (s) => { const r = Array(INDEX_FIELDS.length + 1).fill(null); r[at] = s; r[r.length - 1] = 0; return r; };
  await setJSON("index", { 20250101: row("16750 Ne 14th Avenue 301"), 20250102: row("9 Seminole Way") });
  await runSync();
  const i = await getIndex();
  assert.equal(i[20250101][at], "16750 NE 14th Avenue 301"); assert.equal(i[20250102][at], "9 Seminole Way");
  assert.equal((await getState()).streetCaps, true);
});
