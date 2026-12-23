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

test("one missed answer gets a second try; two in a row are reported; a sold home isn't asked twice", async () => {
  const { loadListingDetail } = await import("../js/store.js");
  const real = globalThis.fetch, ok = () => Response.json({ ListingKey: "1", demo: {} }), bad = () => Response.json({}, { status: 502 });
  const run = async (...answers) => { let n = 0; globalThis.fetch = async () => answers[n++](); try { return [await loadListingDetail("1").catch((e) => e), n]; } finally { globalThis.fetch = real; } };
  assert.equal((await run(bad, ok))[0].ListingKey, "1");
  assert.equal((await run(() => { throw new TypeError("Failed to fetch"); }, ok))[0].ListingKey, "1");
  assert.match(String((await run(bad, bad))[0]), /unavailable \(502\)/);
  assert.deepEqual(await run(() => new Response(null, { status: 410 })), [{ gone: true }, 1]);
});
