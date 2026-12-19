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

// The search box and the AI read "nice to have" wording as Optional.
import { parseSearch, optionalParts } from "../js/nlsearch.js";
import { sanitize } from "../netlify/lib/ai-search.mjs";
import { describeFilters } from "../netlify/lib/assistant.mjs";

test("Phrase search: 'ideally', 'would be nice', 'nice to have:' mark only those features Optional", () => {
  const p = (q) => parseSearch(q, { cities: ["Boca Raton"], counties: ["Broward"] });
  let r = p("3 bed house with a pool, ideally a boat dock and impact windows");
  assert.equal(r.patch.opt, "boatDock,impactWindows");
  assert.equal(r.patch.pool, true);
  assert.ok(r.understood.includes("Boat dock (optional)") && r.understood.includes("Pool"));
  assert.equal(r.complete, true); // nothing left for the AI, and "ideally" isn't a description keyword
  assert.equal(r.patch.keyword, undefined);
  assert.equal(p("pool, a dock would be nice").patch.opt, "boatDock");
  assert.equal(p("waterfront home, nice to have: dock, solar").patch.opt, "boatDock,solar");
  assert.equal(p("boat dock not a must, pool required").patch.opt, "boatDock");
  assert.equal(p("2 bed condo, gated if possible, under 400k").patch.opt, "gated");
  assert.equal(p("2 bed condo, gated if possible, under 400k").patch.priceMax, 400000); // only features become Optional
  assert.equal(p("3 beds pool under 600k in Boca Raton").patch.opt, undefined);
  assert.equal(p("must have a pool").patch.keyword, undefined); // "must" isn't a keyword
  assert.deepEqual(optionalParts("pool, ideally a dock").map((s) => s.trim()), ["a dock"]);
});

test("AI answer: 'optional' keeps only features that can be Optional and switches them on", () => {
  const { patch } = sanitize({ pool: true, boatDock: true, optional: ["boatDock", "solar", "bedsMin", "hoaMax", "x"] });
  assert.equal(patch.opt, "boatDock,solar");
  assert.equal(patch.solar, true);
  assert.equal(patch.bedsMin, undefined);
  assert.equal(sanitize({ pool: true, optional: "pool" }).patch.opt, undefined);
});

test("Chat sees the current Optional features in its own form", () => {
  const d = JSON.parse(describeFilters({ ...defaults(), pool: true, boatDock: true, opt: "boatDock,golf" }));
  assert.deepEqual(d.optional, ["boatDock"]); // golf isn't ticked
  assert.equal(d.opt, undefined);
});
