// Rows from before demo.Units was added must keep their flags (and get no units) while the re-pull runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { padIndexRows } from "../netlify/lib/store.mjs";
import { INDEX_FIELDS, INDEX_FLAGS, toRow } from "../netlify/lib/index-format.mjs";

test("old, shorter index rows are padded before the flags", () => {
  const listing = { ListingId: "A", PropertyType: "Multi-Family", AddressHidden: false, demo: { PriceReduced: true, PoolPrivateYN: true, Units: 2 } };
  const now = toRow(listing);
  const old = [...now.slice(0, INDEX_FIELDS.length - 1), now[now.length - 1]]; // no Units column
  const idx = padIndexRows({ A: old, B: now.slice() });
  assert.equal(idx.A.length, INDEX_FIELDS.length + 1);
  assert.equal(idx.A[INDEX_FIELDS.indexOf("demo.Units")], null);
  const flags = idx.A[INDEX_FIELDS.length];
  assert.ok(flags & (1 << INDEX_FLAGS.indexOf("demo.PriceReduced")));
  assert.ok(flags & (1 << INDEX_FLAGS.indexOf("demo.PoolPrivateYN")));
  assert.deepEqual(idx.B, now);
});
