// Saved homes and searches: what changed since they were saved (js/savednews.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { savedNews, pricesShown, searchOpened, countable, enteredAt } from "../js/savednews.js";
const T = Date.UTC(2026, 11, 20, 12), id = (ms, n = 1) => new Date(ms).toISOString().slice(0, 19).replace(/\D/g, "") + String(n).padStart(6, "0") + "000000";
const home = (ms, n, price, o = {}) => ({ ListingId: id(ms, n), ListPrice: price, City: "Miami", UnparsedAddress: "1 Main St, Miami, FL 33101", PropertyType: "Condo", BedroomsTotal: 2, demo: {}, ...o });
const run = (seen, listings, saved, searches, day = "2026-12-20") => savedNews(seen, { saved: new Set(saved), searches, listings, byId: new Map(listings.map((l) => [l.ListingId, l])), day });

test("a price drop is news until it has been shown, and stays noted after that", () => {
  const a = home(T - 9e8, 1, 500000), b = home(T - 9e8, 2, 300000), ids = [a.ListingId, b.ListingId];
  let r = run({}, [a, b], ids, []); assert.deepEqual([r.fresh, r.homes.size], [0, 0]);
  a.ListPrice = 480000; b.ListPrice = 310000;
  r = run(r.seen, [a, b], ids, [], "2026-12-24");
  assert.equal(r.fresh, 1); // (a price that went up is noted, but isn't a reason to call)
  assert.deepEqual(r.homes.get(a.ListingId), { from: 500000, to: 480000, since: "2026-12-20" }); assert.equal(r.homes.get(b.ListingId).to, 310000);
  const shown = pricesShown(r.seen, new Map([[a.ListingId, a], [b.ListingId, b]]));
  r = run(shown, [a, b], ids, []); assert.deepEqual([r.fresh, r.homes.size], [0, 2]);
  a.ListPrice = 470000; assert.equal(run(r.seen, [a, b], ids, []).fresh, 1);
  // Off the market and back: still compared with the first price. No longer saved: forgotten.
  r = run(r.seen, [b], ids, []); assert.ok(r.seen.homes[a.ListingId]); assert.equal(run(r.seen, [a, b], ids, []).homes.get(a.ListingId).from, 500000);
  assert.deepEqual(Object.keys(run(r.seen, [a, b], [b.ListingId], []).seen.homes), [b.ListingId]);
});
test("up, shown, and back to the first price: nothing to tell, and no dot that stays on", () => {
  const a = home(T - 9e8, 1, 300000), ids = [a.ListingId], by = new Map([[a.ListingId, a]]);
  let r = run({}, [a], ids, []); a.ListPrice = 330000; r = run(r.seen, [a], ids, []); let seen = pricesShown(r.seen, by);
  a.ListPrice = 300000; r = run(seen, [a], ids, []); assert.deepEqual([r.fresh, r.homes.size], [0, 0]);
  seen = pricesShown(r.seen, by); assert.equal(seen.homes[a.ListingId][2], 300000); // the Saved page notes the latest price also then
  a.ListPrice = 290000; assert.equal(run(seen, [a], ids, []).fresh, 1);
});
test("new homes in a saved search: only those entered since it was opened, and only where they can be told", () => {
  const qs = "q=Miami&priceMax=500000", old = home(T - 1e8, 1, 400000), a = home(T + 1e6, 2, 400000), dear = home(T + 1e6, 3, 900000);
  let r = run({}, [old], [], [qs]); assert.equal(r.fresh, 0);
  r = run(r.seen, [old, a, dear], [], [qs]); assert.deepEqual([...r.searches], [[qs, 1]]); assert.equal(r.fresh, 1);
  r = run(searchOpened(r.seen, qs, [old, a, dear]), [old, a, dear], [], [qs]); assert.equal(r.searches.size, 0);
  assert.equal(countable(qs), true);
  for (const q of ["noFloodZone=1", "keyword=pool", "assumable=1", "awayBusy=1", "soldFrom=2020"]) assert.equal(countable(q), false, q);
});
test("the time in a listing ID", () => { assert.equal(enteredAt(id(T)), T); assert.equal(enteredAt("RX-1"), 0); assert.equal(enteredAt(undefined), 0); });
test("every filter's name on a saved search has Spanish", async () => {
  const { defaults, chipsFor } = await import("../js/filters.js");
  await import("../js/i18n-es.js"); const { translate } = await import("../js/i18n.js");
  const missing = [];
  for (const [k, v] of Object.entries(defaults())) if (v === false) for (const c of chipsFor({ ...defaults(), [k]: true })) if (translate(c.label) == null) missing.push(c.label);
  assert.deepEqual(missing, []);
});

test("badge counts distinct new listings across searches separately from unread price drops", () => {
  const a = home(T, 1, 375000), b = home(T, 2, 280000), saved = [a.ListingId, b.ListingId];
  const all = "q=Miami", cheaper = "priceMax=400000", searches = [all, cheaper];
  const base = run({}, [a, b], saved, searches);
  assert.equal(base.drops, 0); assert.equal(base.newHomes, 0);
  a.ListPrice -= 10000; b.ListPrice -= 20000;
  const listings = [a, b, home(T + 10000, 3, 390000), home(T + 20000, 4, 395000), home(T + 30000, 5, 410000)];
  const both = run(base.seen, listings, saved, searches);
  assert.deepEqual([...both.searches.values()], [3, 2]);
  assert.equal(both.drops, 2); assert.equal(both.newHomes, 3);
  const shown = pricesShown(both.seen, new Map(listings.map(l => [l.ListingId, l])));
  const afterSaved = run(shown, listings, saved, searches);
  assert.equal(afterSaved.drops, 0); assert.equal(afterSaved.newHomes, 3);
  const afterOne = searchOpened(shown, all, listings);
  assert.equal(run(afterOne, listings, saved, searches).newHomes, 2);
  const done = run(searchOpened(afterOne, cheaper, listings), listings, saved, searches);
  assert.equal(done.newHomes, 0); assert.equal(done.fresh, 0);
});
