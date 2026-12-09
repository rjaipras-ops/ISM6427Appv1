import { test } from "node:test";
import assert from "node:assert/strict";
import { prepare, contains, featuresAt } from "../lib/geo.mjs";
import { parseSheet, colIndex } from "../lib/xlsx.mjs";
import { parseGrades, assignSchools, titleCase, loadSchoolConfig, downloadLayer } from "../sources/schools.mjs";

const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const poly = (props, ...rings) => ({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: rings } });

test("point in polygon handles holes and multipolygons", () => {
  const [donut] = prepare([poly({}, square(0, 0, 10, 10), square(4, 4, 6, 6))]);
  assert.equal(contains(donut, 2, 2), true);
  assert.equal(contains(donut, 5, 5), false); // in the hole
  assert.equal(contains(donut, 11, 5), false);
  const [multi] = prepare([{ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: [[square(0, 0, 1, 1)], [[[5, 5], [6, 5], [6, 6], [5, 6], [5, 5]]]] } }]);
  assert.equal(contains(multi, 5.5, 5.5), true);
  assert.equal(contains(multi, 3, 3), false);
  assert.deepEqual(featuresAt([multi], NaN, 1), []);
});

test("xlsx: shared strings, inline strings and gaps", () => {
  assert.equal(colIndex("A"), 0); assert.equal(colIndex("BC"), 54);
  const shared = `<sst><si><t>District Number</t></si><si><r><t>School </t></r><r><t>Number</t></r></si><si><t>A &amp; B</t></si></sst>`;
  const sheet = `<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>50</t></is></c><c r="B2"><v>7</v></c><c r="C2" t="s"><v>2</v></c><c r="D2"/></row></sheetData>`;
  assert.deepEqual(parseSheet(shared, sheet), [["District Number", "", "School Number"], ["50", "7", "A & B", ""]]);
});

const GRADE_ROWS = [
  ["", "", "2025-26 School Grades"],
  ["District Number", "District Name", "School Number", "School Name", "Grade 2026", "Grade 2025", "Charter School", "School Type"],
  ["50", "PALM BEACH", "2141", "ACREAGE PINES ELEMENTARY SCHOOL", "A", "B", "NO", "01"],
  ["50", "PALM BEACH", "0101", "ALLAMANDA ELEMENTARY SCHOOL", "I", "A", "NO", "01"],
  ["50", "PALM BEACH", "1771", "PAHOKEE MIDDLE/SENIOR HIGH", "C", "C", "NO", "04"],
  ["06", "BROWARD", "3751", "DOLPHIN BAY ELEMENTARY SCHOOL", "B", "B", "NO", "01"],
];

test("school grades: newest grade column, letter grades only", () => {
  const g = parseGrades(GRADE_ROWS);
  assert.equal(g.year, 2026);
  assert.deepEqual(g.byCode.get("50-2141"), { name: "ACREAGE PINES ELEMENTARY SCHOOL", grade: "A", type: "elementary", charter: false });
  assert.equal(g.byCode.get("50-0101").grade, null); // "I" = incomplete
  assert.equal(g.byCode.get("50-1771").type, "combination");
  assert.throws(() => parseGrades([["nothing here"]]), /header row/);
});

test("titleCase keeps grade spans and short words", () => {
  assert.equal(titleCase("ACREAGE PINES ELEMENTARY SCHOOL"), "Acreage Pines Elementary School");
  assert.equal(titleCase("ANNABEL C. PERRY PK-8"), "Annabel C. Perry PK-8");
  assert.equal(titleCase("SCHOOL OF THE ARTS"), "School of the Arts");
});

test("assignSchools places listings by map location and joins grades by school number", () => {
  const cfg = loadSchoolConfig().counties["Palm Beach"];
  const grades = parseGrades(GRADE_ROWS);
  const zones = {
    elementary: prepare([poly({ MSID: "2141", NAME: "ACREAGE PINES" }, square(-80.30, 26.70, -80.20, 26.80)),
      poly({ MSID: "101", NAME: "ALLAMANDA" }, square(-80.20, 26.70, -80.10, 26.80))]),
    middle: prepare([poly({ MSID: "1771", NAME: "PAHOKEE" }, square(-80.30, 26.70, -80.10, 26.80))]),
    high: prepare([]),
  };
  const listings = [
    { id: "A", lat: 26.75, lng: -80.25 }, { id: "B", lat: 26.76, lng: -80.26 }, // same schools: one group
    { id: "C", lat: 26.75, lng: -80.15 },
    { id: "D", lat: 25.0, lng: -80.0 },   // outside every zone
    { id: "E", lat: null, lng: null },    // no map location
  ];
  const r = assignSchools(listings, cfg, zones, grades);
  const byId = Object.fromEntries(r.zones.flatMap(([e, m, h, ids]) => ids.map((id) => [id, [e, m, h]])));
  const school = (i) => (i < 0 ? null : r.schools[i]);
  assert.deepEqual(school(byId.A[0]), ["50-2141", "Acreage Pines Elementary School", "elementary", "A"]);
  assert.deepEqual(byId.A, byId.B);
  assert.equal(r.zones.length, 2);
  assert.deepEqual(school(byId.C[0]), ["50-0101", "Allamanda Elementary School", "elementary", null]); // MSID "101" padded to 0101
  assert.equal(school(byId.C[1])[3], "C");
  assert.equal(byId.C[2], -1); // no high school zone here
  assert.equal(byId.D, undefined);
  assert.deepEqual({ placed: r.stats.placed, outside: r.stats.outside, noLocation: r.stats.noLocation }, { placed: 3, outside: 1, noLocation: 1 });
});

test("downloadLayer pages through an ArcGIS layer as GeoJSON", async (t) => {
  const pages = [
    { type: "FeatureCollection", features: [poly({ MSID: "1" }, square(0, 0, 1, 1)), poly({ MSID: "2" }, square(1, 0, 2, 1))], exceededTransferLimit: true },
    { type: "FeatureCollection", features: [poly({ MSID: "3" }, square(2, 0, 3, 1))] },
  ];
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => { urls.push(String(url)); return new Response(JSON.stringify(pages[urls.length - 1])); });
  const f = await downloadLayer("https://example.test/arcgis/rest/services/X/MapServer/2", ["MSID"], { pageSize: 2 });
  assert.equal(f.length, 3);
  assert.match(urls[0], /outSR=4326/); assert.match(urls[0], /f=geojson/); assert.match(urls[1], /resultOffset=2/);
});

test("when fldoe.org refuses the download, the repo's saved copy of the grades is used", async (t) => {
  const { loadGrades } = await import("../sources/schools.mjs");
  const { writeFileSync, rmSync } = await import("node:fs");
  const saved = new URL("../config/school-grades-2026.json", import.meta.url);
  let existed = true;
  try { (await import("node:fs")).readFileSync(saved); } catch { existed = false; }
  if (!existed) writeFileSync(saved, JSON.stringify({ page: "https://www.fldoe.org/x", year: 2026, schools: { "50-2141": ["ACREAGE PINES ELEMENTARY SCHOOL", "A", "elementary", 0], "50-0101": ["ALLAMANDA", "I", "elementary", 0] } }));
  t.after(() => { if (!existed) rmSync(saved); });
  t.mock.method(globalThis, "fetch", async () => new Response("Forbidden", { status: 403 }));
  const g = await loadGrades(loadSchoolConfig(), new Date("2026-12-09T12:00:00Z"));
  assert.equal(g.year, 2026);
  assert.match(g.url, /saved copy/);
  assert.equal(g.byCode.get("50-2141").grade, existed ? g.byCode.get("50-2141").grade : "A");
  if (!existed) assert.equal(g.byCode.get("50-0101").grade, null);
});
