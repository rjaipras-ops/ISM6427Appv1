// The fourth outside audit (Dec 24, 2026), findings 1 to 3 and 20: a page never shows an address or a listing that its seller
// took off, whenever the page was made. Through the real sync, Netlify's own storage library and its test server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BlobsServer } from "@netlify/blobs/server";

process.env.SPARK_API_BEARER_TOKEN = "x"; process.env.SPARK_API_BASE_URL = "http://mls.test/Reso/OData"; process.env.URL = "https://itoured.com";
Object.assign(process.env, { NETLIFY_PURGE_API_TOKEN: "t", SITE_ID: "s" });
const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
const mls = new Map(), real = globalThis.fetch, tags = new Map(), purges = [];
let server, base, line = Promise.resolve(), purgeAnswer = 202, hold = null, cut = null, writes = 0;
/** The next request that `match(method, path)` picks waits until open() is called. `reached` = it's waiting. */
function pauseAt(match) { const h = { match }; h.reached = new Promise((r) => { h.hit = r; }); h.go = new Promise((r) => { h.open = r; }); hold = h; return h; }
globalThis.fetch = async (u, o = {}) => {
  const url = new URL(u?.url || u), method = String(o.method || "get").toLowerCase();
  if (url.origin === base) {
    if (hold?.match(method, url.pathname)) { const h = hold; hold = null; h.hit(); await h.go; }
    if (method === "put" && /\/cities\/\w+\//.test(url.pathname)) { writes++; if (cut?.(url.pathname)) return new Response(null, { status: 403 }); }
    // (The test server checks and writes in two steps, and leaves the version tag out when reading: tests/storage-service.test.mjs.)
    const put = method === "put", r = await (put ? (line = line.then(async () => { const got = await real(u, o); await new Promise((f) => setTimeout(f, 6)); return got; })) : real(u, o));
    if (put && r.ok) tags.set(`${u} ${o.body}`, r.headers.get("etag"));
    if (!r.ok || method !== "get") return r;
    const text = await r.text(), h = new Headers(r.headers), tag = tags.get(`${u} ${text}`);
    if (tag) h.set("etag", tag);
    return new Response(text, { status: r.status, headers: h });
  }
  if (/api\/v1\/purge/.test(url.pathname)) { purges.push(JSON.parse(o.body).cache_tags.sort()); return new Response(null, { status: purgeAnswer }); }
  if (url.pathname === "/index.html") return new Response("<!doctype html><html><head><title>iToured</title></head><body><main id=\"app\"></main></body></html>");
  if (url.host !== "mls.test") return new Response("", { status: 503 });
  if (/OpenHouse/.test(url.pathname)) return Response.json({ value: [] });
  const one = decodeURIComponent(url.pathname).match(/Property\('(.+)'\)/), f = url.searchParams.get("$filter") || "";
  if (one) return mls.has(one[1]) ? Response.json(mls.get(one[1])) : new Response("", { status: 404 });
  const asked = [...f.matchAll(/ListingKey eq '([^']+)'/g)].map((m) => m[1]), all = [...mls.values()];
  return Response.json({ value: asked.length ? all.filter((r) => asked.includes(r.ListingKey)) : /ModificationTimestamp gt/.test(f) ? all.filter((r) => r.changed) : all.filter((r) => r.StandardStatus === "Active") });
};
let S, runSync, cityPage, homePage, cities;
before(async () => {
  server = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), "blobs-")), token: "t", port: 0 });
  base = `http://localhost:${(await server.start()).port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: base, uncachedEdgeURL: base, siteID: "site", token: "t", primaryRegion: "us-east-2" })).toString("base64");
  S = await import("../netlify/lib/store.mjs"); ({ runSync } = await import("../netlify/lib/sync.mjs"));
  cityPage = (await import("../netlify/functions/seo-city.mjs")).default; homePage = (await import("../netlify/functions/seo-listing.mjs")).default; cities = await import("../netlify/lib/seo-cities.mjs");
  const { INDEX_SCHEMA } = await import("../netlify/lib/index-format.mjs");
  await S.setState({ mode: "live", phase: "idle", schema: INDEX_SCHEMA, lastSyncTimestamp: ago(60), initialCompletedAt: ago(9e5), lastReconcileAt: ago(60), openHousesAt: ago(5), streetCaps: true, version: 1, lastRun: { finishedAt: ago(3600) } });
  for (let i = 1; i <= 35; i++) set(String(100 + i));
  await sync();
});
after(async () => { globalThis.fetch = real; await server.stop(); });

const set = (k, o = {}) => mls.set(k, { ListingKey: k, ListingId: `M${k}`, StandardStatus: "Active", UnparsedAddress: `${k} Main Street, Stuart, FL 34994`, City: "Stuart", StateOrProvince: "FL", PostalCode: "34994", CountyOrParish: "Martin", Latitude: 27.2, Longitude: -80.25,
  ListPrice: 300000, OriginalListPrice: 340000, BedroomsTotal: 3, LivingArea: 1500, ListOfficeName: "Office", PropertyType: "Residential", PropertySubType: "Single Family Residence", ...mls.get(k), ...o, ModificationTimestamp: ago(9), changed: true });
/** One run of the sync, as if the last one was a while ago; what it saw isn't sent again. */
async function sync({ due = true } = {}) {
  if (due) { const st = await S.getState(); await S.setState({ ...st, lastRun: { ...st.lastRun, finishedAt: ago(3600) }, openHousesAt: ago(5), lastReconcileAt: ago(60) }); }
  const r = await runSync(); if (due) for (const x of mls.values()) x.changed = false;
  return r;
}
const html = async (page, path) => { const r = await page(new Request(new URL(path, "https://itoured.com"))); if (r.status === 301) return html(page, r.headers.get("location")); return { status: r.status, cache: r.headers.get("Netlify-CDN-Cache-Control") || r.headers.get("Cache-Control"), text: await r.text() }; };
const PAGES = ["/fl/stuart", "/fl/stuart/price-cuts", "/es/fl/stuart", "/es/fl/stuart/price-cuts"];
const shown = async (k) => { const n = []; for (const p of PAGES) { const { text } = await html(cityPage, p); assert.match(text, /120 Main St/, p); if (text.includes(`${k} Main St`) || text.includes(`/homes/${k}-`)) n.push(p); } return n.length; };

test("1. hidden, withdrawn or not to be shown: gone from pages saved before, and an address once hidden stays gone when the listing ends", async () => {
  await cities.refreshCities();
  for (const k of ["101", "102", "103"]) assert.equal(await shown(k), 4, k);
  set("101", { InternetAddressDisplayYN: false }); set("102", { StandardStatus: "Withdrawn" }); set("103", { InternetEntireListingDisplayYN: false });
  await sync();
  for (const k of ["101", "102", "103"]) assert.equal(await shown(k), 0, k);
  set("101", { StandardStatus: "Withdrawn" }); await sync();
  assert.equal(await shown("101"), 0);
  // One that may be shown again is, once the pages are worked out again from listings read later.
  set("103", { InternetEntireListingDisplayYN: true }); await sync();
  const now = Date.now; Date.now = () => now() + 3 * 3600e3;
  try { await cities.refreshCities(); assert.equal(await shown("103"), 4); assert.equal(await shown("101"), 0); } finally { Date.now = now; }
});
test("2. a city being worked out while the seller hides the address: the page that was under way doesn't show it", async () => {
  await S.del("cities/now");
  const h = pauseAt((m, p) => m === "put" && /\/cities\/\w+\/index$|\/cities\/index$/.test(p)), page = html(cityPage, "/fl/stuart");
  await h.reached;
  set("104", { InternetAddressDisplayYN: false }); await sync();
  h.open();
  const { text } = await page; assert.match(text, /120 Main St/); assert.doesNotMatch(text, /104 Main St|\/homes\/104-/);
  assert.equal(await shown("104"), 0);
});
test("2. a listing page being made while the seller hides the address, or takes the listing off", async () => {
  for (const [k, o] of [["105", { InternetAddressDisplayYN: false }], ["106", { StandardStatus: "Withdrawn" }]]) {
    assert.match((await html(homePage, `/homes/${k}-main-st`)).text, new RegExp(`${k} Main St`));
    const h = pauseAt((m, p) => m === "get" && /\/reviews\/(homes|all)$/.test(p)), page = html(homePage, `/homes/${k}-main-st`);
    await h.reached; set(k, o); await sync(); h.open();
    const r = await page; assert.doesNotMatch(r.text, new RegExp(`${k} Main St`), k); assert.match(r.cache, /no-store/, k);
    assert.doesNotMatch((await html(homePage, `/homes/${k}-main-st`)).text, new RegExp(`${k} Main St`), k);
    // ...nor on the page of the home next door.
    assert.doesNotMatch((await html(homePage, "/homes/120-main-st")).text, new RegExp(`${k} Main St`), k);
  }
});
test("3. Netlify is busy: its copies are cleared at the next run, also when nothing changed", async () => {
  await sync(); purges.length = 0; purgeAnswer = 429;
  set("107", { InternetAddressDisplayYN: false }); await sync();
  assert.deepEqual(purges, [["city-stuart", "home-107"]]);
  await sync({ due: false }); assert.equal(purges.length, 2); // still busy
  purgeAnswer = 202; assert.equal((await sync({ due: false })).skipped, true);
  assert.deepEqual(purges[2], ["city-stuart", "home-107"]);
  await sync({ due: false }); await sync(); assert.equal(purges.length, 3); // taken: not asked again
});
test("20. three servers starting together work the cities out once, and a round cut off halfway is never shown", async (t) => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const servers = await Promise.all([1, 2, 3].map(async () => {
    // Separate module instances, with dependencies resolved from the same project on Windows and Unix.
    const dir = mkdtempSync(join(root, ".city-test-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    for (const d of ["netlify", "js"]) cpSync(join(root, d), join(dir, d), { recursive: true });
    return (await import(pathToFileURL(join(dir, "netlify/functions/seo-city.mjs")).href)).default;
  }));
  await S.del("cities/now"); await S.del("cities/lease"); writes = 0;
  for (const r of await Promise.all(servers.map((page) => html(page, "/fl/stuart")))) assert.match(r.text, /120 Main St/);
  assert.equal(writes, 65); // one round: the list of cities and its 64 parts
  // The next round stops halfway: every page still comes from the complete one before it.
  const before = await S.getJSON("cities/now"); set("120", { ListPrice: 777000 }); await sync();
  let n = 0; cut = () => ++n > 30;
  await assert.rejects(cities.refreshCities()); cut = null;
  assert.deepEqual(await S.getJSON("cities/now"), before);
  for (const page of servers) assert.doesNotMatch((await html(page, "/fl/stuart")).text, /\$777,000/);
  await cities.refreshCities(); for (const page of servers) assert.match((await html(page, "/fl/stuart")).text, /\$777,000/);
});
