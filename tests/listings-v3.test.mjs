// listings-v3: the listings file by column (netlify/lib/feed-cols.mjs). js/decode.js must give back the same homes as
// the older formats, whatever is in the columns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { colsEncode } from "../netlify/lib/feed-cols.mjs";
import { colsToRows } from "../js/decode.js";

const F = ["ListingId", "City", "PostalCode", "ListPrice", "demo.OriginalListPrice", "ListOfficeName", "ListOfficePhone", "primaryPhotoUrl", "ModificationTimestamp", "Latitude", "_flags"];
const id = (t, u) => `${new Date(t).toISOString().slice(0, 19).replace(/\D/g, "")}${String(u).padStart(6, "0")}000000`;
const row = (i, o = {}) => {
  const t = Date.UTC(2026, 1, 27, 22, 0, 0) + i * 3677e3, x = { id: id(t, i * 7919 % 1e6), city: ["Miami", "Tampa"][i % 2], zip: 33100 + (i % 2), price: 1e5 + i, was: 1e5 + i + (i % 3 ? 0 : 5000),
    office: i % 5, phone: 900 + (i % 5), photo: `~fl/${id(t + 4e3, i)}-o.jpg`, mod: "2026-12-20T10:11:00Z", ...o };
  return [x.id, x.city, x.zip, x.price, x.was, x.office, x.phone, x.photo, x.mod, 25.123456 + i / 1e6, i % 9];
};
const trip = (rows) => { const e = JSON.parse(JSON.stringify(colsEncode(F, rows))); return { enc: e.enc, rows: colsToRows(e) }; };

test("same rows back; every short form is used", () => {
  const rows = Array.from({ length: 300 }, (_, i) => row(i)), r = trip(rows);
  assert.deepEqual(r.rows, rows);
  assert.deepEqual(Object.values(r.enc).map((x) => x[0]).sort(), ["given", "given", "id", "min", "photo", "same"]);
});
test("odd values: no photo, a photo older than the listing, another city in the ZIP, no phone, no date, the order mixed", () => {
  const rows = [row(5), row(1, { photo: null }), row(9, { photo: `https://x.test/a/${id(Date.UTC(2019, 11, 31, 23, 59, 59), 999999)}-t.png` }), row(3, { city: "Hialeah" }), row(7, { phone: null }), row(2, { mod: null }), row(11, { was: null })];
  assert.deepEqual(trip(rows).rows, rows);
});
test("anything the short forms can't hold leaves that column as it is", () => {
  const rows = [row(1), row(2, { photo: "https://x.test/plain.jpg", mod: "yesterday", was: -1, phone: -1 }), row(3)];
  const r = trip(rows);
  assert.deepEqual(r.rows, rows);
  assert.deepEqual(Object.values(r.enc).map((x) => x[0]).sort(), ["given", "id"]);
  const bad = [row(1), row(2, { id: "RX-123" }), row(3, { id: "20260231000000123456000000" })];
  assert.deepEqual(trip(bad).rows, bad); // (Feb 31 isn't a date)
  assert.deepEqual(trip([]).rows, []);
});
test("times lose only their seconds", () => {
  assert.equal(trip([row(1, { mod: "2026-12-20T10:11:59.123Z" })]).rows[0][8], "2026-12-20T10:11:00Z");
});
