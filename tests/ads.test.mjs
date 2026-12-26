// Ad clicks: where a visit came from, the ad parameters kept in the address, the tags' settings, the counts per ad, and
// the first homes of an ad link's search (same homes, order and count as the page would show).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "ads-"));
const V = await import("../js/visits.js");
const F = await import("../js/filters.js");
const { AD_EVENTS, GOOGLE_TAG } = await import("../js/adevents.js");
const { adConfig } = await import("../netlify/lib/ads.mjs");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const J = await import("../netlify/lib/journey.mjs");
const { filteredStarter } = await import("../netlify/functions/idx-listings.mjs");
const { decodeIndex } = await import("../js/decode.js");
const { INDEX_FIELDS, INDEX_FLAGS } = await import("../netlify/lib/index-format.mjs");
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

test("ad links are told from their click ID or campaign tags; ordinary links aren't ads", () => {
  const is = (q, want) => assert.equal(V.adSourceOf(q), want, q);
  is("?gclid=abc", "googleAd"); is("?q=Boca&gbraid=x", "googleAd"); is("?wbraid=x", "googleAd");
  is("?gclid=abc&utm_source=youtube&utm_medium=video", "youtubeAd"); is("?utm_source=YouTube&utm_medium=cpv", "youtubeAd");
  is("?rdt_cid=123", "redditAd"); is("?utm_source=reddit&utm_medium=paid_social", "redditAd"); is("?utm_source=google&utm_medium=cpc", "googleAd");
  is("?utm_source=newsletter&utm_medium=cpc", "otherAd");
  is("?utm_source=youtube&utm_medium=social", null); is("?utm_source=reddit", null); is("?fbclid=x", null); is("?q=Boca%20Raton&types=Condo", null); is("", null);
});

test("ad parameters and filters are told apart, and none of the filters is mistaken for one", () => {
  const q = "?q=Boca%20Raton&utm_source=reddit&types=Condo&rdt_cid=9_a&priceMax=500000&gad_source=1";
  assert.equal(V.trackingOnly(q), "utm_source=reddit&rdt_cid=9_a&gad_source=1");
  assert.equal(V.trackingOnly("?ad_device=m&ad_loc=1&types=Condo"), "ad_device=m&ad_loc=1");
  assert.equal(V.withoutTracking(q), "q=Boca%20Raton&types=Condo&priceMax=500000");
  for (const k of Object.keys(F.defaults())) assert.equal(V.trackingOnly(`${k}=1`), "", k);
  // index.html asks for the first homes before js/visits.js loads: the same list of names.
  const list = readFileSync(new URL("../js/visits.js", import.meta.url), "utf8").match(/const TRACKING = \/\^\((.*?)\)\$/)[1];
  assert.ok(readFileSync(new URL("../index.html", import.meta.url), "utf8").includes(list), "index.html has the same tracking names");
});

test("the Reddit pixel's ID must be well formed; nothing without it", () => {
  assert.equal(adConfig({}), null);
  assert.equal(adConfig({ REDDIT_PIXEL_ID: "<script>" }), null);
  assert.deepEqual(adConfig({ REDDIT_PIXEL_ID: " a2_abc123def " }), { reddit: "a2_abc123def" });
});

test("Google Ads is told of the three review and tour actions, with their exact labels, and no details", () => {
  assert.equal(GOOGLE_TAG, "AW-11400407398");
  assert.deepEqual(Object.fromEntries(Object.entries(AD_EVENTS).filter(([, e]) => e.google).map(([k, e]) => [k, e.google])),
    { reviewSent: "EvI9COmwqdIdEObSkbwq", reviewOpen: "h5G-COywqdIdEObSkbwq", tourSent: "yyO1CNzAs9AaEObSkbwq" });
  for (const step of Object.keys(AD_EVENTS)) assert.ok(step in V.STEPS, step);
  const src = read("js/adtags.js");
  assert.ok(!/ListingId|displayName|UnparsedAddress|search_term/.test(src));
  assert.match(src, /ad_personalization: "denied"/);
  assert.match(src, /if \(!hideTitle\(\)\) return/); // a listing page's title is its address, and Google's tag reads it
  assert.ok(!/gtag\("config"/.test(src)); // not supported with gtm.js
  assert.match(src, /"sandbox", "allow-scripts"\)/); // no allow-same-origin: Reddit's script must not see the page
  const privacy = read("privacy.html");
  for (const w of ["Google Ads", "advertising cookies", "Reddit", "Global Privacy Control", "30 days"]) assert.ok(privacy.includes(w), w);
});

test("every page has the tag once: the app starts it itself, the other pages load js/adtags-page.js", async () => {
  const n = (s) => s.split("adtags-page.js").length - 1;
  for (const p of ["about.html", "faq.html", "how-it-works.html", "privacy.html", "terms.html", "netlify/lib/seo.mjs"]) assert.equal(n(read(p)), 1, p);
  assert.equal(n(read("index.html")), 0); // also the template of the /homes/ pages
});

test("steps are counted per ad, the source once per visit", async () => {
  const send = (ev) => J.recordVisit({ kind: "journey", device: "phone", ...ev }, { userAgent: PC });
  await send({ source: "redditAd", entry: "search", steps: ["arrive", "results", "map"], exit: { screen: "search", why: "none" } });
  await send({ source: "redditAd", steps: ["listing", "tourSent"], exit: { screen: "listing", why: "none" }, undo: { screen: "search", why: "none" } });
  await send({ source: "direct", entry: "search", steps: ["arrive"], exit: { screen: "search", why: "none" } });
  await send({ source: "nope", entry: "search", steps: ["arrive"], exit: { screen: "search", why: "none" } });
  const s = await J.visitSummary(7), row = (k) => s.sourceFunnel.rows.find((r) => r.step === k);
  assert.deepEqual(s.sourceFunnel.ads, ["redditAd"]);
  assert.deepEqual(Object.fromEntries(s.sources), { redditAd: 1, direct: 1 });
  assert.equal(row("arrive").all, 2); assert.equal(row("arrive").redditAd, 1); assert.equal(row("arrive").free, 1);
  assert.equal(row("tourSent").redditAd, 1); assert.equal(row("tourSent").free, 0);
  assert.ok(!s.sourceFunnel.rows.some((r) => r.step === "map"));
});

// 400 made-up homes in the index's own row format.
const at = (n) => INDEX_FIELDS.indexOf(n);
const rows = Array.from({ length: 400 }, (_, i) => {
  const r = Array(INDEX_FIELDS.length + 1).fill(null); r[INDEX_FIELDS.length] = 0;
  const set = (k, v) => { assert.ok(at(k) >= 0, k); r[at(k)] = v; };
  set("ListingId", `2026${String(1000 + i)}`); set("ListPrice", 150000 + (i * 7919) % 900000); set("City", i % 3 ? "Boca Raton" : "Miami"); set("PostalCode", "33432");
  set("County", i % 3 ? "Palm Beach" : "Miami-Dade"); set("StreetAddress", `${i} Test St`); set("PropertyType", i % 2 ? "Condo" : "Single Family"); set("Latitude", 26.35); set("Longitude", -80.08);
  set("BedroomsTotal", 1 + (i % 5)); set("LivingArea", 900 + i); set("demo.StandardStatus", "Active"); set("demo.DaysOnMarket", i % 60); set("demo.AssociationFee", (i % 9) * 100);
  return r;
});
const memo = () => ({ etag: "t", head: { fields: [...INDEX_FIELDS, "_flags"], flags: INDEX_FLAGS }, rows: rows.map((r) => r.slice()), reviewed: new Set(["20261004"]) });
const rate = async () => ({ rate30: 7 });

test("searches the server can't answer wait for the full file", async () => {
  for (const q of ["payMax=2400&payRate=6", "schoolGrade=A", "noFloodZone=1&q=Miami", "commuteQ=x&commuteMin=30", "minRating=4", "sort=rating", "belowArea=1", "utm_source=reddit", ""]) assert.equal(await filteredStarter(memo(), q, { rate }), null, q);
});

test("an ad link's first homes are the ones the page would show, with the exact count", async () => {
  const { saveFlood } = await import("../netlify/lib/flood.mjs");
  await saveFlood({ date: "2026-12-22", zones: { "20261004000000000000000000": "X" } });
  for (const q of ["q=Boca%20Raton&types=Condo", "priceMax=400000&counties=Broward|Palm%20Beach", "bedsMin=3&sort=priceAsc&utm_source=reddit&rdt_cid=1", "payMax=2400", "q=Nowhere"]) {
    const m = memo(), r = await filteredStarter(m, q, { rate });
    const f = F.fromQuery(q); if (f.payMax != null) f.payRate = 7;
    const sums = { "20261004": { count: 1, avg: 0 } };
    const want = F.sortListings(decodeIndex({ fields: m.head.fields, flags: m.head.flags, rows: rows.map((x) => x.slice()) }).filter((l) => F.matches(l, f, null)), f.sort, sums).map((l) => l.ListingId);
    assert.equal(r.matched, want.length, q);
    assert.deepEqual(r.rows.map((x) => x[at("ListingId")]), want.slice(0, 120), q);
    assert.equal(r.filters, F.toQuery(F.fromQuery(q)), q); // the page compares it with the search on screen
  }
});

test("description filters (assumable loans, a keyword) work for an ad link too, and wait if descriptions aren't there", async () => {
  assert.equal(await filteredStarter(memo(), "assumable=1", { rate }), null);
  const { RemarksWriter } = await import("../netlify/lib/remarks.mjs");
  const { setJSON } = await import("../netlify/lib/store.mjs");
  const w = new RemarksWriter();
  for (let i = 0; i < 400; i++) await w.set(`2026${1000 + i}`, i % 10 === 0 ? "FHA assumable loan at 3%" : i % 10 === 1 ? "Loan is not assumable" : "Lovely home with a summer kitchen");
  await w.flush();
  await setJSON("state", { version: 99, mode: "live" }); // (a new version: the empty search above was remembered)
  const { searchRemarksAny } = await import("../netlify/lib/remarks.mjs");
  if (!(await searchRemarksAny(["assumable"])).searched) return assert.fail("descriptions not loaded");
  const a = await filteredStarter({ ...memo(), etag: "t2" }, "assumable=1", { rate });
  assert.equal(a.matched, 40);
  assert.equal((await filteredStarter(memo(), "keyword=summer%20kitchen", { rate })).matched, 320);
});

test("a monthly payment search waits for the full file when this week's rate isn't known", async () => {
  assert.equal(await filteredStarter(memo(), "payMax=2400", { rate: async () => null }), null);
  assert.ok(await filteredStarter(memo(), "payMax=2400&payRate=6", { rate: async () => null }));
});

test("sale dates, flood zones, parks and school grades: the same first homes and count as the page would show", async () => {
  const { setJSON } = await import("../netlify/lib/store.mjs");
  const { compact } = await import("../netlify/lib/places.mjs");
  const ids = rows.map((r) => r[at("ListingId")]);
  const sales = Object.fromEntries(ids.map((id, i) => [id, i % 4 ? `20${10 + (i % 15)}-05` : i % 8 ? "" : "~2022-11"]).slice(0, 390));
  const zones = Object.fromEntries(ids.map((id, i) => [id, ["X", "AE", "X0.2", ""][i % 4]]).slice(0, 380));
  const near = Object.fromEntries(ids.map((id, i) => [id, [i % 5 ? i * 9 : null, 0, i % 3 ? i * 4 : null, 12000]]).slice(0, 370));
  await setJSON("lastsale/all", { date: "2026-12-22", source: "x", sales }); await setJSON("flood/zones", { date: "2026-12-22", zones }); await setJSON("places/near", { date: "2026-12-22", busyAadt: 10000, near, parkNames: ["Park"] });
  await setJSON("schools/county/Palm-Beach", { date: "2026-12-22", schools: [["1", "One", "elementary", "A"], ["2", "Two", "elementary", "C"]], zones: [[0, -1, -1, ids.slice(0, 90)], [1, -1, -1, ids.slice(90, 200)]] });
  // Past the copies this process kept from the tests above.
  const now = Date.now; Date.now = () => now() + 3600e3;
  try {
    for (const q of ["payMax=3000&payRate=6", "soldFrom=2022&soldTo=2023&priceMax=900000", "soldFrom=2020&soldMode=hide", "noFloodZone=1&bedsMin=3", "parkMax=805", "awayBusy=1&bedsMin=3", "schoolGrade=A", "soldFrom=2015&noFloodZone=1&parkMax=1609"]) {
      const m = memo(), r = await filteredStarter(m, q, { rate }), f = F.fromQuery(q);
      const all = decodeIndex({ fields: m.head.fields, flags: m.head.flags, rows: rows.map((x) => x.slice()) });
      F.applySales(all, sales); F.applyFlood(all, zones); F.applyPlaces(all, compact({ near }));
      const want = F.sortListings(all.filter((l) => F.matches(l, f, null)), f.sort, { "20261004": { count: 1, avg: 0 } }).map((l) => l.ListingId);
      assert.ok(want.length > 5 && want.length < 390, `${q} ${want.length}`);
      assert.equal(r?.matched, want.length, q);
      assert.deepEqual(r.rows.map((x) => x[at("ListingId")]), want.slice(0, 120), q);
    }
  } finally { Date.now = now; }
});
