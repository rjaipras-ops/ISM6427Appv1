// Turns the Florida DOE school grades spreadsheet into the small file the daily job keeps in the repo
// (scripts/records/config/school-grades-<year>.json), for when fldoe.org refuses automated downloads.
// Keeps only the districts the site covers (Broward 06, Miami-Dade 13, Palm Beach 50).
//
// Usage: node scripts/records/tools/grades-to-json.mjs <path to SchoolGrades26.xlsx>
// Get the spreadsheet in a browser from https://www.fldoe.org/accountability/accountability-reporting/school-grades/

import { writeFile } from "node:fs/promises";
import { readFirstSheet } from "../lib/xlsx.mjs";
import { parseGrades } from "../sources/schools.mjs";

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/records/tools/grades-to-json.mjs <SchoolGrades26.xlsx>"); process.exit(1); }
const g = parseGrades(await readFirstSheet(file));
const schools = {};
for (const [code, s] of g.byCode) if (/^(06|13|50)-/.test(code)) schools[code] = [s.name, s.grade, s.type, s.charter ? 1 : 0];
const out = new URL(`../config/school-grades-${g.year}.json`, import.meta.url);
await writeFile(out, JSON.stringify({
  _about: "Florida DOE school grades for Broward (06), Miami-Dade (13) and Palm Beach (50), from the official spreadsheet. Used by sources/schools.mjs when fldoe.org refuses automated downloads. Refresh once a year when DOE posts new grades (summer).",
  source: "Florida Department of Education, School Grades",
  page: "https://www.fldoe.org/accountability/accountability-reporting/school-grades/",
  year: g.year,
  schools,
}, null, 0) + "\n");
console.log(`Wrote ${Object.keys(schools).length} schools (${g.year} grades) to ${out.pathname}`);
