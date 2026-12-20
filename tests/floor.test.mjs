// Floor filters: condo unit floor from the MLS (checked against the building's stories), townhouses as
// "no units above", corner units, and the search box / AI wording for them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { unitFloor, normalizeListing } from "../netlify/lib/normalize.mjs";
import { defaults, matches, floorInfo, chipsFor, toQuery, fromQuery } from "../js/filters.js";
import { parseSearch } from "../js/nlsearch.js";
import { sanitize } from "../netlify/lib/ai-search.mjs";

const FLOOR = "General_sp_Property_sp_Information_co_Unit_sp_Floor_sp__pound_2";

test("unit floor: kept when it fits the building, dropped when it's an entry mistake", () => {
  assert.equal(unitFloor({ [FLOOR]: 3, StoriesTotal: 8 }, "Condo"), 3);
  assert.equal(unitFloor({ [FLOOR]: "8", StoriesTotal: 8 }, "Condo"), 8);
  assert.equal(unitFloor({ [FLOOR]: 1211, StoriesTotal: 12 }, "Condo"), null); // the unit number typed as the floor
  assert.equal(unitFloor({ [FLOOR]: 9, StoriesTotal: 8 }, "Condo"), null);
  assert.equal(unitFloor({ [FLOOR]: 6, StoriesTotal: 1 }, "Condo"), 6); // "1 story" is often the unit, not the building
  assert.equal(unitFloor({ [FLOOR]: 0 }, "Condo"), null);
  assert.equal(unitFloor({ [FLOOR]: 2 }, "Townhouse"), null);
  const l = normalizeListing({ ListingKey: "K", Latitude: 26.1, Longitude: -80.1, ListPrice: 300000, PropertyType: "Residential", PropertySubType: "Condominium",
    StoriesTotal: 10, [FLOOR]: 10, Unit_sp_Description_co_Unit_sp_Description: "Corner/End Unit, High Rise" });
  assert.equal(l.demo.UnitFloor, 10);
  assert.equal(l.demo.CornerUnit, true);
  assert.equal(l.demo.UnitDescription, "Corner/End Unit, High Rise");
});

const condo = (floor, stories, more = {}) => ({ ListingId: `C${floor}-${stories}`, PropertyType: "Condo", ListPrice: 1, demo: { StandardStatus: "Active", UnitFloor: floor, StoriesTotal: stories, ...more } });
const town = (stories) => ({ ListingId: `T${stories}`, PropertyType: "Townhouse", ListPrice: 1, demo: { StandardStatus: "Active", StoriesTotal: stories } });
const house = { ListingId: "H", PropertyType: "Single Family", ListPrice: 1, demo: { StandardStatus: "Active", StoriesTotal: 1 } };
const ok = (l, p) => matches(l, { ...defaults(), ...p });

test("ground floor, no units above and floor range", () => {
  assert.deepEqual(floorInfo(condo(8, 8)), { floor: 8, of: 8, ground: false, top: true });
  assert.equal(floorInfo(house), null);
  assert.equal(ok(condo(1, 5), { floorPos: "ground" }), true);
  assert.equal(ok(condo(2, 5), { floorPos: "ground" }), false);
  assert.equal(ok(town(1), { floorPos: "ground" }), true); // one-story townhouse / villa
  assert.equal(ok(town(2), { floorPos: "ground" }), false);
  assert.equal(ok(house, { floorPos: "ground" }), false);
  assert.equal(ok(condo(5, 5), { floorPos: "top" }), true);
  assert.equal(ok(condo(4, 5), { floorPos: "top" }), false);
  assert.equal(ok(condo(4, null), { floorPos: "top" }), false); // building height unknown
  assert.equal(ok(town(2), { floorPos: "top" }), true);
  assert.equal(ok({ ...condo(null, 5) }, { floorPos: "top" }), false);
  assert.equal(ok(condo(10, 20), { floorMin: 10 }), true);
  assert.equal(ok(condo(9, 20), { floorMin: 10 }), false);
  assert.equal(ok(condo(3, 20), { floorMax: 3 }), true);
  assert.equal(ok(town(2), { floorMin: 1 }), false); // floor range is for condos
  assert.equal(ok(condo(3, 20, { CornerUnit: true }), { corner: true }), true);
  assert.equal(ok(condo(3, 20), { corner: true }), false);
});

test("floor filters in chips and links", () => {
  const f = { ...defaults(), floorPos: "top", floorMin: 2, floorMax: 6, corner: true };
  assert.deepEqual(chipsFor(f).map((c) => c.label), ["No units above", "Floor 2–6", "Corner unit"]);
  assert.deepEqual(chipsFor({ ...defaults(), floorMin: 10 }).map((c) => c.label), ["Floor 10+"]);
  const back = fromQuery(toQuery(f));
  assert.equal(back.floorPos, "top"); assert.equal(back.floorMin, 2); assert.equal(back.floorMax, 6); assert.equal(back.corner, true);
  assert.equal(fromQuery("floorPos=basement").floorPos, "");
});

test("search box and AI wording", () => {
  const p = (t) => parseSearch(t, []).patch;
  assert.deepEqual(p("ground floor condo under 400k"), { floorPos: "ground", priceMax: 400000, types: ["Condo"] });
  assert.equal(p("top floor condo, no units above").floorPos, "top");
  assert.equal(p("no neighbors above").floorPos, "top");
  assert.equal(p("condo 10th floor or higher").floorMin, 10);
  assert.equal(p("condo above the 5th floor").floorMin, 6);
  assert.equal(p("condo below the 5th floor").floorMax, 4);
  assert.equal(p("corner unit").corner, true);
  assert.equal(p("first floor master and a pool").floorPos, undefined); // a bedroom, not a ground-floor unit
  assert.equal(p("corner lot").corner, undefined);
  const s = sanitize({ floorPos: "top", floorMin: 12, floorMax: 4, corner: true });
  assert.equal(s.patch.floorPos, "top"); assert.equal(s.patch.floorMin, 4); assert.equal(s.patch.floorMax, 12); assert.equal(s.patch.corner, true);
  assert.equal(sanitize({ floorPos: "attic", floorMin: 500 }).patch.floorPos, undefined);
  assert.equal(sanitize({ floorMin: 500 }).patch.floorMin, undefined);
});
