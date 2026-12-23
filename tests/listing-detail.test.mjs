// A listing page's full details (description, all photos, office contact) come through js/store.js. On Dec 22, 2026 a missing
// import made every one of them fail in the browser with "Listing details are temporarily unavailable".
import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import("../js/store.js");
const answer = (status, body) => { globalThis.fetch = async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }); };

test("listing details reach the page, with an impossible lot size hidden", async () => {
  answer(200, { ListingId: "1", ListPrice: 500000, PublicRemarks: "Bright corner home.", demo: { LotSizeSquareFeet: 43560 * 7500 } });
  const d = await store.loadListingDetail("1");
  assert.equal(d.PublicRemarks, "Bright corner home.");
  assert.equal(d.demo.LotSizeListedAcres, 7500);
});

test("a home off the market says so, and a failed answer is an error", async () => {
  answer(410, {});
  assert.deepEqual(await store.loadListingDetail("1"), { gone: true });
  answer(502, {});
  await assert.rejects(store.loadListingDetail("1"), /unavailable/);
});
