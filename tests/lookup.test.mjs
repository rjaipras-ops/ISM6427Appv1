// Look up: the address is confirmed without county records, and reviews of one home meet whichever way it was found.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "lookup-"));
const { locateAddress } = await import("../netlify/lib/property.mjs");
const { createReview } = await import("../netlify/lib/reviews.mjs");

const answers = (list) => { const asked = []; globalThis.fetch = async (u) => { asked.push(String(u)); return Response.json({ result: { addressMatches: list.map(([a, state = "FL"]) => ({ matchedAddress: a, coordinates: { x: -80.1, y: 26.1 }, addressComponents: { zip: a.slice(-5), city: a.split(", ")[1], state } })) } }); }; return asked; };

test("a typed address becomes a home to review, without the state's parcel server", async () => {
  const asked = answers([["1020 SE 9TH AVE, FORT LAUDERDALE, FL, 33316"]]);
  const r = await locateAddress("1020 SE 9th Ave, Fort Lauderdale");
  assert.equal(r.status, "located");
  assert.equal(r.property.key, "A-1020-se-9-ave-33316");
  assert.equal(r.property.postalCode, "33316");
  assert.ok(asked.every((u) => u.includes("census.gov")));
});

test("units are kept, two matches are asked about, other states and unknown addresses are refused", async () => {
  answers([["2100 VAN BUREN ST, HOLLYWOOD, FL, 33020"]]);
  assert.equal((await locateAddress("2100 Van Buren St #322, Hollywood FL")).property.key, "A-2100-van-buren-st-322-33020");
  answers([["100 NE 5TH ST, MIAMI, FL, 33132"], ["100 SE 5TH ST, MIAMI, FL, 33131"]]);
  const two = await locateAddress("100 5th St, Miami");
  assert.equal(two.status, "choose"); assert.equal(two.addresses.length, 2);
  answers([["350 5TH AVE, NEW YORK, NY, 10118", "NY"]]);
  assert.equal((await locateAddress("350 5th Ave, New York NY")).status, "outside_area");
  answers([]);
  assert.equal((await locateAddress("99999 nowhere")).status, "not_found");
});

test("one review per person and home, whether it was found by address or by county record", async () => {
  const input = { certified: true, tourType: "private_showing", tourDate: new Date(Date.now() - 864e5).toISOString().slice(0, 10), ratings: { overall: 4 }, title: "Bright rooms", body: "Bright rooms and a quiet street, with a small kitchen.", address: "1020 SE 9th Ave, Fort Lauderdale, FL 33316", postalCode: "33316" };
  const user = { id: "u1", displayName: "Ana P." };
  const first = await createReview({ ...input, listingId: "A-1020-se-9-ave-33316" }, user);
  assert.ok(first.review, String(first.errors));
  assert.equal(first.review.homeKey, "1020 se 9 ave 33316");
  const again = await createReview({ ...input, listingId: "P-16-504215010010", address: "1020 SE 9 AVE, Fort Lauderdale, FL 33316" }, user);
  assert.match(again.errors[0], /already reviewed/);
});
