// The fifth outside audit (Dec 24, 2026, on 25375ca): findings 6, 8, 9 and 11 to 14. (1 to 5 and 7: tests/audit6-server.test.mjs;
// 10 and the screens: scripts/qa/smoke.cjs and checks in a real browser.) Everything is imported before the first test.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit6b-")); process.env.URL = "https://itoured.com"; process.env.SESSION_SECRET ||= "test-secret-for-the-audit6-tests";
const S = await import("../netlify/lib/store.mjs");
const P = await import("../netlify/lib/parcels.mjs");
const R = await import("../netlify/lib/reviews.mjs");
const V = await import("../netlify/lib/visibility.mjs");
const C = await import("../netlify/lib/seo-cities.mjs");
const { normalizeListing } = await import("../netlify/lib/normalize.mjs");
const { toRow } = await import("../netlify/lib/index-format.mjs");
const { upfrontFees, lotRent, hasBigUpfrontFee } = await import("../js/remarks.js");
const { monthlyCost } = await import("../js/payment.js");
const { mergeDetails } = await import("../js/store.js");
const { parseSearch, routeSearch, peopleOrSafety } = await import("../js/nlsearch.js");
const { screen } = await import("../netlify/lib/moderation.mjs");
const { clipSender } = await import("../js/clips.js");
const cityPage = (await import("../netlify/functions/seo-city.mjs")).default;
const offline = async (u) => { throw new Error(`no network in tests: ${u}`); };
globalThis.fetch = offline;
afterEach(() => { globalThis.fetch = offline; });

test("6. an MLS parcel number on a street with another direction, type or name needs the right place on the map", async () => {
  const box = (x, y, d = 0.001) => [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]], here = box(-80.1, 25.7), far = box(-80.3, 25.9);
  const look = async (listing, record, rings) => {
    globalThis.fetch = async (u, o) => { const q = new URLSearchParams(o.body), w = q.get("where") || "";
      const rows = w.includes("PARCEL_ID") ? [{ CO_NO: 23, PARCEL_ID: "0232010010010", PHY_ADDR1: record, PHY_ADDR2: "", PHY_CITY: "MIAMI", PHY_ZIPCD: 33139 }] : [];
      return Response.json({ features: rows.map((attributes) => ({ attributes, geometry: q.get("returnGeometry") === "true" ? { rings } : undefined })) }); };
    const r = await P.lookupParcel({ County: "Miami-Dade", PostalCode: "33139", Longitude: -80.1, Latitude: 25.7, StreetAddress: listing, PropertyType: "Single Family", ParcelNumber: "02-3201-001-0010" });
    return r.parcel?.ParcelId || null;
  };
  for (const [a, b] of [["1840 NW 10th Avenue", "1840 NE 10 AVE"], ["1840 NW 10th Avenue", "1840 NW 10 ST"], ["200 Blue Lake Drive", "200 RED LAKE DR"], ["200 Fixture Park Drive", "200 FIXTURE LAKE DR"]]) {
    assert.equal(P.compareStreets(a, b) === "same", false, `${a} / ${b}`);
    assert.equal(await look(a, b, far), null, `${a} / ${b}: far away`);
  }
  for (const [a, b] of [["1840 NW 10th Avenue", "1840 NW 10 AVE"], ["200 Blue Lake Drive", "200 BLUE LAKE DR"]]) { assert.equal(P.compareStreets(a, b), "same"); assert.equal(await look(a, b, here), "0232010010010"); }
  assert.equal(await look("500 Federal Highway", "500 US HIGHWAY 1", here), "0232010010010"); // another name of the same road, in the same place
  assert.equal(await look("500 Federal Highway", "500 US HIGHWAY 1", far), null);
});

test("8. fees: 'no' counts only for what it's about, and a payment every quarter is divided by three", () => {
  const paid = (t) => upfrontFees(t).reduce((a, f) => a + (f.amount || 0), 0), l = (d) => ({ ListPrice: 400000, PropertyType: "Condo", demo: d });
  assert.equal(paid("No membership fee, but a mandatory $10,000 capital contribution is due at closing."), 10000);
  assert.equal(paid("No initiation fee, $5,000 transfer fee due at closing."), 5000);
  assert.equal(paid("No membership fee and a $1,200 capital contribution."), 1200);
  assert.equal(paid("Mandatory membership with $50,000 initiation fee, no transfer fee."), 50000);
  for (const t of ["No joining, initiation or transfer fee.", "No joining fee, no initiation fee, no membership fee!", "Non-mandatory club membership, initiation fee $5,000.", "No mandatory membership, equity or social fees required."]) assert.deepEqual(upfrontFees(t), [], t);
  assert.equal(hasBigUpfrontFee("No transfer fee, mandatory membership with $50,000 initiation fee."), true);
  for (const [t, n] of [["Lot rent is $1,250.00, paid quarterly.", 417], ["Lot rent $650, monthly.", 650], ["Lot rent is $3,600, paid per year", 300], ["Lot rent $6,000 (paid annually)", 500], ["Lot rent $650, annual taxes $2,000.", 650], ["Lot rent $900 per quarter", 300]]) assert.equal(lotRent(t)?.amount, n, t);
  assert.equal(Math.round(monthlyCost(l({ LotRent: lotRent("Lot rent is $1,250.00, paid quarterly.").amount })).lot), 417);
});

test("9. older details add what the listings file doesn't have, and change nothing it says", () => {
  const row = () => ({ ListingId: "A", ListPrice: 400000, ModificationTimestamp: "2026-12-24T12:00:00Z", AddressHidden: false, CommentsOff: false, StreetAddress: "1 Main St", demo: { AssociationFee: 650, HoaMissing: false, LotRent: 700, PriceReduced: true, PublicRemarks: null, LastSale: "2020" } });
  const old = { ListingId: "A", ListPrice: 450000, ModificationTimestamp: "2026-12-24T09:00:00Z", AddressHidden: false, StreetAddress: "1 Main St", UnitNumber: "4", Media: ["a", "b"], demo: { AssociationFee: 200, HoaMissing: false, LotRent: null, PriceReduced: false, PublicRemarks: "Nice.", TaxAnnualAmount: 5000 } };
  const l = mergeDetails(row(), old, { ParcelId: "1" });
  assert.deepEqual([l.ListPrice, l.demo.AssociationFee, l.demo.LotRent, l.demo.PriceReduced], [400000, 650, 700, true]);
  assert.deepEqual([l.Media.length, l.demo.PublicRemarks, l.demo.TaxAnnualAmount, l.demo.LastSale, l.Parcel.ParcelId], [2, "Nice.", 5000, "2020", "1"]);
  assert.equal(monthlyCost(l).hoa, 650);
  // The fee was taken away in the newer one; the address was hidden.
  const none = row(); none.demo.AssociationFee = null; assert.equal(mergeDetails(none, old).demo.AssociationFee, null);
  const hid = mergeDetails({ ...row(), AddressHidden: true, StreetAddress: "Address not shown" }, { ...old, UnparsedAddress: "1 Main St" }, { ParcelId: "1" });
  assert.deepEqual([hid.StreetAddress, hid.UnparsedAddress, hid.UnitNumber, hid.Parcel], ["Address not shown", undefined, undefined, null]);
  // Newer details count, as before.
  assert.equal(mergeDetails(row(), { ...old, ModificationTimestamp: "2026-12-24T13:00:00Z" }).demo.AssociationFee, 200);
});

test("11. a refused recording stays in the browser, says why, and is written down once after a reload", async () => {
  let clips = [{ id: "1", who: "ann", home: { id: "H" }, room: "", at: 1, ms: 900, type: "audio/webm", data: new ArrayBuffer(4) }], calls = 0, busy = true; const said = new Set(), note = [];
  const page = () => clipSender({ list: async () => clips, drop: async (id) => { clips = clips.filter((c) => c.id !== id); return true; }, hold: async (c) => { clips = clips.map((x) => (x.id === c.id ? c : x)); }, wanted: () => true, changed: () => {}, wait: () => 0, stop: () => {},
    said: (id) => said.has(id), add: async (c, t) => { note.push(t); said.add(c.id); return null; }, toText: async () => { calls++; if (busy) throw Object.assign(new Error("Used up for today."), { status: 429 }); return "Loved it."; } });
  const first = page(); assert.equal(await first("ann"), false); assert.deepEqual([first.busy, first.why, clips.length, note.length], [true, "Used up for today.", 1, 0]);
  busy = false; calls = 0; const second = page(); assert.equal(await second("ann"), true); await second("ann");
  assert.deepEqual([calls, note, clips.length, second.why], [1, ["Loved it."], 0, ""]);
});

test("12. how safe it feels and robberies are held, parts of the home aren't, read part by part", async () => {
  const held = ["I felt unsafe walking home at night, but the pool was great.", "I felt unsafe walking home at night.", "Se siente inseguro de noche, pero tiene piscina.", "El barrio tiene muchos atracos.", "The pool was great and I felt unsafe there.", "Safety concerns in this area."];
  const fine = ["Garage door safety sensors need repair.", "Break-in resistant windows.", "The stairs are steep, unsafe.", "The wiring is a safety hazard.", "Las escaleras son peligrosas, pero la cocina es nueva.", "Muelle con un barco atracado."];
  for (const t of held) { assert.equal(peopleOrSafety(t), true, t); assert.ok(screen({ body: t }).length, t); }
  for (const t of fine) { assert.equal(peopleOrSafety(t), false, t); assert.deepEqual(screen({ body: t }), [], t); }
  // What's saved, and what everybody sees.
  await S.setJSON("index", {}); let i = 0;
  const post = async (body) => (await R.createReview({ listingId: "A-1-main-st-33101", address: "1 Main Street, Miami, FL 33101", postalCode: "33101", tourDate: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), tourType: "open_house", ratings: { overall: 4 }, title: "A good solid home here", certified: true, body }, { id: `u${++i}`, displayName: "u" })).review;
  for (const t of held.slice(0, 4)) assert.equal((await post(t)).status, "pending", t);
  for (const t of fine.slice(0, 2)) assert.equal((await post(t)).status, "published", t);
});

test("13. searches: 'no' for each thing named, the most as asked, and ranges of bedrooms", () => {
  const places = { cities: ["Miami", "Stuart"], counties: ["Martin"] }, none = { hoaMax: 0, noPool: true };
  for (const [t, patch, skipped = []] of [["homes with no HOA or pool", none], ["homes with no pool or HOA", none], ["casas sin piscina ni HOA", none], ["casas sin HOA ni piscina", none],
    ["no condos or townhouses", { types: ["Single Family", "Multi-Family", "Mobile/Manufactured", "Land"] }], ["sin apartamentos ni adosados", { types: ["Single Family", "Multi-Family", "Mobile/Manufactured", "Land"] }],
    ["casas con máximo 2 habitaciones", {}, [/^up to 2 beds /]], ["casas hasta 3 habitaciones", {}, [/^up to 3 beds /]], ["homes with 2 to 3 bedrooms", { bedsMin: 2 }, [/^up to 3 beds /]], ["casas de 2 a 3 habitaciones", { bedsMin: 2 }, [/^up to 3 beds /]], ["casas de dos a tres habitaciones", { bedsMin: 2 }, [/^up to 3 beds /]],
    ["condominios con HOA hasta $300 y precio hasta $250k", { hoaMax: 300, priceMax: 250000, types: ["Condo"] }], ["no HOA and a pool", { hoaMax: 0, pool: true }], ["pool or dock, no HOA", { hoaMax: 0, pool: true, boatDock: true }], ["terreno máximo 1 acre", { lotMax: 43560, types: ["Land"] }]]) {
    const r = parseSearch(t, places);
    assert.deepEqual(r.patch, patch, t); assert.equal(r.skipped.length, skipped.length, t); skipped.forEach((re, i) => assert.match(r.skipped[i], re, t));
    for (const ai of [true, false]) assert.equal(routeSearch(r, t, { ai }), "phrase", t); // read here in full, with and without AI
  }
});

test("14. a home taken off is off the counts too, and a page with too few goes at once", async () => {
  const home = (k, o = {}) => toRow(normalizeListing({ ListingKey: k, ListingId: k, City: "Stuart", CountyOrParish: "Martin", PostalCode: "34994", StateOrProvince: "FL", UnparsedAddress: `${k} Main St, Stuart, FL 34994`, Latitude: 27.2, Longitude: -80.25,
    PropertyType: "Residential", PropertySubType: "Single Family Residence", StandardStatus: "Active", ListPrice: 300000, OriginalListPrice: 300000, BedroomsTotal: 3, ModificationTimestamp: new Date().toISOString(), ...o }));
  const idx = {}; for (let i = 1; i <= 20; i++) idx[`K${i}`] = home(`K${i}`, i <= 11 ? { OriginalListPrice: 340000, ListPrice: 290000 + i * 1000 } : {});
  await S.setIndex(idx); await S.setState({ mode: "live", version: 1, lastSyncTimestamp: new Date().toISOString() });
  const get = async (p) => { const r = await cityPage(new Request(`https://itoured.com${p}`)); return { status: r.status, text: await r.text() }; };
  await C.refreshCities();
  assert.match((await get("/fl/stuart/price-cuts")).text, /11 homes/);
  await V.noteOff(["K1"]); const ten = (await get("/fl/stuart/price-cuts")).text;
  assert.match(ten, /10 homes/); assert.doesNotMatch(ten, /11 homes/); assert.equal(ten.match(/<li><a href="\/homes\//g).length, 10); assert.match(ten, /\$296,500/); // (the median of the ten)
  const city = (await get("/fl/stuart")).text; assert.match(city, /There are 19 homes for sale/); assert.match(city, /<dd>10<\/dd>/);
  await V.noteOff(["K2"]); assert.equal((await get("/fl/stuart/price-cuts")).status, 302); assert.doesNotMatch((await get("/fl/stuart")).text, /price-cuts/);
  await V.noteOff(["K12", "K13", "K14", "K15"]); assert.equal((await get("/fl/stuart")).status, 302); // 14 left: too few for a page
  // A part saved without open houses or counts (from before) still opens.
  const { slot } = await S.getJSON("cities/now"); await S.setJSON("off-pages", { homes: {}, purge: {} });
  for (let i = 0; i < 64; i++) { const d = await S.getJSON(`cities/${slot}/${i}`); if (d.cities.stuart) { delete d.cities.stuart.opens; delete d.cities.stuart.tally; await S.setJSON(`cities/${slot}/${i}`, d); } }
  assert.match((await get("/es/fl/stuart")).text, /20 casas/);
});
