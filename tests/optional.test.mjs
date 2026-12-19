// Filters: a ticked feature is a Must by default; marked Optional it doesn't remove homes, it ranks them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, matches, optKeys, optScore, chipsFor, toQuery, fromQuery, searchChecks } from "../js/filters.js";

const home = (demo) => ({ ListingId: "1", PropertyType: "Single Family", BedroomsTotal: 3, BathroomsTotalInteger: 2, ListPrice: 4e5,
  LivingArea: 1500, County: "Broward", UnparsedAddress: "1 A St", Neighborhood: "", PostalCode: "", demo: { StandardStatus: "Active", ...demo } });
const f = { ...defaults(), pool: true, boatDock: true, cbs: true, opt: "boatDock,cbs" };

test("Must features filter; Optional ones don't", () => {
  assert.equal(matches(home({ PoolPrivateYN: true }), f), true);
  assert.equal(matches(home({ BoatDock: true, CBS: true }), f), false); // no pool, a Must
  assert.equal(matches(home({ PoolPrivateYN: true }), { ...f, opt: "" }), false); // all Must
});

test("Optional features are counted for ranking", () => {
  assert.deepEqual(optScore(home({ PoolPrivateYN: true, CBS: true }), f), { have: 1, total: 2, keys: ["cbs"] });
  assert.equal(optScore(home({ BoatDock: true, CBS: true }), f).have, 2);
});

test("only ticked, allowed features can be Optional", () => {
  assert.deepEqual([...optKeys({ ...f, cbs: false })], ["boatDock"]);
  assert.deepEqual([...optKeys({ ...defaults(), bedsMin: 3, noPool: true, opt: "bedsMin,noPool" })], []);
  assert.equal(fromQuery("pool=1&opt=pool,hack,bedsMin").opt, "pool");
});

test("links and saved searches keep the choice; chips say Optional", () => {
  const q = toQuery(f);
  assert.match(q, /opt=boatDock%2Ccbs/);
  assert.equal(fromQuery(q).opt, "boatDock,cbs");
  assert.ok(!toQuery({ ...f, boatDock: false, cbs: false }).includes("opt="));
  assert.deepEqual(chipsFor(f).map((c) => c.label), ["Pool", "Boat dock (optional)", "CBS (optional)"]);
});

test("listing page bar checks Optional features too", () => {
  const c = searchChecks(home({ PoolPrivateYN: true, CBS: true }), f);
  assert.deepEqual(c.map((x) => [x.label, x.ok]), [["Pool", true], ["Boat dock (optional)", false], ["CBS (optional)", true]]);
});
