// Rows saved before columns were appended to INDEX_FIELDS (during a schema re-pull) keep their flags
// and get empty values for the new columns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { padIndexRows } from "../netlify/lib/store.mjs";
import { INDEX_FIELDS, INDEX_FLAGS, toRow } from "../netlify/lib/index-format.mjs";

test("old, shorter index rows are padded before the flags", () => {
  const listing = { ListingId: "A", PropertyType: "Multi-Family", AddressHidden: false, demo: { PriceReduced: true, PoolPrivateYN: true, Units: 2, RentMonthly: 3400 } };
  const now = toRow(listing);
  const flagsOf = (row) => row[row.length - 1];
  const units = INDEX_FIELDS.indexOf("demo.Units"), rent = INDEX_FIELDS.indexOf("demo.RentMonthly");
  const schema6 = [...now.slice(0, units), flagsOf(now)];   // before demo.Units
  const schema7 = [...now.slice(0, rent), flagsOf(now)];    // demo.Units, no rent yet
  const idx = padIndexRows({ A: schema6, B: schema7, C: now.slice() });
  for (const k of ["A", "B"]) {
    assert.equal(idx[k].length, INDEX_FIELDS.length + 1);
    assert.equal(idx[k][rent], null);
    const flags = idx[k][INDEX_FIELDS.length];
    assert.ok(flags & (1 << INDEX_FLAGS.indexOf("demo.PriceReduced")));
    assert.ok(flags & (1 << INDEX_FLAGS.indexOf("demo.PoolPrivateYN")));
  }
  assert.equal(idx.A[units], null);
  assert.equal(idx.B[units], 2);
  assert.deepEqual(idx.C, now);
});
