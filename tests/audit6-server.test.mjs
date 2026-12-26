// The fifth outside audit (Dec 24 2026, on 25375ca), server side: findings 1 to 5 and 7. A stand-in for the MLS answers the
// real sync and the real listing page; what visitors get is read from the real API and pages.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit6-"));
process.env.SPARK_API_BEARER_TOKEN = "x"; process.env.SPARK_API_BASE_URL = "http://mls.test/Reso/OData";
process.env.SESSION_SECRET ||= "test-secret-for-the-audit6-tests";
const S = await import("../netlify/lib/store.mjs");
const { runSync } = await import("../netlify/lib/sync.mjs");
const R = await import("../netlify/lib/reviews.mjs");
const SEO = await import("../netlify/lib/seo.mjs");
const C = await import("../netlify/lib/seo-cities.mjs");
const D = await import("../netlify/lib/detail.mjs");
const V = await import("../netlify/lib/visibility.mjs");
const { INDEX_SCHEMA } = await import("../netlify/lib/index-format.mjs");
const { homeKey } = await import("../js/homekey.js");
const { sessionCookie } = await import("../netlify/lib/auth.mjs");
const reviewsFn = (await import("../netlify/functions/reviews.mjs")).default;
const listingFn = (await import("../netlify/functions/idx-listing.mjs")).default;
const listingPage = (await import("../netlify/functions/seo-listing.mjs")).default;
const reviewsPage = (await import("../netlify/functions/seo-reviews.mjs")).default;

const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
const mls = new Map(), purged = [];
let purgeAnswer = 202, county = null; // county: what the state's parcel layer answers (null: out of service)
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = async (u, o) => {
  const url = new URL(u), f = url.searchParams.get("$filter") || "";
  if (url.host === "api.netlify.com") { if (purgeAnswer === 202) purged.push(...JSON.parse(o.body).cache_tags); return new Response("", { status: purgeAnswer }); }
  if (url.host === "x") return new Response(readFileSync(new URL("../index.html", import.meta.url), "utf8"), { headers: { "content-type": "text/html" } }); // the app's page
  if (/arcgis/.test(url.host)) return county ? Response.json({ features: county }) : Response.json({ error: { code: 500 } });
  if (url.host !== "mls.test") return new Response("", { status: 503 });
  if (/OpenHouse/.test(u)) return Response.json({ value: [] });
  const one = decodeURIComponent(url.pathname).match(/Property\('(.+)'\)/);
  if (one) return mls.has(one[1]) ? Response.json(mls.get(one[1])) : new Response("", { status: 404 });
  const asked = [...f.matchAll(/ListingKey eq '([^']+)'/g)].map((m) => m[1]);
  if (asked.length) return Response.json({ value: [...mls.values()].filter((r) => asked.includes(r.ListingKey)) });
  if (/ModificationTimestamp gt/.test(f)) return Response.json({ value: [...mls.values()].filter((r) => r.changed) });
  return Response.json({ value: [...mls.values()].filter((r) => r.StandardStatus === "Active") });
};
const rec = (k, o = {}) => ({ ListingKey: k, ListingId: `M${k}`, StandardStatus: "Active", UnparsedAddress: "1 Main Street, Miami, FL 33101", City: "Miami", StateOrProvince: "FL", PostalCode: "33101",
  CountyOrParish: "Miami-Dade", Latitude: 25.77, Longitude: -80.2, ListPrice: 300000, PropertyType: "Residential", PropertySubType: "Single Family Residence", ModificationTimestamp: ago(9), changed: true, ...o });
const NO = { InternetConsumerCommentYN: false }, HIDE = { InternetAddressDisplayYN: false }, SHOW = { InternetAddressDisplayYN: true, InternetConsumerCommentYN: true };
const set = (k, o) => mls.set(k, { ...(mls.get(k) || rec(k)), ...o, changed: true });
async function sync() {
  const st = await S.getState();
  await S.setState({ ...st, lastRun: { ...st.lastRun, finishedAt: ago(3600) }, openHousesAt: ago(5), lastReconcileAt: ago(60) });
  return runSync();
}
async function fresh(...recs) {
  mls.clear(); purged.length = 0; purgeAnswer = 202;
  for (const k of ["reviews/all", "reviews/homes", "hidden-homes", "off-pages", "index", "cities/now", ...recs.map((r) => `listing/${r.ListingKey}`)]) await S.del(k);
  await S.setState({ mode: "live", phase: "idle", schema: INDEX_SCHEMA, lastSyncTimestamp: ago(60), initialCompletedAt: ago(9e5), lastReconcileAt: ago(60), lastRun: { finishedAt: ago(3600) }, openHousesAt: ago(5), streetCaps: true, version: ((await S.getState()).version || 0) + 1 });
  for (let i = 0; i < 16; i++) mls.set(`Z${i}`, rec(`Z${i}`, { UnparsedAddress: `${900 + i} Elm Street, Miami, FL 33101` })); // (a city page needs a few homes)
  for (const r of recs) mls.set(r.ListingKey, r);
  await sync();
}
const input = (o = {}) => ({ address: "1 Main Street, Miami, FL 33101", postalCode: "33101", tourDate: ago(86400).slice(0, 10), tourType: "open_house", ratings: { overall: 4 }, title: "A good solid home here", certified: true, ...o });
const who = (id) => ({ id, displayName: id });
const api = async (id) => (await (await reviewsFn(new Request("http://x/api/reviews", id ? { headers: { cookie: (await sessionCookie(new Request("http://x/"), who(id))).split(";")[0] } } : {}))).json()).reviews;
const onListing = async (k) => { const row = (await S.getIndex())[k]; return row ? SEO.reviewsForListing(SEO.rowToListing(k, row), await SEO.publishedReviews()).length : 0; };
const html = async (fn, path) => { const r = await fn(new Request(`http://x${path}`)); return { status: r.status, to: r.headers.get("location"), text: await r.text(), tag: r.headers.get("netlify-cache-tag") }; };
const open = (k) => listingFn(new Request(`http://x/api/idx/listing/${k}`), { params: { key: k } });
const withPurge = async (fn) => { Object.assign(process.env, { NETLIFY_PURGE_API_TOKEN: "t", SITE_ID: "s" }); try { return await fn(); } finally { delete process.env.NETLIFY_PURGE_API_TOKEN; delete process.env.SITE_ID; } };

/* ---------- 1. a review written before the seller hid the address ---------- */
test("1. hiding the address hides it on the home's reviews too, everywhere, and it comes back when it's shown again", async () => {
  await fresh(rec("A"));
  await R.createReview(input({ listingId: "A" }), who("ann"));
  await R.createReview(input({ listingId: "A-1-main-st-33101", title: "Seen it before, fine" }), who("bob")); // from "Look up a home"
  assert.match(JSON.stringify(await api()), /1 Main Street/);
  await withPurge(async () => { set("A", HIDE); await sync(); });
  const seen = (await api()).find((r) => r.listingId === "A");
  assert.ok(seen, "the review itself is still shown");
  assert.equal(seen.address, "Miami, FL 33101");
  assert.equal(seen.homeKey, null);
  assert.doesNotMatch(JSON.stringify(seen), /main/i);
  assert.equal(seen.onListings?.join() ?? "A", "A");
  assert.ok(!(await api()).some((r) => r.listingId !== "A" && r.onListings), "the other review doesn't say the home is listed");
  assert.equal(await onListing("A"), 1, "shown with the listing");
  const mine = (await api("ann")).find((r) => r.userId === "ann");
  assert.equal(mine.address, "1 Main Street, Miami, FL 33101", "its author still sees what it was");
  const page = await SEO.renderHomeReviewsPage("1-main-st-33101");
  assert.ok(page?.html); assert.doesNotMatch(page.html, /A good solid home/);
  const listed = await html(listingPage, "/homes/A-miami-fl-33101");
  assert.equal(listed.status, 200); assert.match(listed.text, /A good solid home/); assert.doesNotMatch(listed.text, /1 Main/i);
  assert.ok(purged.includes("reviews") && purged.includes("home-A") && purged.includes("city-miami"), purged.join());
  assert.equal((await S.getJSON("reviews/all"))[0].address, "1 Main Street, Miami, FL 33101", "the saved review isn't changed");
  // Under contract it stays hidden. Then the seller of the next listing shows it.
  set("A", { StandardStatus: "Pending" }); await sync();
  assert.doesNotMatch(JSON.stringify((await api()).filter((r) => r.listingId === "A")), /main/i);
  assert.equal(await SEO.reviewPageForListing("A"), null, "an old link to the listing doesn't lead to the address");
  set("A", { StandardStatus: "Active", ...SHOW }); await sync();
  assert.equal((await api()).find((r) => r.listingId === "A").address, "1 Main Street, Miami, FL 33101");
});
test("1. only the review: no page, sitemap entry or other listing leads from the address to the hidden listing", async () => {
  await fresh(rec("A"), rec("B"));
  await R.createReview(input({ listingId: "A" }), who("ann"));
  assert.deepEqual([await onListing("A"), await onListing("B")], [1, 1]);
  set("A", HIDE); await sync();
  assert.deepEqual([await onListing("A"), await onListing("B")], [1, 0], "B shows the address: a shared review would join the two");
  mls.delete("B"); set("B", { StandardStatus: "Closed" }); await sync();
  assert.equal(await SEO.renderHomeReviewsPage("1-main-st-33101"), null);
  assert.doesNotMatch(await SEO.renderSitemapPart(1), /1-main-st/);
  assert.equal((await reviewsPage(new Request("http://x/reviews/1-main-st-33101"))).status, 302);
});
test("1. a review whose own words say the address waits while it's hidden", async () => {
  await fresh(rec("A", { UnparsedAddress: "1840 NW 10th Avenue, Miami, FL 33101" }));
  await R.createReview(input({ listingId: "A", address: "1840 NW 10th Avenue, Miami, FL 33101", body: "I liked 1840 Northwest 10th Ave a lot." }), who("ann"));
  assert.equal((await api()).length, 1);
  set("A", HIDE); await sync(); assert.equal((await api()).length, 0);
  assert.equal((await api("ann"))[0].status, "waiting");
  set("A", SHOW); await sync(); assert.equal((await api()).length, 1);
});

/* ---------- 2. a review written while the address is hidden ---------- */
for (const [name, first] of [["shown", NO], ["hidden", { ...NO, ...HIDE }]]) test(`2. address ${name}, no reviews wanted: held, public once withdrawn, held on the next listing, shown when that seller allows it`, async () => {
  await fresh(rec("A", first));
  const { review } = await R.createReview(input({ listingId: "A" }), who("ann"));
  const counts = [(await api()).length];
  set("A", { StandardStatus: "Withdrawn", MlsStatus: "Withdrawn" }); await sync(); await sync(); counts.push((await api()).length);
  if (name === "hidden") assert.doesNotMatch(JSON.stringify(await api()), /main|"home"/i, "nothing tells which home it was");
  set("B", NO); await sync(); counts.push((await api()).length); assert.equal(await onListing("B"), 0);
  set("B", SHOW); await sync(); counts.push(await onListing("B"));
  assert.deepEqual(counts, [0, 1, 0, 1]);
  const pub = (await api())[0];
  assert.equal(pub.id, review.id);
  if (name === "hidden") { assert.deepEqual([pub.listingId, pub.onListings], ["B", ["B"]]); assert.ok(!("home" in pub) && !("home" in (await api("ann"))[0])); }
  assert.ok((await R.createReview(input({ listingId: "B" }), who("ann"))).errors.join().includes("already reviewed"));
});
test("2. hidden again on the next listing: the review goes with it and still says nothing", async () => {
  await fresh(rec("A", HIDE));
  await R.createReview(input({ listingId: "A" }), who("ann"));
  set("A", { StandardStatus: "Closed" }); set("B", HIDE); await sync(); await sync();
  assert.equal(await onListing("B"), 1); assert.doesNotMatch(JSON.stringify(await api()), /main/i);
});
test("2. the sync hadn't noted which home: the MLS is asked, and if that fails the sync fills it in", async () => {
  await fresh(rec("A", HIDE));
  await S.setJSON("hidden-homes", { A: null });
  await R.createReview(input({ listingId: "A" }), who("ann"));
  assert.equal((await S.getJSON("reviews/all"))[0].home, "1 main st 33101");
  await S.setJSON("reviews/all", (await S.getJSON("reviews/all")).map(({ home, ...r }) => r));
  set("A", {}); await sync();
  assert.equal((await S.getJSON("reviews/all"))[0].home, "1 main st 33101");
});
test("2. two hidden condos in one building with no unit given aren't taken for one home", async () => {
  const c = (k, parcel) => rec(k, { UnparsedAddress: "878 Crystal Lake Drive, Miami, FL 33101", PropertySubType: "Condominium", ParcelNumber: parcel, ...HIDE });
  await fresh(c("A", "48420538AA0100"), c("B", "48420538AA0200"));
  await R.createReview(input({ listingId: "A" }), who("ann"));
  assert.deepEqual([await onListing("A"), await onListing("B")], [1, 0]);
  await S.setJSON("hidden-homes", { A: "878 crystal lake dr 33101", B: "878 crystal lake dr 33101" }); // as noted before
  const h = await V.saveHidden(await S.getIndex());
  assert.notEqual(h.A, h.B);
});

/* ---------- 3. units, buildings, towers ---------- */
test("3. units in buildings and towers are homes of their own, and so are their reviews", async () => {
  const at = (street, unit, k) => rec(k, { UnparsedAddress: `${street}, Miami, FL 33101`, UnitNumber: unit, PropertySubType: "Condominium" });
  const pairs = [[["100 Ocean Drive BLDG-2", "4B"], ["100 Ocean Drive BLDG-2", "5B"]], [["100 Ocean Drive Building: 2", "4B"], ["100 Ocean Drive Building: 2", "5B"]],
    [["100 Ocean Drive Tower 1", "4B"], ["100 Ocean Drive Tower 2", "4B"]], [["100 Ocean Drive, Tower 1", "4B"], ["100 Ocean Drive, Tower 2", "4B"]], [["100 Ocean Drive, North Tower", "4B"], ["100 Ocean Drive, South Tower", "4B"]],
    [["100 Ocean Drive, Phase 1", "4B"], ["100 Ocean Drive, Phase 2", "4B"]], [["100 Ocean Drive, Phase 1", null], ["100 Ocean Drive, Phase 1", ""]]];
  for (const [a, b] of pairs) {
    await fresh(at(...a, "U1"), at(...b, "U2"));
    await R.createReview(input({ listingId: "U1" }), who("ann"));
    assert.deepEqual([await onListing("U1"), await onListing("U2")], [1, 0], `${a} / ${b}`);
    assert.ok((await R.createReview(input({ listingId: "U2" }), who("ann"))).review, `${b}: not a duplicate`);
  }
});
test("3. the same unit written another way is still the same home; streets named after towers are streets", () => {
  const k = (a) => homeKey(`${a}, Miami, FL 33101`);
  for (const a of ["100 Ocean Dr Bldg 2 Unit 4B", "100 Ocean Drive, BLDG-2, Unit 4B", "100 Ocean Dr Building: 2 #4-B", "100 Ocean Dr Building No. 2, Apt 4B", "100 Ocean Dr, Tower 2, 4B", "100 Ocean Dr Tower II #4B"]) assert.equal(k(a), "100 ocean dr 2 4b 33101", a);
  assert.equal(k("100 Ocean Dr North Tower #4B"), k("100 Ocean Drive, Tower North, Unit 4B"));
  assert.equal(k("4090 Tower Pointe Way"), "4090 tower pointe way 33101");
  assert.equal(k("55 North Tower Road"), "55 n tower rd 33101");
  assert.equal(R.reviewHomeKey({ homeKey: "100 ocean dr tower 2 4b 33101", keyV: 2 }), k("100 Ocean Dr Tower 2 #4B"), "keys saved before");
});

/* ---------- 4. the listing page hears of it before the sync ---------- */
test("4. an address hidden, found by opening the listing: gone from every page at once", async () => {
  await fresh(rec("A"));
  await R.createReview(input({ listingId: "A" }), who("ann"));
  assert.match(await C.renderCityPage("miami"), /1 Main Street/);
  mls.set("A", { ...mls.get("A"), ...HIDE, changed: false }); // the sync hasn't heard
  await withPurge(async () => {
    purgeAnswer = 429; const l = await (await open("A")).json();
    assert.equal(l.AddressHidden, true); assert.doesNotMatch(JSON.stringify(l), /1 Main/);
    assert.doesNotMatch(await C.renderCityPage("miami"), /1 Main/);
    assert.doesNotMatch((await html(listingPage, "/homes/A-1-main-street-miami-fl-33101")).text, /1 Main/);
    assert.doesNotMatch((await html(listingPage, "/homes/A-miami-fl-33101")).text, /1 Main/);
    assert.doesNotMatch(JSON.stringify(await api()), /1 Main/);
    const due = Object.keys((await S.getJSON("off-pages")).purge);
    assert.deepEqual(due.sort(), ["city-miami", "home-A", "reviews"]);
    assert.equal(purged.length, 0);
    purgeAnswer = 202; await runSync(); // a minute later: not due, but the pages are
    assert.deepEqual([...new Set(purged)].sort(), due);
    assert.deepEqual((await S.getJSON("off-pages")).purge, {});
  });
  set("A", {}); await sync();
  assert.doesNotMatch(await C.renderCityPage("miami"), /1 Main/);
  assert.equal((await S.getJSON("hidden-homes")).A, "1 main st 33101");
});
test("4. a listing taken off the internet, or gone from the MLS: its copies are cleared too", async () => {
  for (const gone of [() => mls.set("A", { ...mls.get("A"), InternetEntireListingDisplayYN: false, changed: false }), () => mls.delete("A")]) {
    await fresh(rec("A"));
    await C.renderCityPage("miami"); gone();
    await withPurge(async () => { assert.equal((await open("A")).status, 410); });
    assert.deepEqual([...purged].sort(), ["city-miami", "home-A"]);
    assert.doesNotMatch(await C.renderCityPage("miami"), /1 Main/);
    assert.equal((await html(listingPage, "/homes/A-1-main-street-miami-fl-33101")).status, 410);
  }
});
test("4. a sync that was already running doesn't put it back", async () => {
  await fresh(rec("A"), rec("B", { UnparsedAddress: "2 Main Street, Miami, FL 33101" }));
  set("Z1", { ListPrice: 1e6 }); for (const k of ["A", "B"]) mls.set(k, { ...mls.get(k), changed: false });
  const before = globalThis.fetch; let once = true;
  globalThis.fetch = async (u, o) => { // while the sync waits for the MLS, two listings are opened
    if (once && /ModificationTimestamp/.test(decodeURIComponent(u))) { once = false; const r = await before(u, o); mls.set("A", { ...mls.get("A"), ...HIDE }); mls.delete("B"); await open("A"); await open("B"); return r; }
    return before(u, o);
  };
  try { await sync(); } finally { globalThis.fetch = before; }
  const index = await S.getIndex();
  assert.ok(V.addressHiddenIn(index.A)); assert.equal(index.B, undefined); assert.equal(index.Z1[0] === undefined, false);
  assert.ok("A" in (await S.getJSON("hidden-homes")));
});

/* ---------- 5. clearing pages needs an answer ---------- */
test("5. without the token the pages stay on the list, and go when it's back", async () => {
  await fresh(rec("A")); set("A", HIDE); await sync(); // (no token here)
  assert.ok((await S.getJSON("off-pages")).purge["home-A"]); assert.equal(await V.clearPages(), -1);
  await withPurge(async () => { await runSync(); });
  assert.deepEqual([...purged].sort(), ["city-miami", "home-A"]);
  assert.equal(await V.clearPages(), 0);
});

test("5. all groups share four seconds and only confirmed tags leave the queue", async (t) => {
  await fresh(rec("A"));
  const timer = new AbortController(), budgets = [], sends = [];
  t.mock.method(AbortSignal, "timeout", (ms) => { budgets.push(ms); return timer.signal; });
  await withPurge(async () => {
    await V.noteOff([], Array.from({ length: 95 }, (_, i) => `home-${i}`));
    const request = t.mock.method(globalThis, "fetch", async (_, o) => {
      sends.push(JSON.parse(o.body).cache_tags);
      if (sends.length === 1) return new Response("", { status: 202 });
      timer.abort(new DOMException("deadline", "TimeoutError"));
      o.signal.throwIfAborted();
    });
    assert.equal(await V.clearPages(), -1);
    assert.deepEqual(budgets, [4000]);
    assert.deepEqual(sends.map((tags) => tags.length), [40, 40]);
    const pending = Object.keys((await S.getJSON("off-pages")).purge);
    assert.equal(pending.length, 55);
    assert.ok(sends[0].every((tag) => !pending.includes(tag)));
    assert.ok(sends[1].every((tag) => pending.includes(tag)));
    assert.equal((await V.clearing()).refused, "no answer in time");
    request.mock.restore();
    t.mock.restoreAll();
    assert.equal(await V.clearPages(), 55);
    assert.deepEqual(purged, pending);
    assert.equal(await V.clearing(), null);
  });
});

test("5. a long list goes in small groups, and a Netlify that keeps refusing isn't asked every minute", async () => {
  await fresh(rec("A"));
  const before = globalThis.fetch, sizes = []; let answer = 200;
  await withPurge(async () => {
    const inner = globalThis.fetch;
    globalThis.fetch = async (u, o) => { if (!/v1\/purge/.test(String(u))) return inner(u, o); sizes.push(JSON.parse(o.body).cache_tags.length); if (answer === 0) throw new DOMException("slow", "TimeoutError"); return new Response("", { status: answer }); };
    await V.noteOff([], Array.from({ length: 95 }, (_, i) => `home-${i}`));
    assert.equal(await V.clearPages(), 95); assert.deepEqual(sizes, [40, 40, 15]); assert.equal(await V.clearing(), null);
    await V.noteOff([], ["home-x"]); await new Promise((r) => setTimeout(r, 5)); answer = 0; sizes.length = 0;
    for (let i = 0; i < 10; i++) await V.clearPages();
    assert.equal(sizes.length, 3); // then it waits
    assert.deepEqual({ ...(await V.clearing()), lastTry: 0 }, { waiting: 1, refused: "no answer in time", tries: 3, lastTry: 0 });
    await new Promise((r) => setTimeout(r, 5)); await V.noteOff([], ["home-y"]); answer = 200; // a new one goes at once, and takes the other along
    assert.equal(await V.clearPages(), 2); assert.equal(await V.clearing(), null);
  });
  globalThis.fetch = before;
});

/* ---------- 7. records of an older matcher ---------- */
test("7. a record from an older matcher whose new lookup failed is looked up in the background", async () => {
  await fresh(rec("A"));
  await S.setJSON("parcel/A", { at: ago(5), v: 5, status: "matched", parcel: { ParcelId: "OLD" } });
  await S.setJSON("parcel-queue", ["A"]);
  county = [];
  try { assert.equal(await D.warmParcels(Date.now() + 9000), 1); } finally { county = null; }
  assert.equal((await S.getJSON("parcel/A")).v, D.MATCH_VERSION);
  assert.deepEqual(await S.getJSON("parcel-queue"), []);
});

/* ---------- Dec 25: records don't wait on the state's server without need ---------- */
test("an older record the current rules agree with is kept without asking the state, and one that isn't is looked up", async () => {
  await fresh(rec("A"));
  const row = (await S.getIndex()).A, street = row[3];
  await S.setJSON("parcel/A", { at: ago(5), v: 4, status: "matched", parcel: { ParcelId: "OLD12345678", SitusAddress: street.toUpperCase(), JustValue: 7 } });
  county = [];
  try {
    const r = await D.getParcel("A"), fits = (await import("../netlify/lib/parcels.mjs")).stillFits({ StreetAddress: street, ParcelNumber: null, PropertyType: row[13] }, { ParcelId: "OLD12345678", SitusAddress: street.toUpperCase() });
    assert.equal(fits, true); assert.equal(r.parcel?.JustValue, 7); assert.equal((await S.getJSON("parcel/A")).v, D.MATCH_VERSION);
    await S.setJSON("parcel/A", { at: ago(5), v: 4, status: "matched", parcel: { ParcelId: "OLD12345678", SitusAddress: "99 ELSEWHERE CT", JustValue: 7 } });
    assert.notEqual((await D.getParcel("A")).parcel?.JustValue, 7);
  } finally { county = null; }
});
