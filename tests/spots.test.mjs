import { test } from "node:test";
import assert from "node:assert/strict";
import { groupBySpot, photoFanPlan } from "../js/spots.js";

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

test("photo fans fit six desktop homes, four phone homes, or two on a short phone", () => {
  assert.equal(photoFanPlan(19, 758, 710).capacity, 6);
  assert.equal(photoFanPlan(19, 370, 459).capacity, 4);
  assert.equal(photoFanPlan(19, 300, 183).capacity, 2);
  assert.equal(photoFanPlan(19, 300, 140), null);
  assert.equal(photoFanPlan(2, 125, 500), null);
  assert.equal(photoFanPlan(1, 500, 500), null);
});

test("photo fans leave map space around both small groups and full pages", () => {
  for (const count of [2, 4, 19]) {
    const phone = photoFanPlan(count, 370, 459);
    assert.ok(phone.w <= 150 && phone.h <= 150 && phone.halfX * 2 <= 356);
    const desktop = photoFanPlan(count, 758, 710);
    assert.ok(desktop.w <= 172 && desktop.h <= 162 && desktop.halfY * 2 <= 376);
  }
});

test("photo cards and pager stay inside the usable map with no collisions, even on the last page", () => {
  for (const width of [270, 300, 320, 340, 370, 450, 590, 820]) {
    for (const height of [134, 176, 180, 242, 303, 304, 350, 460, 720]) {
      for (const count of [2, 3, 4, 5, 6, 7, 19, 50, 101]) {
        const plan = photoFanPlan(count, width, height);
        if (!plan) continue;
        const { capacity, w, h, pager, halfX, halfY } = plan;
        assert.equal(pager > 0, count > capacity);
        assert.ok(w >= 132 && h >= 134 && capacity <= 6 && capacity > 0);
        assert.ok(halfX * 2 <= width && halfY * 2 + pager <= height);
        let shown = 0;
        for (let start = 0; start < count; start += capacity) {
          const slots = plan.slots(Math.min(capacity, count - start));
          shown += slots.length;
          for (const [i, p] of slots.entries()) {
            assert.ok(Math.abs(p.x) + w / 2 <= halfX && Math.abs(p.y) + h / 2 <= halfY);
            for (const q of slots.slice(0, i)) assert.ok(Math.abs(p.x - q.x) >= w + 12 || Math.abs(p.y - q.y) >= h + 12);
          }
        }
        assert.equal(shown, count);
      }
    }
  }
});
