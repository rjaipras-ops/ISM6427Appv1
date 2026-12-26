import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as F from "../js/filters.js";
import { listedWithin } from "../js/listing-age.js";
import { parseSearch, routeSearch } from "../js/nlsearch.js";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "filters-"));
const { searchRemarksAny, RemarksWriter } = await import("../netlify/lib/remarks.mjs");
const { guardPatch, sanitize, checkedWishes } = await import("../netlify/lib/ai-search.mjs");
const { summary, record } = await import("../netlify/lib/insights.mjs");
const home = (demo = {}, type = "Condo") => ({ ListingId: "20261226090000000000000000", PropertyType: type, ListPrice: 358000, City: "Sample", PostalCode: "33001", LivingArea: 1000, demo });
const fits = (l, f) => F.matches(l, { ...F.defaults(), ...f });

test("floor ranges require a real unit floor. Positional rules still cover townhouses", () => {
  const town = home({ StoriesTotal: 1 }, "Townhouse");
  for (const l of [town, home(), home({ UnitFloor: 5, StoriesTotal: 2 })]) assert.ok(!fits(l, { floorMax: 3 }));
  assert.ok(fits(town, { floorPos: "top" }));
  assert.ok(fits(home({ UnitFloor: 3 }), { floorMax: 3 }));
});

test("24 hours uses MLS entry time and older ranges reject stale day counts", () => {
  const l = home({ DaysOnMarket: 0 });
  const end = Date.UTC(2026, 11, 27, 9);
  assert.ok(listedWithin(l, 1, end - 1));
  assert.ok(!listedWithin(l, 1, end));
  assert.ok(!listedWithin({ ...l, ListingId: "unknown" }, 1, end));
  assert.ok(!listedWithin({ ...l, ModificationTimestamp: "2026-12-01" }, 7, end));
});

test("limits, conflicting controls, year order and badges survive a link", () => {
  const f = F.fromQuery("soldFrom=2024&soldTo=2020&pool=1&noPool=1&seniorOnly=1&hideSenior=1&payDown=110");
  assert.equal(f.soldFrom, 2020); assert.equal(f.soldTo, 2024);
  assert.ok(f.noPool && !f.pool && f.hideSenior && !f.seniorOnly);
  assert.equal(f.payDown, null);
  assert.ok(fits(home({ LastSale: "~2021-05" }), { soldFrom: 2024, soldTo: 2020 }));
  assert.equal(F.shortMoney(10000000), "$10M");
  assert.equal(F.shortMoney(20000000), "$20M");
  assert.equal(F.shortMoney(1250000), "$1.25M");
  assert.ok(!fits(home(), { keyword: "null" }));
});

test("ZIP-specific thresholds use exact comparisons and even a small cut counts", () => {
  const rows = [90000, 90400, 100000, 100000, 100000, 120000, 120001].map(ListPrice => ({ ...home({ DaysOnMarket: 61 }), ListPrice }));
  const city = { ...home(), ListPrice: 70000, PostalCode: "33002" };
  F.annotateArea([...rows, city]);
  assert.ok(fits(rows[0], { belowArea: true }));
  assert.ok(!fits(rows[1], { belowArea: true }));
  assert.ok(!fits(city, { belowArea: true }));
  assert.ok(!fits(rows[5], { hideOverpriced: true }));
  rows[5].demo.OriginalListPrice = 120050;
  assert.ok(fits(rows[5], { hideOverpriced: true }));
});

test("HOA minimum, maximum and exact exclusions work in both languages without AI", () => {
  for (const q of ["hoa over $300", "HOA > $300", "HOA más de $300"]) {
    const r = parseSearch(q);
    assert.equal(routeSearch(r, q, { ai: true }), "phrase");
    assert.deepEqual(r.patch, { hoaMin: 301 });
    const f = F.fromQuery(F.toQuery({ ...F.defaults(), ...r.patch }));
    for (const fee of [null, 0, 300, 301, 400]) assert.equal(fits(home({ AssociationFee: fee }), f), fee > 300);
    assert.ok(!fits(home({ AssociationFee: 500, HoaMissing: true }), f));
  }
  assert.deepEqual(parseSearch("HOA over $300 and under $600").patch, { hoaMin: 301, hoaMax: 599 });
  assert.deepEqual(parseSearch("no HOA over $300").patch, { hoaMax: 300 });
  const rate = parseSearch("assumable loans under 3%");
  assert.deepEqual(rate.patch, { assumable: true });
  assert.equal(rate.skipped.length, 1);
  assert.deepEqual(parseSearch("HOA between 200 and 500").patch, { hoaMin: 200, hoaMax: 500 });
  for (const q of ["no condo", "sin condominios", "no condos or townhouses"]) {
    const r = parseSearch(q);
    assert.ok(!fits(home(), r.patch)); assert.ok(fits(home({}, "Single Family"), r.patch));
    assert.deepEqual(r.skipped, []);
  }
  assert.deepEqual(parseSearch("no condo fees").patch, { hoaMax: 0 });
  for (const q of ["assumable loans", "préstamos asumibles"]) assert.deepEqual(parseSearch(q).patch, { assumable: true });
});

test("positive descriptions pass, explicit prohibitions take priority", async () => {
  const w = new RemarksWriter();
  const phrases = ["No rental restrictions", "No leasing restrictions", "Investor friendly. No rentals allowed.",
    "Pets allowed. No pet restrictions.", "Pet friendly. No pets.", "Finished basement", "No basement",
    "Assumable mortgage", "Not assumable", "No rental restrictions. No leasing for a year.", "Pets allowed? No.",
    "Pet friendly. Rentals allowed? No.", "Rentals allowed. Pets allowed? No."];
  for (const [i,t] of phrases.entries()) await w.set("202601" + i, t);
  await w.flush();
  for (const [k, expected] of Object.entries({ rentalsOk: [0,1,12], petsOk: [3,11], basement: [5], assumable: [7] })) {
    const { yes, no } = F.PHRASE_FILTERS[k];
    const r = await searchRemarksAny(yes, no);
    assert.deepEqual(r.keys, expected.map(i => "202601" + i), k);
    F.setPhraseKeys(k, new Set(r.keys));
    for (const [i] of phrases.entries()) assert.equal(fits({ ...home(), ListingId: "202601" + i }, { [k]: true }), expected.includes(i));
  }
});

test("search and chat drop resolved suggestions only when the filter was applied. Admin retains history", async () => {
  for (const q of ["hoa over $300", "no condo", "assumable loans", "sin condominios", "préstamos asumibles", "HOA más de $300"]) {
    const s = sanitize({ unsupported: [q, "near the beach"] });
    const out = checkedWishes({ ...s, patch: guardPatch(s.patch, [q]) });
    assert.deepEqual(out.unsupported, ["near the beach"]);
    assert.deepEqual(out.patch, parseSearch(q).patch);
    assert.equal(checkedWishes(s).unsupported.length, 2);
  }
  await record({ kind: "search", f: {}, unmet: ["no condo", "hoa over $300", "assumable loans", "assumable loans under 3%"] });
  const d = await summary(1);
  assert.equal(d.supported.length, 3);
  assert.deepEqual(d.unmet, [["assumable loans under 3%", 1, ""]]);
});
