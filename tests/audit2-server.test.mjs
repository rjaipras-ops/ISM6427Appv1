// The second audit (Dec 23 2026), server side. A stand-in for the MLS answers the real sync; what visitors get is read
// from the real public API and pages. Scenarios A to I are the owner's: writing a review and showing it are separate.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit2-"));
process.env.SPARK_API_BEARER_TOKEN = "x"; process.env.SPARK_API_BASE_URL = "http://mls.test/Reso/OData";
process.env.SESSION_SECRET ||= "test-secret-for-the-second-audit-tests";
const S = await import("../netlify/lib/store.mjs");
const { runSync } = await import("../netlify/lib/sync.mjs");
const R = await import("../netlify/lib/reviews.mjs");
const SEO = await import("../netlify/lib/seo.mjs");
const L = await import("../netlify/lib/leads.mjs");
const { getParcel, MATCH_VERSION } = await import("../netlify/lib/detail.mjs");
const { normalizeListing } = await import("../netlify/lib/normalize.mjs");
const { INDEX_SCHEMA, INDEX_FIELDS } = await import("../netlify/lib/index-format.mjs");
const { saveSettings } = await import("../netlify/lib/moderation.mjs");
const { sessionCookie } = await import("../netlify/lib/auth.mjs");
const { homeKey, sameHome } = await import("../js/homekey.js");
const reviewsFn = (await import("../netlify/functions/reviews.mjs")).default;
const listingFn = (await import("../netlify/functions/idx-listing.mjs")).default;
const starterFn = (await import("../netlify/functions/idx-listings.mjs")).default;

const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
/* ---------- a stand-in for the MLS ---------- */
const mls = new Map();
let down = false, blind = null; // blind: keys the MLS forgets to mention in lists (an incomplete answer)
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = async (u) => {
  const url = new URL(u), f = url.searchParams.get("$filter") || "";
  if (/OpenHouse/.test(u)) return Response.json({ value: [] });
  if (url.host !== "mls.test") return new Response("", { status: 503 });
  if (down) return new Response("trouble", { status: 400 });
  const one = decodeURIComponent(url.pathname).match(/Property\('(.+)'\)/);
  if (one) return mls.has(one[1]) ? Response.json(mls.get(one[1])) : new Response("", { status: 404 });
  const asked = [...f.matchAll(/ListingKey eq '([^']+)'/g)].map((m) => m[1]);
  if (asked.length > 75) return new Response("You have exceeded the maximum expression count.", { status: 400 }); // as the real feed does
  const all = [...mls.values()].filter((r) => !blind?.has(r.ListingKey));
  if (asked.length) return Response.json({ value: [...mls.values()].filter((r) => asked.includes(r.ListingKey)) });
  if (/ModificationTimestamp gt/.test(f)) return Response.json({ value: all.filter((r) => r.changed) });
  return Response.json({ value: all.filter((r) => r.StandardStatus === "Active") });
};
const rec = (k, o = {}) => ({ ListingKey: k, ListingId: `M${k}`, StandardStatus: "Active", UnparsedAddress: "1 Main Street, Miami, FL 33101", City: "Miami", StateOrProvince: "FL", PostalCode: "33101",
  CountyOrParish: "Miami-Dade", Latitude: 25.77, Longitude: -80.2, ListPrice: 300000, PropertyType: "Residential", PropertySubType: "Single Family Residence", ModificationTimestamp: ago(9), changed: true, ...o });
const NO = { InternetConsumerCommentYN: false };
const set = (k, o) => mls.set(k, { ...(mls.get(k) || rec(k)), ...o, changed: true });
const state = (o) => ({ mode: "live", phase: "idle", schema: INDEX_SCHEMA, lastSyncTimestamp: ago(60), initialCompletedAt: ago(9e5), lastReconcileAt: ago(60), lastRun: { finishedAt: ago(3600) }, openHousesAt: ago(5), streetCaps: true, version: 1, ...o });
/** One run of the sync, as if the last one was a while ago. `daily`: the daily check instead of the changes. */
async function sync({ daily = false } = {}) {
  const st = await S.getState();
  await S.setState({ ...st, lastRun: { ...st.lastRun, finishedAt: ago(3600) }, openHousesAt: ago(5), ...(daily ? { lastReconcileAt: ago(9e4), phase: "idle" } : { lastReconcileAt: ago(60) }) });
  return runSync();
}
/** Some hours go by, as far as the MLS being asked again is concerned. */
async function later(hours) {
  const w = await S.getJSON("reviews/homes");
  for (const e of Object.values(w?.homes || {})) for (const x of Object.values(e.listings)) for (const k of ["asked", "miss", "gone"]) if (x[k]) x[k] -= hours * 3600e3;
  if (w) await S.setJSON("reviews/homes", w);
  await S.setState({ ...(await S.getState()), homesDue: 1 });
}
async function fresh(...recs) {
  mls.clear(); down = false; blind = null;
  for (const k of ["reviews/all", "reviews/homes", "hidden-homes", "index"]) await S.del(k);
  await S.setState(state({ version: (await S.getState()).version + 1 }));
  mls.set("Z", rec("Z", { UnparsedAddress: "900 Elm Street, Miami, FL 33101" })); // there is always something else for sale
  for (const r of recs) mls.set(r.ListingKey, r);
  await sync();
}
const input = (o = {}) => ({ address: "1 Main Street, Miami, FL 33101", postalCode: "33101", tourDate: ago(86400).slice(0, 10), tourType: "open_house", ratings: { overall: 4 }, title: "A good solid home here", certified: true, ...o });
const who = (id) => ({ id, displayName: id });
const api = async () => (await (await reviewsFn(new Request("http://x/api/reviews"))).json()).reviews;
const shown = async () => (await api()).length;
const mine = async (id) => { const cookie = (await sessionCookie(new Request("http://x/"), who(id))).split(";")[0]; return (await (await reviewsFn(new Request("http://x/api/reviews", { headers: { cookie } }))).json()).reviews.filter((r) => r.userId === id); };
const onListing = async (k) => { const row = (await S.getIndex())[k]; return row ? SEO.reviewsForListing(SEO.rowToListing(k, row), await SEO.publishedReviews()).length : 0; };
/** Everywhere a review could show: the API, the listing's page, the permanent page and the sitemap. */
async function everywhere(k, slug = "1-main-st-33101") {
  const page = await SEO.renderHomeReviewsPage(slug), map = await SEO.renderSitemapPart(1);
  return { api: await shown(), listing: await onListing(k), page: Boolean(page?.html), sitemap: map.includes(`/reviews/${slug}`) };
}
const NOWHERE = { api: 0, listing: 0, page: false, sitemap: false };

/* ---------- Finding 4: scenarios A to I ---------- */
test("A. a listing that allows reviews: public straight away", async () => {
  await fresh(rec("A"));
  const r = await R.createReview(input({ listingId: "A" }), who("ann"));
  assert.equal(r.held, false);
  assert.deepEqual(await everywhere("A"), { api: 1, listing: 1, page: false, sitemap: false }); // (its permanent page leads to the listing)
});

test("B and C. a seller who said no: taken and kept private, public by itself once the MLS says the listing ended", async () => {
  await fresh(rec("B", NO));
  const r = await R.createReview(input({ listingId: "B" }), who("ben"));
  assert.ok(r.review, "always accepted");
  assert.equal(r.held, true);
  assert.match(r.heldReasons.join(), /saved and will be published after it leaves the market/);
  assert.deepEqual(await everywhere("B"), NOWHERE);
  assert.equal((await mine("ben"))[0].status, "waiting", "its author sees it");
  const starter = await (await starterFn(new Request("http://x/api/idx/starter?reviewed=1"))).json();
  assert.ok(!JSON.stringify(starter.rows?.[0] || "").includes('"B"') || !starter.matched, "not counted as a reviewed home");
  // Under contract, and temporarily off market: still listed.
  for (const s of [{ StandardStatus: "Pending" }, { StandardStatus: "Active Under Contract" }, { StandardStatus: "Withdrawn", MlsStatus: "Temporarily Off Market" }]) {
    set("B", s); await sync(); await later(2); await sync();
    assert.equal((await S.getIndex()).B, undefined);
    assert.deepEqual(await everywhere("B"), NOWHERE, JSON.stringify(s));
  }
  set("B", { StandardStatus: "Closed", MlsStatus: "Closed" }); await later(2); await sync();
  assert.deepEqual(await everywhere("B"), { api: 1, listing: 0, page: true, sitemap: true });
  assert.equal((await mine("ben"))[0].status, "published");
});

test("D and E. listed again under a new number: shown when the new seller allows it, held back when not", async () => {
  await fresh(rec("B", NO));
  await R.createReview(input({ listingId: "B" }), who("ben"));
  set("B", { StandardStatus: "Expired" }); set("D", {}); await sync(); await sync();
  assert.deepEqual(await everywhere("D"), { api: 1, listing: 1, page: false, sitemap: false });
  set("D", { StandardStatus: "Canceled" }); set("E", NO); await sync(); await sync();
  assert.deepEqual(await everywhere("E"), NOWHERE);
  const more = await R.createReview(input({ listingId: "E" }), who("eve"));
  assert.ok(more.review); assert.equal(more.held, true);
  assert.equal((await R.allReviews()).length, 2, "nothing is ever deleted");
  set("E", { StandardStatus: "Closed" }); await sync(); await sync();
  assert.equal(await shown(), 2);
});

test("F. the seller changes their mind while the home is for sale, and while it's under contract", async () => {
  await fresh(rec("F"));
  await R.createReview(input({ listingId: "F" }), who("fay"));
  assert.equal(await shown(), 1);
  set("F", NO); await sync();
  assert.deepEqual(await everywhere("F"), NOWHERE);
  set("F", { InternetConsumerCommentYN: true }); await sync();
  assert.equal(await shown(), 1);
  set("F", { StandardStatus: "Pending", InternetConsumerCommentYN: false }); await sync(); await later(2); await sync();
  assert.equal(await shown(), 0);
  set("F", { InternetConsumerCommentYN: true }); await later(2); await sync();
  assert.equal(await shown(), 1);
});

test("G. a listing that only drops out of our data is not a listing that ended", async () => {
  await fresh(rec("G", NO));
  await R.createReview(input({ listingId: "G" }), who("gus"));
  blind = new Set(["G"]); await sync({ daily: true }); // an incomplete answer to the daily check
  assert.equal((await S.getIndex()).G, undefined);
  assert.equal(await shown(), 0);
  await later(48); await sync(); // the MLS still knows it, as Active
  assert.equal(await shown(), 0);
  down = true; await later(48); await sync(); await sync(); // an outage
  assert.equal(await shown(), 0);
  down = false;
  const { homes } = (await S.getJSON("reviews/homes")) || {}; // our own listings file is gone
  assert.ok(homes);
  await S.del("index"); await S.setState(state({ version: 900 })); await sync();
  assert.equal(await shown(), 0);
  const during = await R.createReview(input({ listingId: "G" }), who("gil"));
  assert.ok(during.review, "still accepted"); assert.equal(during.held, true);
  // Really removed from the MLS: only after two answers most of a day apart, from an answer that lists other homes.
  mls.delete("G"); blind = null; await sync();
  await later(2); await sync();
  assert.equal(await shown(), 0, "one answer isn't enough");
  await later(21); await sync();
  assert.equal(await shown(), 2);
});

test("G. no list of reviewed homes at all: nothing is shown until it's made again", async () => {
  await fresh(rec("A"));
  await R.createReview(input({ listingId: "A" }), who("ann"));
  await S.del("reviews/homes");
  assert.equal(await shown(), 0);
  set("Z", {}); await sync();
  assert.equal(await shown(), 1);
});

test("H. units of one building don't affect each other", async () => {
  const unit = (k, n, o) => rec(k, { UnparsedAddress: `100 Ocean Drive, Unit ${n}, Miami, FL 33101`, UnitNumber: n, PropertySubType: "Condominium", ...o });
  await fresh(unit("U4", "4B", NO), unit("U5", "5B"));
  assert.equal((await R.createReview(input({ listingId: "U4", address: "100 Ocean Drive, Unit 4B, Miami, FL 33101" }), who("hal"))).held, true);
  const b = await R.createReview(input({ listingId: "U5", address: "100 Ocean Drive, Unit 5B, Miami, FL 33101" }), who("hal"));
  assert.ok(b.review, "the same person may review both"); assert.equal(b.held, false);
  assert.deepEqual([await onListing("U4"), await onListing("U5"), await shown()], [0, 1, 1]);
});

test("I. written from Look up a home while a restricted listing of it is active", async () => {
  await fresh(rec("I", NO));
  for (const [id, address] of [["A-1-main-st-33101", "1 Main St, Miami, FL 33101"], ["P-23-3141590010010", "1 MAIN ST, Miami, FL 33101"]]) {
    const r = await R.createReview(input({ listingId: id, address }), who(`i${id[0]}`));
    assert.ok(r.review); assert.equal(r.held, true);
  }
  assert.deepEqual(await everywhere("I"), NOWHERE);
});

test("two listings of one home at the same time: the stricter one counts", async () => {
  await fresh(rec("X"), rec("Y", NO));
  await R.createReview(input({ listingId: "X" }), who("ann"));
  assert.deepEqual(await everywhere("X"), NOWHERE);
  set("Y", { StandardStatus: "Withdrawn", MlsStatus: "Withdrawn" }); await sync(); await sync();
  assert.equal(await shown(), 1);
});

test("a listing whose address is hidden and whose seller said no: held back, without telling why", async () => {
  await fresh(rec("H", { ...NO, InternetAddressDisplayYN: false }));
  const r = await R.createReview(input({ listingId: "A-1-main-st-33101" }), who("cat"));
  assert.ok(r.review); assert.equal(r.held, true);
  assert.doesNotMatch(r.heldReasons.join(), /seller/, "that would say the home is for sale");
  assert.equal(await shown(), 0);
  assert.doesNotMatch(JSON.stringify(await api()), /"H"/);
});

test("moderation and the site's own switch stay in charge", async () => {
  await fresh(rec("B", NO));
  const { review } = await R.createReview(input({ listingId: "B", title: "Call me at 305-555-0100 please" }), who("ben"));
  assert.equal(review.status, "pending");
  set("B", { StandardStatus: "Closed" }); await sync(); await sync();
  assert.equal(await shown(), 0, "a review waiting for a check isn't published by a sale");
  await R.moderate(review.id, "approve", { email: "o@x" });
  assert.equal(await shown(), 1);
  await R.moderate(review.id, "hide", { email: "o@x" });
  assert.equal(await shown(), 0);
  // Turned off by the site: no new reviews, unlike the MLS setting.
  await fresh(rec("A")); await saveSettings({ reviewsDisabled: ["1 Main Street, Miami, FL 33101"] });
  assert.match((await R.createReview(input({ listingId: "A" }), who("ann"))).errors[0], /turned off/);
  await saveSettings({ reviewsDisabled: [] });
});

test("a review that isn't shown can't be voted on or reported by others", async () => {
  await fresh(rec("B", NO));
  const { review } = await R.createReview(input({ listingId: "B" }), who("ben"));
  assert.equal(await R.markHelpful(review.id, who("x")), null);
  assert.equal((await R.reportReview(review.id, who("x"), "spam", "")).status, 404);
});

/* ---------- Finding 3: which home ---------- */
test("a unit is a unit however it is written, and never lost", () => {
  const k = (a) => homeKey(`${a}, Miami Beach, FL 33139`);
  for (const a of ["100 Ocean Drive, Unit 4B", "100 Ocean Dr Unit 4B", "100 Ocean Dr Apt 4B", "100 Ocean Drive Apartment 4-B", "100 Ocean Dr #4B", "100 Ocean Dr, # 4 B", "100 Ocean Dr 4B", "100 OCEAN DR, 4B"]) assert.equal(k(a), "100 ocean dr 4b 33139", a);
  assert.notEqual(k("100 Ocean Drive, Unit 4B"), k("100 Ocean Drive, Unit 5B"));
  assert.notEqual(k("100 Ocean Dr, Bldg 1, Unit 4"), k("100 Ocean Dr, Bldg 2, Unit 4"));
  assert.notEqual(k("100 Ocean Dr Bldg 3 Unit 4"), k("100 Ocean Dr Unit 34"));
  assert.equal(k("3880 N Highway A1A, Unit 604"), k("3880 N A1A #604"));
  assert.equal(k("500 State Road 7 #12"), k("500 SR 7, Apt 12"));
  assert.notEqual(k("500 State Road 7"), k("500 State Road 7 #7"));
  assert.notEqual(k("1020 NW 9th Ave"), k("1020 SW 9th Ave"));
  assert.notEqual(homeKey("1 Main St, Miami, FL 33101"), homeKey("1 Main St, Stuart, FL 34994"));
  assert.ok(sameHome("100 Ocean Dr, Unit 4B, Miami Beach, FL 33139", "100 Ocean Drive #4-B, Miami Beach, FL 33139"));
  assert.ok(!sameHome("100 Ocean Dr, Unit 4B, Miami Beach, FL 33139", "100 Ocean Drive, Miami Beach, FL 33139"));
});

test("the MLS's own unit field is kept in the address, and not added twice", () => {
  const a = (UnparsedAddress, UnitNumber, sub = "Condominium") => normalizeListing(rec("N", { UnparsedAddress, UnitNumber, PropertySubType: sub })).StreetAddress;
  assert.equal(a("100 Ocean Drive, Miami, FL 33101", "4B"), "100 Ocean Drive #4B");
  assert.match(a("100 Ocean Drive, Unit 4B, Miami, FL 33101", "4B"), /^100 Ocean Drive Unit 4B$/i);
  assert.match(a("100 Ocean Drive 4-B, Miami, FL 33101", "4B"), /^100 Ocean Drive 4-B$/i);
  assert.equal(a("318 Mansfield H, Miami, FL 33101", "H"), "318 Mansfield H");
  assert.equal(a("100 Ocean Drive, Miami, FL 33101", "N/A"), "100 Ocean Drive");
  assert.equal(a("12 Oak Lane, Miami, FL 33101", "12", "Townhouse"), "12 Oak Lane");
  assert.equal(a("12 Oak Lane, Miami, FL 33101", "7", "Single Family Residence"), "12 Oak Lane");
});

test("condos whose listing gives no unit are never taken for each other; the parcel number follows the home", async () => {
  const c = (k, parcel, o) => rec(k, { UnparsedAddress: "878 Crystal Lake Drive, Miami, FL 33101", PropertySubType: "Condominium", ParcelNumber: parcel, ...o });
  const at = "878 Crystal Lake Drive, Miami, FL 33101";
  await fresh(c("P1", "48420538AA0100"), c("P2", "48420538AA0200"));
  for (const k of ["P1", "P2"]) await listingFn(new Request(`http://x/api/idx/listing/${k}`), { params: { key: k } }); // someone opened them
  const one = await R.createReview(input({ listingId: "P1", address: at }), who("pat"));
  assert.ok(one.review);
  assert.ok((await R.createReview(input({ listingId: "P2", address: at }), who("pat"))).review, "not a duplicate");
  await sync();
  assert.deepEqual([await onListing("P1"), await onListing("P2")], [1, 1]);
  // P1 sells and the same parcel is listed again, by a seller who says no.
  set("P1", { StandardStatus: "Closed" }); mls.set("P3", c("P3", "48420538AA0100", NO)); await sync(); await sync();
  assert.deepEqual([await onListing("P3"), await onListing("P2"), await shown()], [0, 1, 1]);
  set("P3", { InternetConsumerCommentYN: true }); await sync();
  assert.deepEqual([await onListing("P3"), await onListing("P2")], [1, 1]);
  const back = (await api()).find((r) => r.listingId === "P1");
  assert.deepEqual(back.onListings, ["P3"], "the page is told which listing it belongs to");
});

test("reviews saved before this change keep working: their home is read again from their address", async () => {
  await fresh(rec("U5", { UnparsedAddress: "100 Ocean Drive, Unit 5B, Miami, FL 33101", PropertySubType: "Condominium" }));
  const old = { id: "o1", listingId: "U4", userId: "old", displayName: "Old", createdAt: ago(9e6), status: "published", address: "100 Ocean Drive, Unit 4B, Miami, FL 33101", homeKey: "100 ocean dr 33101", postalCode: "33101", tour: { date: "2026-10-01", type: "open_house" }, ratings: { overall: 2 }, title: "Loud street in front" };
  await S.setJSON("reviews/all", [old, { ...old, id: "o2", userId: "w", waitFor: "U4" }]);
  mls.set("U4", rec("U4", { StandardStatus: "Closed", changed: false }));
  set("Z", {}); await sync();
  assert.equal(await onListing("U5"), 0);
  assert.equal(await shown(), 2);
  assert.deepEqual((await S.getJSON("reviews/all"))[0], old, "the saved review itself isn't touched");
});

/* ---------- Finding 5: hidden addresses ---------- */
test("the stricter address setting wins over a page saved minutes ago", async () => {
  await fresh(rec("P", { ParcelNumber: "0132010010010" }));
  const get = async () => (await listingFn(new Request("http://x/api/idx/listing/P"), { params: { key: "P" } })).json();
  const before = await get();
  assert.match(before.UnparsedAddress, /1 Main/);
  set("P", { InternetAddressDisplayYN: false }); await sync();
  await S.setJSON("listing/P", { fetchedAt: ago(30), listing: before }); // saved again by a page opened at that moment
  await S.setJSON("parcel/P", { at: ago(5), v: MATCH_VERSION, status: "matched", parcel: { address: "1 MAIN ST" } });
  assert.deepEqual(await getParcel("P"), { status: "no_match", parcel: null });
  assert.equal(await S.getJSON("parcel/P"), null);
  const now = await get();
  assert.doesNotMatch(JSON.stringify(now), /1 Main|0132010010010/);
  // The other way round: the saved page says hidden, our list doesn't yet.
  await fresh(rec("P", {})); await S.setJSON("listing/P", { fetchedAt: ago(30), listing: { ...before, AddressHidden: true } });
  assert.equal((await getParcel("P")).status, "no_match");
  // Comments are a setting of their own: a hidden address doesn't stop reviews, nor the other way round.
  await fresh(rec("P", { InternetAddressDisplayYN: false }));
  await R.createReview(input({ listingId: "P" }), who("ann"));
  assert.equal(await shown(), 1);
});

/* ---------- Finding 6: the daily check ---------- */
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(i + a));
const row = () => { const r = Array(INDEX_FIELDS.length + 1).fill(null); r[INDEX_FIELDS.length] = 0; return r; };
const left = async () => Object.keys(await S.getIndex());
async function daily(given) { mls.clear(); for (const k of given) mls.set(k, { ListingKey: k, StandardStatus: "Active" }); return sync({ daily: true }); }
test("homes are removed in numbers only when each one is missing twice", async () => {
  for (const k of ["reviews/all", "reviews/homes"]) await S.del(k);
  const all = range(1, 1200), start = async (keys = all) => { await S.setIndex(Object.fromEntries(keys.map((k) => [k, row()]))); await S.setState(state({ version: (await S.getState()).version + 1 })); await S.del("reconcile-missing"); };
  await start();
  await daily(range(1, 600)); assert.equal((await left()).length, 1200);
  await daily(range(601, 1200)); assert.equal((await left()).length, 1200, "two answers that disagree remove nothing");
  await daily(range(601, 1200)); assert.deepEqual(await left(), range(601, 1200), "two that agree do");
  assert.equal((await S.getState()).bigDrop, null);
  await start();
  await daily(range(1, 600)); await daily(range(301, 1200));
  assert.equal((await left()).length, 1200);
  await daily(range(1, 1195)); assert.deepEqual(await left(), range(1, 1195), "a few at a time: at once");
  // A small feed, and an empty answer.
  await start(range(1, 400));
  for (let i = 0; i < 3; i++) { await daily([]); assert.equal((await left()).length, 400); }
  await daily(range(1, 200)); assert.equal((await left()).length, 400);
});
test("an answer without a list, and a run that was overtaken, change nothing", async () => {
  const st = state({ version: 50 });
  await S.setIndex({ 1: row() }); await S.setState(st);
  const ok = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ error: "busy" });
  await runSync();
  let now = await S.getState();
  assert.ok(now.lastRun.error); assert.equal(now.lastSyncTimestamp, st.lastSyncTimestamp, "nothing is skipped over");
  // A second run starts (and finishes) while this one waits for the MLS.
  await S.setState({ ...now, lastRun: { ...now.lastRun, finishedAt: ago(3600) } });
  globalThis.fetch = async () => { await S.setIndex({ 1: row(), 2: row() }); await S.setState({ ...(await S.getState()), lastAttemptAt: "newer" }); return Response.json({ value: [] }); };
  await runSync();
  globalThis.fetch = ok;
  assert.deepEqual(await left(), ["1", "2"]);
});

test("many reviewed homes sold at once: all of them are asked about, within what the feed accepts in one question", async () => {
  const ids = Array.from({ length: 120 }, (_, i) => `N${i}`);
  await fresh(...ids.map((k, i) => rec(k, { UnparsedAddress: `${i + 100} Many Street, Miami, FL 33101`, ...NO })));
  await S.setJSON("reviews/all", ids.map((k, i) => ({ id: `r${k}`, listingId: k, address: `${i + 100} Many Street, Miami, FL 33101`, postalCode: "33101", propertyType: "Single Family", userId: `u${i}`, status: "published", createdAt: ago(9), ratings: { overall: 4 }, title: "A good solid home here" })));
  await later(0); await sync();
  assert.equal(await shown(), 0);
  for (const k of ids) set(k, { StandardStatus: "Closed", MlsStatus: "Closed" });
  for (let i = 0; i < 4; i++) await sync();
  assert.equal(await shown(), 120);
});

test("opening a home while the MLS answers with something odd doesn't take it off the site", async () => {
  await fresh(rec("Q")); await S.del("listing/Q");
  const ok = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ value: [] });
  await listingFn(new Request("http://x/api/idx/listing/Q"), { params: { key: "Q" } }).catch(() => {});
  globalThis.fetch = ok;
  assert.ok((await S.getIndex()).Q);
});

/* ---------- Finding 8: storage without version tags ---------- */
test("without version tags nobody's change is lost, and nothing is called saved that isn't", async () => {
  for (const kind of ["no tags", "refuses every tag"]) {
    const files = new Map(), wait = () => new Promise((r) => setTimeout(r, 2 + Math.random() * 6));
    const b = {
      read: async (k) => { await wait(); return files.has(k) ? { value: structuredClone(files.get(k)), etag: kind === "no tags" ? undefined : "e" } : { value: null, etag: null }; },
      get: async (k) => structuredClone(files.get(k) ?? null),
      setIf: async (k, v, was) => { await wait(); if (was.value === null) { if (files.has(k)) return false; files.set(k, v); return true; } return was.etag ? false : null; },
      set: async (k, v) => { await wait(); files.set(k, v); }, del: async (k) => { files.delete(k); },
    };
    files.set("reviews/all", []);
    await Promise.all([1, 2, 3, 4].map((i) => S.changeOnce(b, "reviews/all", (a) => [...a, i])));
    assert.deepEqual(files.get("reviews/all").sort(), [1, 2, 3, 4], kind);
    assert.deepEqual([...files.keys()], ["reviews/all"], "no lock left behind");
    b.set = async () => {}; // the save doesn't arrive
    await assert.rejects(S.changeOnce(b, "reviews/all", (a) => [...a, 5]), /Couldn't save/);
  }
});

/* ---------- Finding 9: tour requests past their time ---------- */
test("a tour request past its time is never given out, and goes with the daily clean-up", async () => {
  const lead = (id, days) => ({ id, at: ago(days * 86400), name: id, subject: "s", status: "new", consent: { given: true }, triage: { priority: "hot", suggestion: "handle" } });
  for (const [id, d] of [["old1", 2000], ["old2", 2000], ["new1", 100]]) await S.setJSON(`leads/item/${id}`, lead(id, d));
  await S.setJSON("leads/index", [{ id: "new1", at: ago(100 * 86400) }, { id: "old1", at: ago(2000 * 86400) }]);
  assert.equal(await L.getLead("old1"), null);
  assert.equal(await L.updateLead("old1", { notes: "x" }), null);
  await S.setJSON("leads/item/old1", lead("old1", 2000));
  await fresh(); // a sync, with nobody opening the admin page (old2 never made it onto the list)
  assert.deepEqual((await S.getJSON("leads/index")).map((r) => r.id), ["new1"]);
  assert.deepEqual([await S.getJSON("leads/item/old1"), await S.getJSON("leads/item/old2")], [null, null]);
  assert.equal((await L.getLead("new1")).consent.given, true);
});

/* ---------- the third audit (Dec 24, 2026), finding 2 ---------- */
test("the seller stops showing the address, or the listing: the sync clears the saved copies of its pages", async () => {
  await fresh(rec("P"), rec("Q", { UnparsedAddress: "2 Main Street, Miami, FL 33101" }));
  await S.del("off-pages");
  const mlsFetch = globalThis.fetch, sent = [];
  Object.assign(process.env, { NETLIFY_PURGE_API_TOKEN: "t", SITE_ID: "s" });
  globalThis.fetch = async (u, o) => (/api\/v1\/purge/.test(u) ? (sent.push(JSON.parse(o.body).cache_tags), new Response(null, { status: 202 })) : mlsFetch(u, o));
  try {
    await sync(); assert.deepEqual(sent, []); // an ordinary change clears nothing
    set("P", { InternetAddressDisplayYN: false }); set("Q", { InternetEntireListingDisplayYN: false }); await sync();
    assert.deepEqual(sent.map((x) => x.sort()), [["city-miami", "home-P", "home-Q"]]);
    assert.deepEqual(Object.keys(await S.getJSON("hidden-homes")), ["P"]); const off = await S.getJSON("off-pages"); assert.deepEqual([Object.keys(off.homes).sort(), off.purge], [["P", "Q"], {}]);
    await sync(); assert.equal(sent.length, 1); // told once
  } finally { globalThis.fetch = mlsFetch; delete process.env.NETLIFY_PURGE_API_TOKEN; delete process.env.SITE_ID; }
});
