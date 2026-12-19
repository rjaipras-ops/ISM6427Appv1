// listings-v2: repeated text columns are sent once and the rows hold their position. Decoding must give back
// exactly the rows the old format sends (short rows padded the same way the page pads them).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictEncode } from "../netlify/functions/idx-listings.mjs";

// The page's decoding step (js/store.js decodeIndex), applied to plain rows.
const undict = (dicts, rows) => {
  for (const [k, vals] of Object.entries(dicts)) { const c = Number(k); for (const r of rows) if (typeof r[c] === "number") r[c] = vals[r[c]]; }
  return rows;
};

test("round trip gives back the same rows; mixed and unique columns are left alone", () => {
  const fields = ["City", "Zip", "Photo", "Price", "_flags"];
  const cities = ["Miami", "Tampa", "Naples"];
  const rows = Array.from({ length: 200 }, (_, i) => [cities[i % 3], i % 7 ? String(33000 + (i % 5)) : 33001, `p${i}.jpg`, 100000 + i, i % 4]);
  rows[5][0] = null;
  const { dicts, rows: enc } = dictEncode(fields, rows);
  assert.deepEqual(Object.keys(dicts), ["0"]); // City only: Zip mixes numbers and text, Photo is unique, Price is a number
  assert.equal(typeof enc[0][0], "number");
  assert.deepEqual(undict(dicts, enc), rows);
});

test("short rows saved before a field was added are padded, flags stay last", () => {
  const fields = ["City", "New", "_flags"];
  const rows = Array.from({ length: 40 }, (_, i) => (i % 2 ? ["Miami", "x", 3] : ["Tampa", 1]));
  const { dicts, rows: enc } = dictEncode(fields, rows);
  const out = undict(dicts, enc);
  assert.deepEqual(out[0], ["Tampa", null, 1]);
  assert.deepEqual(out[1], ["Miami", "x", 3]);
});
