// "Minimum photos": hides homes with fewer listing photos than the buyer picked (photo count from the MLS feed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "photos-"));
const F = await import("../js/filters.js");
const { parseSearch } = await import("../js/nlsearch.js");

const home = (id, photoCount) => ({ ListingId: id, ListPrice: 400000, PropertyType: "Single Family", Latitude: 26.1, Longitude: -80.1, photoCount, demo: { StandardStatus: "Active" } });

test("minimum photos filter: keeps homes with at least that many photos", () => {
  const f = { ...F.defaults(), photosMin: 10 };
  assert.equal(F.matches(home("a", 10), f), true);
  assert.equal(F.matches(home("b", 25), f), true);
  assert.equal(F.matches(home("c", 9), f), false);
  assert.equal(F.matches(home("d", 0), f), false);
  assert.equal(F.matches(home("e", undefined), f), false);
  assert.equal(F.matches(home("c", 9), F.defaults()), true); // off by default
  assert.deepEqual(F.chipsFor(f).map((c) => c.label), ["10+ photos"]);
  assert.equal(F.fromQuery(F.toQuery(f)).photosMin, 10); // saved searches and share links keep it
  assert.ok(F.DRAWER_KEYS.includes("photosMin"));
  assert.deepEqual(F.SEGMENTS.photosMin.map(([v]) => v), ["", "5", "10", "20", "30"]);
});

test("search box: photo wording", () => {
  for (const [t, n] of [["condo with at least 10 photos", 10], ["3 beds 20+ pictures", 20], ["homes with 15 or more photos", 15], ["minimum 5 pics", 5]]) {
    const r = parseSearch(t, []);
    assert.equal(r.patch.photosMin, n, t);
  }
  assert.equal(parseSearch("Boca Raton", []).patch.photosMin, undefined);
});
