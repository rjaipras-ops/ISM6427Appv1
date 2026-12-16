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

import { fanOrder } from "../js/spots.js";

// Proper crossing of segments a-b and c-d (shared endpoints don't count).
function crosses(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
function circle(n, r = 50) { return Array.from({ length: n }, (_, k) => ({ x: r * Math.cos((2 * Math.PI * k) / n), y: r * Math.sin((2 * Math.PI * k) / n) })); }
function rng(seed) { return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31); }

test("fan lines from each home's real spot to its slot never cross", () => {
  const rand = rng(7);
  for (let trial = 0; trial < 300; trial++) {
    const n = 2 + Math.floor(rand() * 19);
    const points = Array.from({ length: n }, () => ({ x: (rand() - 0.5) * 30, y: (rand() - 0.5) * 30 }));
    const slots = circle(n, 40 + rand() * 40);
    const order = fanOrder(points, slots);
    assert.deepEqual([...order].sort((a, b) => a - b), [...Array(n).keys()], "each slot used once");
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      assert.ok(!crosses(points[i], slots[order[i]], points[j], slots[order[j]]), `trial ${trial}: lines ${i} and ${j} cross`);
    }
  }
});

test("a home to the right of the group gets the slot on the right", () => {
  const order = fanOrder([{ x: 5, y: 0 }, { x: -5, y: 0 }], [{ x: -40, y: 0 }, { x: 40, y: 0 }]);
  assert.deepEqual(order, [1, 0]);
});
