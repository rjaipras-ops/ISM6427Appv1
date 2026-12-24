// Our own audit (Dec 24, 2026): each finding as it was found, so it can't come back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit4-"));
const S = await import("../netlify/lib/store.mjs");
const A = await import("../netlify/lib/auth.mjs");
const R = await import("../netlify/lib/reviews.mjs");
const { screen } = await import("../netlify/lib/moderation.mjs");
const { INDEX_FIELDS, INDEX_FLAGS } = await import("../netlify/lib/index-format.mjs");
const { parseSearch } = await import("../js/nlsearch.js");
const { defaults, matches, sortListings, fromQuery, searchChecks } = await import("../js/filters.js");
const { houseSVG } = await import("../js/art.js");
const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");

test("sign-in: a name is never made from the email address", () => {
  assert.equal(A.publicName({ email: "maria.lopez1974@example.com" }), "Buyer");
  assert.equal(A.publicName({ given_name: "Maria", family_name: "Lopez", email: "x@example.com" }), "Maria L.");
  assert.equal(A.publicName({ name: " Maria Lopez ", email: "x@example.com" }), "Maria L.");
});

test("reviews: Spanish is screened like English, and the home itself can still be described", () => {
  for (const t of ["El barrio es peligroso de noche", "Zona insegura", "Ideal para familias jóvenes", "La gente es muy judia", "Vecinos ruidosos, la mayoría son cubanos", "La casa es una mierda", "El agente es un pendejo",
    "The neighbors are mostly white", "Unsafe neighborhood", "This area feels sketchy", "Great for kids"]) assert.ok(screen({ body: t }).length, t);
  for (const t of ["The stairs are unsafe and the deck is loose", "La escalera es insegura", "Seguro de inundación caro", "Cerca de una iglesia, mucho tráfico los domingos", "Next to a church, busy on Sundays",
    "White kitchen, black granite", "Cocina blanca y pisos negros", "El cono de luz no funciona", "Los vecinos ponen música", "Computadora vieja en la oficina", "Two family rooms, good closets"]) assert.deepEqual(screen({ body: t }), [], t);
});

test("reviews: the address shown is the MLS's, not whatever the page sent", async () => {
  const row = (o, flags = []) => { const r = Array(INDEX_FIELDS.length + 1).fill(null); for (const [k, v] of Object.entries(o)) r[INDEX_FIELDS.indexOf(k)] = v; r[INDEX_FIELDS.length] = flags.reduce((n, f) => n | (1 << INDEX_FLAGS.indexOf(f)), 0); return r; };
  const H = { StreetAddress: "12 Main St", City: "Miami", PostalCode: "33101" };
  await S.setIndex({ L1: row(H), L2: row({ ...H, StreetAddress: "Address withheld" }, ["AddressHidden"]) });
  await S.setState({ mode: "live", version: 2 });
  const post = (id, address, n) => R.createReview({ listingId: id, address, postalCode: "33101", tourDate: new Date(Date.now() - 864e5).toISOString().slice(0, 10), tourType: "open_house",
    ratings: { overall: 4 }, title: "A good solid home here", certified: true }, { id: `u${n}`, displayName: "A" });
  const one = await post("L1", "BUY NOW 9 Elm St, Miami, FL 33101", 1);
  assert.equal(one.review.address, "12 Main St, Miami, FL 33101");
  const two = await post("L2", "77 Secret Rd, Miami, FL 33101", 2);
  assert.equal(two.review.address, "Miami, FL 33101"); assert.doesNotMatch(JSON.stringify(two.review), /Secret/);
  const looked = await post("A-9 Elm St, Miami, FL 33101", "9 Elm St, Miami, FL 33101", 3); // no listing: as typed, but read first
  assert.equal(looked.review.status, "published");
  const bad = await post("A-10 Elm St, Miami, FL 33101", "10 Elm St call 561-555-1234, Miami, FL 33101", 4);
  assert.equal(bad.review.status, "pending");
});

test("search box: more than, halves and Spanish prices", () => {
  const p = (t) => parseSearch(t, { cities: ["Miami", "Stuart"], counties: [] }).patch;
  for (const [t, want] of [["homes > 3 beds", { bedsMin: 4 }], ["homes >= 3 beds", { bedsMin: 3 }], ["more than 2 bathrooms", { bathsMin: 3 }], ["casa con más de 3 habitaciones", { bedsMin: 4 }], ["casa con al menos 3 habitaciones", { bedsMin: 3 }],
    ["less than 3 beds in Miami", { q: "Miami" }], ["2 1/2 baths", { bathsMin: 3 }], ["two and a half baths", { bathsMin: 3 }], ["2½ baths", { bathsMin: 3 }], ["2 baños y medio", { bathsMin: 3 }], ["3/2", { bedsMin: 3, bathsMin: 2 }],
    ["lot > 1 acre", { lotMin: 43560 }], ["1/2 acre lot", { lotMin: 21780 }], ["homes on 1 1/2 acres", { lotMin: 65340 }], ["homes under 33,500 dollars", { priceMax: 33500 }],
    ["casas desde 300 mil", { priceMin: 300000 }], ["desde $250,000", { priceMin: 250000 }], ["casas de 300 a 500 mil en Miami", { q: "Miami", priceMin: 300000, priceMax: 500000 }], ["mínimo 3 habitaciones", { bedsMin: 3 }],
    ["construida después de 2010", parseSearch("built after 2010").patch], ["vendidas desde 2020 hasta 2022", { soldFrom: 2020, soldTo: 2022 }],
    ["apartamento sin restricciones de alquiler", { types: ["Condo"], rentalsOk: true }], ["under $300 HOA", { hoaMax: 300 }], ["under 500k hoa under 300", { priceMax: 500000, hoaMax: 300 }], ["under 500k no hoa", { priceMax: 500000, hoaMax: 0 }],
  ]) assert.deepEqual(p(t), want, t);
});

const L = (id, o = {}, d = {}) => ({ ListingId: id, ListPrice: 3e5, PropertyType: "Single Family", LivingArea: 1000, PricePerSqFt: 300, BedroomsTotal: 3, BathroomsTotalInteger: 2, StandardStatus: "Active", ...o, demo: { YearBuilt: 1970, ...d } });
const land = L("land", { PropertyType: "Land", LivingArea: 0, PricePerSqFt: 0 }, { YearBuilt: null }), blank = L("blank", { LivingArea: 0, PricePerSqFt: 0 }, { YearBuilt: null });
test("filters: a home or lot with no size or year isn't 'up to 1,500 sq ft' or 'built before 1980'", () => {
  const got = (f) => [L("a"), land, blank].filter((l) => matches(l, { ...defaults(), ...f })).map((l) => l.ListingId);
  assert.deepEqual(got({ sqftMax: 1500 }), ["a"]); assert.deepEqual(got({ yearMax: 1980 }), ["a"]);
  assert.deepEqual(got({ sqftMin: 500 }), ["a"]); assert.deepEqual(got({}), ["a", "land", "blank"]);
  const checks = (l) => searchChecks(l, { ...defaults(), sqftMin: 500, yearMin: 1960 }).map((c) => c.ok);
  assert.deepEqual(checks(blank), [null, null]); assert.deepEqual(checks(L("a")), [true, true]); // "not given", not a "no"
});
test("sort by price per sq ft: homes with no size come last", () => {
  assert.deepEqual(sortListings([blank, L("b", { PricePerSqFt: 200 }), land, L("a")], "ppsf", {}).map((l) => l.ListingId), ["b", "a", "blank", "land"]);
  assert.deepEqual(sortListings([L("typo", { LivingArea: 60000, ListPrice: 72300, PricePerSqFt: 1 }), L("a")], "ppsf", {}).map((l) => l.ListingId), ["a", "typo"]);
  assert.deepEqual(sortListings([L("typo", { LivingArea: 60000, ListPrice: 72300, PricePerSqFt: 1 }), L("a"), L("big", { LivingArea: 9000 })], "sqft", {}).map((l) => l.ListingId), ["big", "a", "typo"]);
});
test("a shared link can't set what isn't a filter", () => {
  const f = fromQuery("bounds=1&toString=3&priceMin=&viewKind=constructor&bedsMin=3");
  assert.equal(f.bounds, defaults().bounds); assert.equal(typeof f.toString, "function"); assert.equal(f.priceMin, defaults().priceMin); assert.equal(f.viewKind, ""); assert.equal(f.bedsMin, 3);
});

test("the MLS's words are put on the page as text, never as code", () => {
  const bad = '"><img src=x onerror=alert(1)>';
  assert.doesNotMatch(houseSVG({ ListingId: "1", StreetAddress: bad, PropertyType: "Condo" }), /<img/);
  // Every place these go into the page's code is escaped.
  assert.doesNotMatch(app, /\$\{[ld]\.(?:PropertyType|StandardStatus|StreetAddress|UnparsedAddress|City)\}[^`]*</);
  assert.doesNotMatch(app, /", [ld]\.(?:PropertyType|County|StandardStatus)\]/);
});

test("voice clips: when the phone closes the store in the background, it is opened again", async () => {
  const saved = new Map(); let opens = 0, closed = false;
  const conn = () => { const mine = ++opens; return { transaction: () => {
    if (closed && mine === 1) throw Object.assign(new Error("The database connection is closing."), { name: "InvalidStateError" });
    const t = { objectStore: () => ({ put: (c) => { saved.set(c.id, c); return {}; }, getAll: () => ({ result: [...saved.values()] }), delete: (id) => { saved.delete(id); return {}; } }) };
    setTimeout(() => t.oncomplete()); return t; } }; };
  globalThis.indexedDB = { open: () => { const r = {}; setTimeout(() => { r.result = conn(); r.onsuccess(); }); return r; } };
  const { keepClip, clipsOf } = await import("../js/clips.js");
  assert.equal(await keepClip({ id: "1", who: "me", at: Date.now() }), true);
  closed = true;
  assert.equal(await keepClip({ id: "2", who: "me", at: Date.now() }), true); // kept on the phone, not only in memory
  assert.deepEqual((await clipsOf("me")).map((c) => c.id), ["1", "2"]);
  delete globalThis.indexedDB;
});
