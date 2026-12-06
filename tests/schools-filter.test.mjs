// The school filter: "zoned for an A-rated school" from the search box, the AI and the chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize } from "../netlify/lib/ai-search.mjs";
import { defaults, matches, schoolOk, setSchoolGrades, fromQuery, toQuery, chipsFor } from "../js/filters.js";
import { parseSearch } from "../js/nlsearch.js";

const home = (id, o = {}) => ({ ListingId: id, ListPrice: 190000, BedroomsTotal: 2, BathroomsTotalInteger: 2, PropertyType: "Condo", County: "Palm Beach",
  UnparsedAddress: "1 Main St", Latitude: 26.7, Longitude: -80.1, demo: { StandardStatus: "Active" }, ...o });

test("AI filters: schoolGrade A/B and a level are kept; anything else is dropped", () => {
  assert.deepEqual(sanitize({ schoolGrade: "A" }).patch, { schoolGrade: "A" });
  assert.deepEqual(sanitize({ schoolGrade: "B", schoolLevel: "high" }).patch, { schoolGrade: "B", schoolLevel: "high" });
  assert.deepEqual(sanitize({ schoolGrade: "C", schoolLevel: "high" }).patch, {});
  assert.deepEqual(sanitize({ schoolGrade: "A", schoolLevel: "kindergarten" }).patch, { schoolGrade: "A" });
});

test("schoolOk compares the zoned school's grade at the chosen level", () => {
  const m = { x: "AB-", y: "BAA", z: "AAA" };
  assert.equal(schoolOk("x", "A", "elementary", m), true);
  assert.equal(schoolOk("x", "A", "middle", m), false);
  assert.equal(schoolOk("x", "B", "middle", m), true);
  assert.equal(schoolOk("x", "B", "high", m), false); // no high school zone found
  assert.equal(schoolOk("z", "A", "all", m), true);
  assert.equal(schoolOk("y", "A", "all", m), false);
  assert.equal(schoolOk("missing", "B", "elementary", m), false);
});

test("matches: with a school filter, only homes zoned for those grades (none until the data loads)", () => {
  const f = { ...defaults(), schoolGrade: "A" };
  setSchoolGrades(null);
  assert.equal(matches(home("x"), f, null), false);
  setSchoolGrades({ x: "AB-", y: "BAA" });
  assert.equal(matches(home("x"), f, null), true);
  assert.equal(matches(home("y"), f, null), false);
  assert.equal(matches(home("y"), { ...f, schoolLevel: "middle" }, null), true);
  assert.equal(matches(home("y"), defaults(), null), true); // no school filter: unaffected
  setSchoolGrades(null);
});

test("URL and chips round-trip; bad values are ignored", () => {
  const f = { ...defaults(), schoolGrade: "B", schoolLevel: "all" };
  assert.deepEqual(fromQuery(toQuery(f)), f);
  assert.equal(fromQuery("schoolGrade=F&schoolLevel=college").schoolGrade, "");
  assert.deepEqual(chipsFor(f).map((c) => c.label), ["Zoned: A/B-rated schools"]);
});

test("phrase search reads the owner's example without AI", () => {
  const r = parseSearch("I want a 2 bed condo in palm beach county under 200k and next to an A school", { cities: [], counties: ["Palm Beach"] });
  assert.deepEqual(r.patch, { counties: ["Palm Beach"], bedsMin: 2, priceMax: 200000, schoolGrade: "A", types: ["Condo"] });
  assert.equal(r.complete, true);
  assert.equal(parseSearch("pool with a school bus stop", {}).patch.schoolGrade, undefined); // "a school" alone isn't a grade
});
