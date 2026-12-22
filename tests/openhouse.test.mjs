import { test } from "node:test";
import assert from "node:assert/strict";
import { INDEX_FIELDS } from "../netlify/lib/index-format.mjs";
import { cleanOpenHouses } from "../netlify/lib/openhouses.mjs";
import { openHouseFrom, openThisWeek, upcoming, slotTime, slotDay } from "../js/openhouse.js";
import { defaults, matches } from "../js/filters.js";
import { parseSearch } from "../js/nlsearch.js";

const now = Date.parse("2026-12-22T15:00:00Z"); // Tuesday 10:00 am in Florida
const row = (county) => INDEX_FIELDS.map((f) => (f === "County" ? county : null));
const index = { A: row("Broward"), B: row("Escambia"), C: row("Broward") };
const oh = (k, s, e, type = "Public") => ({ ListingKey: k, OpenHouseStartTime: s, OpenHouseEndTime: e, OpenHouseType: type });

test("the feed's list: only our listings, public, upcoming, believable times", () => {
  const homes = cleanOpenHouses([
    oh("A", "2026-12-27T17:00:00Z", "2026-12-27T19:00:00Z"),
    oh("A", "2026-12-26T18:00:00Z", "2026-12-26T21:00:00Z"),
    oh("A", "2026-12-26T18:00:00Z", "2026-12-26T21:00:00Z"), // twice
    oh("B", "2026-12-20T18:00:00Z", "2026-12-20T20:00:00Z"), // over
    oh("C", "2916-12-26T18:00:00Z", "2916-12-26T20:00:00Z"), // typo
    oh("C", "2026-12-26T06:00:00Z", "2026-12-26T08:00:00Z"), // 1 am
    oh("C", "2026-12-26T18:00:00Z", "2026-12-26T17:00:00Z"), // ends first
    oh("C", "2026-12-26T18:00:00Z", "2026-12-26T20:00:00Z", "Broker"),
    oh("Z", "2026-12-26T18:00:00Z", "2026-12-26T20:00:00Z"), // not on the site
    oh("C", null, null),
  ], index, now);
  assert.deepEqual(Object.keys(homes), ["A"]);
  assert.equal(homes.A.length, 2);
  assert.ok(homes.A[0][0] < homes.A[1][0]);
});

test("times in the home's own time zone; ended ones drop out by themselves", () => {
  const raw = [[Date.parse("2026-12-26T18:00:00Z") / 6e4, Date.parse("2026-12-26T21:00:00Z") / 6e4]];
  const east = openHouseFrom(raw, "Broward", now), west = openHouseFrom(raw, "Escambia", now);
  assert.equal(slotTime(east.slots[0], east.tz), "1–4pm");
  assert.equal(slotTime(west.slots[0], west.tz), "12–3pm");
  assert.equal(slotDay(east.slots[0], east.tz), "Sat, Dec 26");
  assert.equal(slotDay(east.slots[0], east.tz, "en-US", { short: true, now: Date.parse("2026-12-26T19:00:00Z") }), "today");
  assert.equal(slotTime({ s: Date.parse("2026-12-26T16:00:00Z"), e: Date.parse("2026-12-26T18:30:00Z") }, east.tz), "11am–1:30pm");
  assert.equal(upcoming(east, Date.parse("2026-12-26T21:01:00Z")).length, 0);
  assert.equal(openHouseFrom(raw, "Broward", Date.parse("2026-12-27T00:00:00Z")), null);
});

test("this week means the next 7 days, and the filter uses it", () => {
  const at = (days) => [[Math.round((Date.now() + days * 864e5) / 6e4), Math.round((Date.now() + days * 864e5) / 6e4) + 120]];
  assert.ok(openThisWeek(openHouseFrom(at(3), "Broward")));
  assert.equal(openThisWeek(openHouseFrom(at(9), "Broward")), null);
  const l = (days) => ({ ListingId: "1", ListPrice: 5e5, City: "Davie", County: "Broward", PostalCode: "33325", PropertyType: "Condo", UnparsedAddress: "1 A St", demo: { StandardStatus: "Active", OpenHouse: days == null ? null : openHouseFrom(at(days), "Broward") } });
  const f = { ...defaults(), openHouse: true };
  assert.equal(matches(l(3), f), true);
  assert.equal(matches(l(9), f), false);
  assert.equal(matches(l(null), f), false);
});

test("the search box reads open houses, in Spanish too", () => {
  for (const q of ["open house this weekend in Davie", "homes with open houses this week in Davie", "casa abierta esta semana en Davie"]) {
    const r = parseSearch(q);
    assert.equal((r.patch || r.filters || r).openHouse, true, q + " " + JSON.stringify(r).slice(0, 200));
  }
});

test("reading the feed: every page, only times saved, unchanged list isn't a change", async () => {
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "oh-")); process.env.SPARK_API_BEARER_TOKEN = "test";
  const { refreshOpenHouses, savedOpenHouses } = await import("../netlify/lib/openhouses.mjs");
  const real = globalThis.fetch, day = (d) => new Date(new Date(Date.now() + d * 864e5).setUTCHours(18, 0, 0, 0)).toISOString();
  const end = (d) => new Date(Date.parse(day(d)) + 72e5).toISOString();
  let calls = 0;
  globalThis.fetch = async (u) => { calls++; return Response.json(String(u).includes("page2") ? { value: [{ ...oh("C", day(4), end(4)), OpenHouseRemarks: "Gate code 1234" }] }
    : { value: [oh("A", day(3), end(3))], "@odata.nextLink": "https://replication.sparkapi.com/Version/3/Reso/OData/OpenHouse?page2" }); };
  try {
    const r = await refreshOpenHouses(index, { deadline: Date.now() + 20000 });
    assert.equal(calls, 2);
    assert.deepEqual(Object.keys(r.homes).sort(), ["A", "C"]);
    assert.equal(r.changed, true);
    assert.ok(!JSON.stringify(await savedOpenHouses()).includes("Gate"));
    assert.equal((await refreshOpenHouses(index, { deadline: Date.now() + 20000 })).changed, false);
  } finally { globalThis.fetch = real; delete process.env.SPARK_API_BEARER_TOKEN; delete process.env.IDX_CACHE_DIR; }
});
