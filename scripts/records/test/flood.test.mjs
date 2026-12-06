import { test } from "node:test";
import assert from "node:assert/strict";
import { zoneCode, buildFlood, lookupZone } from "../sources/flood.mjs";

test("zoneCode: FEMA attributes to the stored code", () => {
  assert.equal(zoneCode({ FLD_ZONE: "AE" }), "AE");
  assert.equal(zoneCode({ FLD_ZONE: "X", ZONE_SUBTY: "0.2 PCT ANNUAL CHANCE FLOOD HAZARD" }), "X0.2");
  assert.equal(zoneCode({ FLD_ZONE: "X", ZONE_SUBTY: "AREA OF MINIMAL FLOOD HAZARD" }), "X");
  assert.equal(zoneCode({ FLD_ZONE: "AREA NOT INCLUDED" }), null);
});

test("lookupZone: a point on a boundary takes the riskier zone", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(String(url), /geometry=-80\.1%2C26\.1/);
    return new Response(JSON.stringify({ features: [{ attributes: { FLD_ZONE: "X" } }, { attributes: { FLD_ZONE: "AE" } }] }));
  });
  assert.equal(await lookupZone(26.1, -80.1), "AE");
});

test("buildFlood keeps known zones, looks up new listings, drops inactive ones and respects the budget", async () => {
  const listings = [{ id: "A", lat: 26, lng: -80 }, { id: "B", lat: 26.1, lng: -80.1 }, { id: "C", lat: null, lng: null }, { id: "D", lat: 26.2, lng: -80.2 }];
  const seen = [];
  const r = await buildFlood(listings, { A: "X", GONE: "AE" }, { lookup: async (lat) => { seen.push(lat); if (lat === 26.2) throw new Error("down"); return lat === 26.1 ? "AE" : null; } });
  assert.deepEqual(r.zones, { A: "X", B: "AE" });
  assert.deepEqual(seen.sort(), [26.1, 26.2]);
  assert.deepEqual({ known: r.stats.known, lookedUp: r.stats.lookedUp, failed: r.stats.failed, noLocation: r.stats.noLocation }, { known: 1, lookedUp: 1, failed: 1, noLocation: 1 });
  const none = await buildFlood(listings, {}, { budgetMs: 0, lookup: async () => "X" });
  assert.equal(none.stats.lookedUp, 0);
  assert.equal(none.stats.left, 2 + 1);
});
