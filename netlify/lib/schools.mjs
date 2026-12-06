// Public school zones and grades for listings (built daily by scripts/records/sources/schools.mjs
// in GitHub Actions and sent with the record check report). Public data only: which public schools
// a listing's map location is zoned for, and each school's Florida DOE grade.
//
// Keys (Netlify Blobs):
//   schools/county/<Palm-Beach|Broward|Miami-Dade>   { date, gradesYear, gradesSource, gradesUrl, source, layers, schools, zones }
//       schools: [[code, name, level, grade|null]]   zones: [[e, m, h, [listingIds]]] (indexes into schools, -1 = none)

import { getJSON, setJSON } from "./store.mjs";

export const SCHOOL_COUNTIES = ["Palm Beach", "Broward", "Miami-Dade"];
const LEVELS = ["elementary", "middle", "high"];
const GRADES = ["A", "B", "C", "D", "F"];
const str = (v, n) => String(v ?? "").slice(0, n);
const keyFor = (county) => `schools/county/${county.replace(/[^A-Za-z]+/g, "-")}`; // Palm-Beach, Broward, Miami-Dade

/** Checks one county's school data from the uploader; returns a clean copy or throws. */
export function cleanCounty(c) {
  if (!c || !Array.isArray(c.schools) || !Array.isArray(c.zones)) throw new Error("Not school data");
  if (c.schools.length > 2000 || c.zones.length > 100000) throw new Error("Too much school data");
  const schools = c.schools.map((s) => {
    if (!Array.isArray(s) || !LEVELS.includes(s[2])) throw new Error("Bad school row");
    return [str(s[0], 40), str(s[1], 90), s[2], GRADES.includes(s[3]) ? s[3] : null];
  });
  const idx = (i) => (Number.isInteger(i) && i >= -1 && i < schools.length ? i : -1);
  const zones = c.zones.map((z) => {
    if (!Array.isArray(z) || !Array.isArray(z[3])) throw new Error("Bad zone row");
    return [idx(z[0]), idx(z[1]), idx(z[2]), z[3].slice(0, 20000).map((id) => str(id, 40)).filter(Boolean)];
  });
  return { schools, zones };
}

/** Stores the school part of an uploaded report, county by county. Returns the counties saved. */
export async function saveSchools(data) {
  if (!data || typeof data !== "object" || typeof data.counties !== "object") return [];
  const saved = [];
  for (const county of SCHOOL_COUNTIES) {
    const c = data.counties[county];
    if (!c) continue; // that county failed today: keep its last good data
    const { schools, zones } = cleanCounty(c);
    await setJSON(keyFor(county), {
      date: str(data.date, 10), gradesYear: Number(data.gradesYear) || null, gradesSource: str(data.gradesSource, 120),
      gradesUrl: str(data.gradesUrl, 200), source: str(c.source, 200), schools, zones,
    });
    saved.push(county);
  }
  return saved;
}

let memo = { at: 0, data: null };
/** All counties merged: { date, gradesYear, sources, schools, byId: Map(id -> [e, m, h]) }. Cached 10 minutes per instance. */
export async function loadSchools() {
  if (memo.data && Date.now() - memo.at < 10 * 60000) return memo.data;
  const schools = [], byId = new Map(), sources = [];
  let date = null, gradesYear = null, gradesSource = null, gradesUrl = null;
  for (const county of SCHOOL_COUNTIES) {
    const c = await getJSON(keyFor(county)).catch(() => null);
    if (!c) continue;
    const base = schools.length;
    schools.push(...c.schools);
    for (const [e, m, h, ids] of c.zones) for (const id of ids) byId.set(id, [e, m, h].map((i) => (i < 0 ? -1 : base + i)));
    sources.push({ county, source: c.source, date: c.date });
    if (!date || c.date > date) date = c.date;
    gradesYear ||= c.gradesYear; gradesSource ||= c.gradesSource; gradesUrl ||= c.gradesUrl;
  }
  memo = { at: Date.now(), data: { date, gradesYear, gradesSource, gradesUrl, sources, schools, byId } };
  return memo.data;
}

/** One listing's zoned schools: [{ level, name, grade }] (empty when unknown). */
export function schoolsForListing(data, id) {
  const t = data.byId.get(String(id));
  if (!t) return [];
  return t.map((i, k) => (i < 0 ? null : { level: LEVELS[k], name: data.schools[i][1], grade: data.schools[i][3] })).filter(Boolean);
}

/**
 * Compact form for the browser's school filter: per listing, its three schools' grades as one
 * string ("ABA", "-" = no zone or no grade). { date, gradesYear, ..., grades: { id: "ABA" } }
 */
export function compactGrades(data) {
  const grades = {};
  for (const [id, t] of data.byId) grades[id] = t.map((i) => (i < 0 ? "-" : data.schools[i][3] || "-")).join("");
  return { date: data.date, gradesYear: data.gradesYear, gradesSource: data.gradesSource, sources: data.sources, grades };
}
