// Public school attendance zones and Florida DOE school grades, for the site's school filter
// ("zoned for an A-rated school"). Sources are in config/schools.json: the official zone maps the
// school districts publish through county GIS, and DOE's school grades spreadsheet. The zone
// layers carry each school's state school number, which is how a zone is joined to its grade.
//
// Each listing is placed by its map location (latitude/longitude from the MLS) inside the zones,
// which double-checks the school names listing agents type into the MLS. The result is public
// data (no owner or private details), stored per county for the /api/schools endpoint.

import { readFileSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepare, featuresAt } from "../lib/geo.mjs";
import { readFirstSheet } from "../lib/xlsx.mjs";

export const LEVELS = ["elementary", "middle", "high"];
export const loadSchoolConfig = () => JSON.parse(readFileSync(new URL("../config/schools.json", import.meta.url), "utf8"));

const UA = { "User-Agent": "iToured school filter (public school zones and grades)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_BYTES = 60 * 1024 * 1024; // the largest zone page or grades file is a few MB

async function fetchRetry(url, { attempts = 4, waitMs = 5000, as = "json" } = {}) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (Number(res.headers.get("content-length")) > MAX_BYTES) throw new Error("response too large");
      return as === "json" ? await res.json() : Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (i >= attempts) throw new Error(`${new URL(url).host}: ${err.message}`);
      await sleep(waitMs * i);
    }
  }
}

/** Every polygon of an ArcGIS layer as GeoJSON in longitude/latitude, page by page. */
export async function downloadLayer(layerUrl, fields, { pageSize = 500 } = {}) {
  const features = [];
  for (let offset = 0; ; offset += pageSize) {
    const qs = new URLSearchParams({
      where: "1=1", outFields: fields.join(","), outSR: "4326", f: "geojson", returnGeometry: "true",
      orderByFields: "OBJECTID", resultOffset: String(offset), resultRecordCount: String(pageSize), geometryPrecision: "6",
    });
    const page = await fetchRetry(`${layerUrl}/query?${qs}`);
    if (page.error) throw new Error(`${new URL(layerUrl).host}: ${page.error.message || "query error"}`);
    const got = page.features || [];
    features.push(...got);
    const more = page.exceededTransferLimit || page.properties?.exceededTransferLimit;
    if (!got.length || (got.length < pageSize && !more)) break;
    if (offset > 20000) throw new Error(`${new URL(layerUrl).host}: too many zones`);
  }
  return features;
}

const SMALL = new Set(["of", "the", "and", "at", "for", "in"]);
/** "ACREAGE PINES ELEMENTARY SCHOOL" -> "Acreage Pines Elementary School" (keeps K-8, PK-8, IV...). */
export function titleCase(s) {
  return String(s || "").trim().toLowerCase().split(/\s+/).map((w, i) => {
    if (/\d/.test(w) || /^(i|ii|iii|iv|v|vi)$/.test(w)) return w.toUpperCase();
    if (i > 0 && SMALL.has(w)) return w;
    return w.replace(/(^|[-'(./])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  }).join(" ");
}

const schoolNo = (v) => {
  const s = String(v ?? "").trim().replace(/\.0+$/, "");
  return /^\d{1,4}$/.test(s) && Number(s) > 0 ? s.padStart(4, "0") : null;
};

/**
 * DOE school grades spreadsheet rows -> { year, byCode: Map("50-2141" -> { name, grade, type, charter }) }.
 * The header row is found by its "District Number" and "School Number" columns; the grade is the
 * newest "Grade YYYY" column. Only letter grades A-F count (I = incomplete and blanks are null).
 */
export function parseGrades(rows) {
  const h = rows.findIndex((r) => r.includes("District Number") && r.includes("School Number"));
  if (h < 0) throw new Error("School grades spreadsheet: header row not found");
  const head = rows[h];
  const col = (name) => head.findIndex((c) => c.toLowerCase() === name.toLowerCase());
  const gradeCols = head.map((c, i) => [c.match(/^Grade (\d{4})$/), i]).filter(([m]) => m).sort((a, b) => b[0][1] - a[0][1]);
  if (!gradeCols.length) throw new Error("School grades spreadsheet: no grade column");
  const [[m, gi]] = gradeCols;
  const di = col("District Number"), si = col("School Number"), ni = col("School Name"), ti = col("School Type"), ci = col("Charter School");
  const byCode = new Map();
  for (const r of rows.slice(h + 1)) {
    const d = String(r[di] || "").padStart(2, "0"), s = schoolNo(r[si]);
    if (!/^\d{2}$/.test(d) || !s) continue;
    const g = String(r[gi] || "").trim().toUpperCase();
    byCode.set(`${d}-${s}`, {
      name: r[ni] || "", grade: /^[A-F]$/.test(g) ? g : null,
      type: { "01": "elementary", "02": "middle", "03": "high", "04": "combination" }[r[ti]] || null,
      charter: /^y/i.test(r[ci] || ""),
    });
  }
  return { year: Number(m[1]), byCode };
}

/** Downloads and parses the newest DOE school grades file (this year's, else last year's). */
export async function loadGrades(cfg, now = new Date()) {
  // Grades for a school year come out the following summer: in Dec 2026 the newest is 2026 ("26").
  const latest = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  let lastErr;
  for (const year of [latest, latest - 1]) {
    const url = cfg.grades.urlPattern.replace("{yy}", String(year).slice(-2));
    try {
      const buf = await fetchRetry(url, { as: "buffer", attempts: 2 });
      const dir = await mkdtemp(join(tmpdir(), "grades-"));
      const file = join(dir, "grades.xlsx");
      await writeFile(file, buf);
      try { return { url, ...parseGrades(await readFirstSheet(file)) }; } finally { await rm(dir, { recursive: true, force: true }); }
    } catch (e) { lastErr = e; }
  }
  // fldoe.org may refuse automated downloads: use the copy kept in the repo
  // (made with scripts/records/tools/grades-to-json.mjs from the spreadsheet downloaded in a browser).
  for (const year of [latest, latest - 1]) {
    const saved = savedGrades(year);
    if (saved) return saved;
  }
  throw new Error(`School grades: ${lastErr?.message || "not found"}, and no saved copy in config/`);
}

/** The repo's saved copy of a year's grades ({ url, year, byCode }), or null. */
export function savedGrades(year) {
  try {
    const d = JSON.parse(readFileSync(new URL(`../config/school-grades-${year}.json`, import.meta.url), "utf8"));
    const byCode = new Map(Object.entries(d.schools || {}).map(([code, [name, grade, type, charter]]) =>
      [code, { name, grade: /^[A-F]$/.test(grade || "") ? grade : null, type: type || null, charter: !!charter }]));
    return byCode.size ? { url: `${d.page} (saved copy)`, year: d.year, byCode } : null;
  } catch { return null; }
}

const pick = (props, names) => { for (const n of names) { const v = props[n]; if (v != null && String(v).trim()) return v; } return null; };

/** Downloads one county's zones for each level: { elementary: prepared[], middle: ..., high: ... }. */
export async function loadCountyZones(countyCfg) {
  const fields = [...new Set([...countyCfg.idFields, ...countyCfg.nameFields])];
  const zones = {};
  for (const level of LEVELS) zones[level] = prepare(await downloadLayer(countyCfg.layers[level], fields));
  return zones;
}

/**
 * Places each listing in the county's zones and joins the zone's school to its grade.
 * Returns { schools: [[code, name, level, grade]], zones: [[e, m, h, [listingIds]]], stats }
 * where e/m/h index into schools (-1 = no zone found there). Listings sharing the same three
 * schools are grouped, which keeps the file small (a condo building is one group).
 */
export function assignSchools(listings, countyCfg, zones, grades) {
  const schools = [], index = new Map(), groups = new Map();
  const stats = { listings: listings.length, noLocation: 0, placed: 0, outside: 0, overlaps: 0, graded: 0, ungraded: 0 };
  const schoolIndex = (level, props) => {
    const no = schoolNo(pick(props, countyCfg.idFields));
    const zoneName = pick(props, countyCfg.nameFields);
    const code = no ? `${countyCfg.district}-${no}` : `${countyCfg.district}-?${String(zoneName || "").toUpperCase()}`;
    const key = `${level}|${code}`;
    if (!index.has(key)) {
      const g = no ? grades.byCode.get(code) : null;
      schools.push([code, titleCase(g?.name || zoneName || "Unknown school"), level, g?.grade || null]);
      index.set(key, schools.length - 1);
      if (g?.grade) stats.graded++; else stats.ungraded++;
    }
    return index.get(key);
  };
  for (const l of listings) {
    const lat = Number(l.lat), lng = Number(l.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) { stats.noLocation++; continue; }
    const triple = LEVELS.map((level) => {
      const hits = featuresAt(zones[level], lng, lat);
      if (hits.length > 1) stats.overlaps++;
      return hits.length ? schoolIndex(level, hits[0].props) : -1;
    });
    if (triple.every((i) => i < 0)) { stats.outside++; continue; }
    stats.placed++;
    const k = triple.join(",");
    if (!groups.has(k)) groups.set(k, [...triple, []]);
    groups.get(k)[3].push(String(l.id));
  }
  return { schools, zones: [...groups.values()], stats };
}

/** The whole school step for the daily job: { gradesYear, gradesUrl, counties: { name: {...} } }. */
export async function buildSchools(listingsByCounty, { log = () => {} } = {}) {
  const cfg = loadSchoolConfig();
  const grades = await loadGrades(cfg);
  const out = { gradesYear: grades.year, gradesSource: cfg.grades.source, gradesUrl: grades.url, counties: {} };
  for (const [county, listings] of Object.entries(listingsByCounty)) {
    const c = cfg.counties[county];
    if (!c) continue;
    try {
      const zones = await loadCountyZones(c);
      const res = assignSchools(listings, c, zones, grades);
      out.counties[county] = { source: c.source, layers: c.layers, ...res };
      const s = res.stats;
      log(`${county} schools: ${s.placed} of ${s.listings} listings placed in zones (${s.noLocation} without a map location, ${s.outside} outside every zone), ${res.schools.length} schools, ${s.ungraded} without a ${grades.year} grade`);
    } catch (e) {
      log(`${county} schools skipped: ${String(e.message || e).slice(0, 160)}`);
    }
  }
  return out;
}
