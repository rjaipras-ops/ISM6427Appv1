// The server-made listing page (/homes/…): what search engines read, and visitors see while the app loads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "listing-page-"));
const { renderListingPage, rowToListing } = await import("../netlify/lib/seo.mjs");
const { listingExtras, nearbyRows } = await import("../netlify/lib/listing-extras.mjs");
const { INDEX_FIELDS, INDEX_FLAGS, toRow } = await import("../netlify/lib/index-format.mjs");
const { setJSON } = await import("../netlify/lib/store.mjs");

const shell = `<!doctype html><html><head><title>x</title></head><body><header class="topbar"></header><main id="view-search"><header></header></main></body></html>`;
const home = (id, o = {}, d = {}) => ({ ListingId: id, MlsNumber: `R${id}`, ListPrice: 500000, StreetAddress: `${id} Palm Way`, City: "Jupiter", PostalCode: "33458", County: "Palm Beach",
  Neighborhood: "Egret Landing", Latitude: 26.9, Longitude: -80.1, BedroomsTotal: 3, BathroomsTotalInteger: 2, LivingArea: 2000, PropertyType: "Single Family", ListOfficeName: `Office ${id}`,
  ModificationTimestamp: "2026-12-20T00:00:00Z", ...o, demo: { StandardStatus: "Active", YearBuilt: 2001, PoolPrivateYN: true, ...d } });
const index = Object.fromEntries([
  home("1"), home("2", { Latitude: 26.901 }), home("3", { Latitude: 26.905 }), home("4", { AddressHidden: true }), home("5", { NoPin: true }),
  home("6", { PropertyType: "Land" }), home("7", {}, { StandardStatus: "Pending" }), home("8", { Latitude: 27.5 }), home("9", { ListPrice: 2500 }),
].map((l) => [l.ListingId, toRow(l)]));
const page = (id, extras) => renderListingPage(shell, rowToListing(id, index[id]), { canonical: "https://itoured.com/x", extras });

test("nearby homes: nearest first; no hidden address, wrong map point, land, pending, far or mispriced home", () => {
  assert.deepEqual(nearbyRows(index, rowToListing("1", index["1"])).map((x) => x[0]), ["2", "3"]);
  assert.deepEqual(nearbyRows(index, rowToListing("5", index["5"])), []);
});

test("saved facts show with their sources; every nearby home names its brokerage", async () => {
  await setJSON("state", { mode: "live", version: 1 });
  await setJSON("index", index);
  await setJSON("flood/zones", { date: "2026-12-22", zones: { 1: "AE", 5: "AE" } });
  await setJSON("places/near", { date: "2026-12-22", busyAadt: 10000, near: { 1: [301, 0, null, null] }, parkNames: ["Oak <b>Park"] });
  await setJSON("schools/county/Palm-Beach", { date: "2026-12-22", gradesYear: 2026, schools: [["1", "Jupiter Elementary", "elementary", "A"]], zones: [[0, -1, -1, ["1"]]] });
  await setJSON("elev/26.9,-80.1", { feet: 11.6, source: "USGS 3D Elevation Program" });
  await setJSON("listing/1", { fetchedAt: "2026-12-20", listing: { ModificationTimestamp: "2026-12-20T00:00:00.000Z", demo: { PublicRemarks: "Bright <corner> home. Cost $& more" } } });
  const html = page("1", await listingExtras(rowToListing("1", index["1"])));
  for (const re of [/Bright &lt;corner&gt; home\. Cost \$&amp; more/, /Zone AE: high risk/, /About 12 ft above sea level \(USGS/, /Oak &lt;b&gt;Park, 0\.2 mi away/, /None within 1 km/,
    /Jupiter Elementary, grade A/, /Private pool/, /2 Palm Way[\s\S]*?Listing courtesy of Office 2/, /3 Palm Way[\s\S]*?Listing courtesy of Office 3/, /Displayed by Rajesh Jaiprashad, LoKation Real Estate/]) assert.match(html, re);
  assert.match(html, /<header class="topbar"><\/header>\s*<article class="seo-listing seo-full"/, "right below the top bar");
  assert.equal(html.match(/id="seoListing"/g).length, 1);
});

test("an outdated saved description is left out", async () => {
  await setJSON("listing/2", { listing: { ModificationTimestamp: "2026-11-01T00:00:00.000Z", demo: { PublicRemarks: "Old words" } } });
  assert.equal((await listingExtras(rowToListing("2", index["2"]))).remarks, null);
});

test("a wrong map point gets no location facts; a hidden address gets no extras; nothing saved still makes a page", async () => {
  const five = await listingExtras(rowToListing("5", index["5"]));
  assert.deepEqual([five.floodZone, five.places, five.schools, five.elevation, five.nearby], [null, null, null, null, []]);
  assert.deepEqual(await listingExtras(rowToListing("4", index["4"])), {});
  const html = page("3", {});
  assert.match(html, /Key facts/); assert.doesNotMatch(html, /undefined|NaN|\[object/);
});

test("made-up sample reviews never show on the real site", async () => {
  globalThis.location = { hostname: "itoured.com", search: "", hash: "", pathname: "/" };
  const kept = {}; globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  const store = await import("../js/store.js?live");
  assert.deepEqual(store.getAllReviews(), []);
  kept["toured.reviews.sfl"] = JSON.stringify([{ id: "sample-0", sample: true }]); // saved by an earlier visit
  assert.deepEqual(store.getAllReviews(), []);
});
