// Rows from before a column was added (demo.Units in schema 7, demo.UnitFloor in 9) must keep their flags
// (and get null for the new columns) while the re-pull runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { padIndexRows } from "../netlify/lib/store.mjs";
import { INDEX_FIELDS, INDEX_FLAGS, toRow } from "../netlify/lib/index-format.mjs";

test("old, shorter index rows are padded before the flags", () => {
  const listing = { ListingId: "A", PropertyType: "Condo", AddressHidden: false, demo: { PriceReduced: true, PoolPrivateYN: true, Units: 2, UnitFloor: 4 } };
  const now = toRow(listing);
  const units = INDEX_FIELDS.indexOf("demo.Units"), floor = INDEX_FIELDS.indexOf("demo.UnitFloor");
  assert.ok(units >= 0 && floor > units);
  const old = [...now.slice(0, units), now[now.length - 1]]; // schema 6: no Units or UnitFloor column
  const idx = padIndexRows({ A: old, B: now.slice(), C: [...now.slice(0, floor), now[now.length - 1]] });
  assert.equal(idx.A.length, INDEX_FIELDS.length + 1);
  assert.equal(idx.A[units], null);
  assert.equal(idx.A[floor], null);
  assert.equal(idx.C[units], 2);
  assert.equal(idx.C[floor], null);
  const flags = idx.A[INDEX_FIELDS.length];
  assert.ok(flags & (1 << INDEX_FLAGS.indexOf("demo.PriceReduced")));
  assert.ok(flags & (1 << INDEX_FLAGS.indexOf("demo.PoolPrivateYN")));
  assert.deepEqual(idx.B, now);
});
