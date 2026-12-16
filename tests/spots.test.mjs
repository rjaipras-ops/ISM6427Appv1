import { test } from "node:test";
import assert from "node:assert/strict";
import { groupBySpot } from "../js/spots.js";

const home = (id, lat, lng) => ({ ListingId: id, Latitude: lat, Longitude: lng });
const sizes = (groups) => groups.map((g) => g.length).sort((a, b) => b - a);

test("homes on either side of a rounding line, 1 m apart, share one pin", () => {
  // 26.738067,-80.092243 rounds to -80.09224 while its neighbors round to -80.09225 (Whitehall Village case).
  const rows = [home("a", 26.73807, -80.092246), home("b", 26.738072, -80.092247), home("c", 26.738067, -80.092243)];
  assert.deepEqual(sizes(groupBySpot(rows)), [3]);
});

test("a separate building 38 m away keeps its own pin", () => {
  const rows = [home("a", 26.73807, -80.09225), home("b", 26.73807, -80.09225), home("c", 26.738409, -80.09221)];
  assert.deepEqual(sizes(groupBySpot(rows)), [2, 1]);
});

test("homes 5 m apart (side-by-side townhouses) are not merged", () => {
  const rows = [home("a", 26.1, -80.1), home("b", 26.1 + 5 / 111320, -80.1)];
  assert.deepEqual(sizes(groupBySpot(rows)), [1, 1]);
});

test("homes without a location each stay on their own", () => {
  const rows = [home("a", null, null), home("b", undefined, -80.1), home("c", 26.1, -80.1)];
  assert.deepEqual(sizes(groupBySpot(rows)), [1, 1, 1]);
});

test("every home ends up in exactly one group", () => {
  const rows = Array.from({ length: 500 }, (_, k) => home(String(k), 26 + (k % 20) * 1e-5, -80 - Math.floor(k / 20) * 2e-5));
  const ids = groupBySpot(rows).flat().map((l) => l.ListingId).sort();
  assert.deepEqual(ids, rows.map((l) => l.ListingId).sort());
});
