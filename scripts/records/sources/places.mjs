// Parks and busy roads near each listing, for the site's "Near a park" and "Away from busy roads"
// filters and the listing page. The MLS feed has neither, so the daily job works them out from public
// data and sends them with the record check report:
//   - Parks: named public parks (leisure=park) from OpenStreetMap, © OpenStreetMap contributors (ODbL).
//     The site must show that credit wherever it uses them.
//   - Busy roads: Florida DOT's Annual Average Daily Traffic counts (state-counted roads). A road
//     segment counted at BUSY_AADT cars a day or more is "busy".
// For each listing: meters to the nearest park (0 inside one) and its name, and meters to the nearest
// busy road and its traffic count. Far-away values are left out (null). Public data only; the job
// prints counts only (no addresses, listing IDs or park names).

export const PLACES_SOURCES = {
  parks: "OpenStreetMap (© OpenStreetMap contributors, ODbL)",
  roads: "Florida DOT Annual Average Daily Traffic",
};
export const BUSY_AADT = 10000;      // cars a day
export const PARK_MAX_M = 3200;      // nearest park looked for within 2 miles
export const ROAD_MAX_M = 1000;      // nearest busy road looked for within 1 km
// Public Overpass servers (listed on the OpenStreetMap wiki): the main one first, then mirrors when it's busy.
const OVERPASS = () => (process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]);
export const TILE_DEG = 0.1; // parks are asked for in squares of about 7 miles, only where listings are
// FDOT's own copy on ArcGIS Online (item ceb698fb86d446c08f0b8e54acab6293, marked authoritative). FDOT's
// gis.fdot.gov server refuses requests from GitHub's servers (HTTP 403), so the job reads this one.
const FDOT = () => process.env.FDOT_AADT_LAYER || "https://services1.arcgis.com/O1JpcwDW8sjYuddV/arcgis/rest/services/Annual_Average_Daily_Traffic_TDA/FeatureServer/0";
const UA = { "User-Agent": "iToured places lookup (daily public-record check)" };
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- geometry (degrees in, meters out) ---------------- */
const M_LAT = 110574; // meters per degree of latitude
const mLng = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);

/** Meters from point p to segment a–b, all [lng, lat]; flat-earth approximation (fine under a few km). */
export function segMeters(p, a, b) {
  const k = mLng(p[1]);
  const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * M_LAT, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * M_LAT;
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  let t = len ? -(ax * dx + ay * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy;
  return Math.sqrt(x * x + y * y);
}
function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Index of line segments on a grid (cells of `cell` degrees), each segment tagged with a reference.
 * nearest(lat, lng, maxM) returns { m, ref } for the closest segment within maxM, or null.
 */
export class SegmentIndex {
  constructor(cell = 0.01) { this.cell = cell; this.cells = new Map(); this.count = 0; }
  key(i, j) { return `${i},${j}`; }
  add(a, b, ref) {
    const c = this.cell;
    const i0 = Math.floor(Math.min(a[0], b[0]) / c), i1 = Math.floor(Math.max(a[0], b[0]) / c);
    const j0 = Math.floor(Math.min(a[1], b[1]) / c), j1 = Math.floor(Math.max(a[1], b[1]) / c);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return; // a bad, huge segment: skip it
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      let list = this.cells.get(k);
      if (!list) this.cells.set(k, (list = []));
      list.push([a, b, ref]);
    }
    this.count++;
  }
  addLine(points, ref) { for (let n = 1; n < points.length; n++) this.add(points[n - 1], points[n], ref); }
  nearest(lat, lng, maxM) {
    const c = this.cell, p = [lng, lat];
    const ri = Math.ceil(maxM / (mLng(lat) * c)), rj = Math.ceil(maxM / (M_LAT * c));
    const i0 = Math.floor(lng / c), j0 = Math.floor(lat / c);
    let best = null;
    for (let i = i0 - ri; i <= i0 + ri; i++) for (let j = j0 - rj; j <= j0 + rj; j++) {
      const list = this.cells.get(this.key(i, j));
      if (!list) continue;
      for (const [a, b, ref] of list) {
        const m = segMeters(p, a, b);
        if (m <= maxM && (!best || m < best.m)) best = { m, ref };
      }
    }
    return best;
  }
}

/* ---------------- parks (OpenStreetMap) ---------------- */
/** Overpass query: named public parks (ways and multipolygons) with their outlines, in a box [S, W, N, E]. */
export function overpassQuery([s, w, n, e]) {
  const box = `${s},${w},${n},${e}`;
  return `[out:json][timeout:60][maxsize:67108864];(way["leisure"="park"]["name"](${box});relation["leisure"="park"]["name"](${box}););out geom tags;`;
}
/**
 * Overpass elements → [{ name, rings: [[ [lng, lat], ... ], ...] }]. Private parks are dropped;
 * a relation's outer members become its rings.
 */
export function parseParks(json) {
  const out = [];
  for (const el of json?.elements || []) {
    const tags = el.tags || {};
    if (!tags.name || /^(private|no)$/i.test(tags.access || "")) continue;
    const key = `${el.type}/${el.id}`;
    const rings = [];
    const toRing = (geom) => (geom || []).map((g) => [Number(g.lon), Number(g.lat)]).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (el.type === "way") rings.push(toRing(el.geometry));
    else if (el.type === "relation") for (const m of el.members || []) if (m.type === "way" && (m.role || "outer") === "outer") rings.push(toRing(m.geometry));
    const good = rings.filter((r) => r.length >= 2);
    if (good.length) out.push({ key, name: String(tags.name).slice(0, 80), rings: good });
  }
  return out;
}
/** Squares of TILE_DEG degrees that hold at least one listing, as boxes [S, W, N, E]. */
export function tilesFor(listings, size = TILE_DEG) {
  const seen = new Map();
  for (const l of listings) {
    const lat = Number(l.lat), lng = Number(l.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) continue;
    const i = Math.floor(lat / size), j = Math.floor(lng / size);
    seen.set(`${i},${j}`, [i, j]);
  }
  const r = (v) => Math.round(v * 1e6) / 1e6;
  // Each square is padded by about 3 km, so a park just across its edge still counts.
  return [...seen.values()].map(([i, j]) => [r(i * size - 0.03), r(j * size - 0.03), r((i + 1) * size + 0.03), r((j + 1) * size + 0.03)]);
}
/** Parks in one square: each server in turn, a few tries each, backing off when they're busy. */
async function fetchParks(box, { attempts = 2, stopAt = Infinity } = {}) {
  let last;
  for (const url of OVERPASS()) {
    for (let i = 1; i <= attempts; i++) {
      const left = stopAt - Date.now();
      if (left < 5000) throw last || new Error("time budget used up");
      try {
        const res = await fetch(url, { method: "POST", headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ data: overpassQuery(box) }), signal: AbortSignal.timeout(Math.min(90000, left)) });
        if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
        return parseParks(await res.json());
      } catch (e) {
        last = e;
        await sleep(10000 * i); // Overpass asks clients to back off when busy
      }
    }
  }
  throw last;
}

/* ---------------- busy roads (Florida DOT traffic counts) ---------------- */
/** FDOT features (Esri JSON, polylines in lng/lat) → [{ aadt, paths }] for segments at or above BUSY_AADT. */
export function parseRoads(json) {
  const out = [];
  for (const f of json?.features || []) {
    const aadt = Number(f.attributes?.AADT);
    if (!(aadt >= BUSY_AADT)) continue;
    const paths = (f.geometry?.paths || []).map((p) => p.map(([x, y]) => [Number(x), Number(y)]).filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))).filter((p) => p.length >= 2);
    if (paths.length) out.push({ aadt: Math.round(aadt), paths });
  }
  return out;
}
async function fetchRoads([s, w, n, e], { pageSize = 1000, attempts = 3, log = () => {} } = {}) {
  const all = [];
  let fetched = 0, pages = 0, expected = null;
  try {
    const qc = new URLSearchParams({ where: `AADT >= ${BUSY_AADT}`, returnCountOnly: "true", geometry: `${w},${s},${e},${n}`,
      geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects", f: "json" });
    expected = (await (await fetch(`${FDOT()}/query?${qc}`, { headers: UA, signal: AbortSignal.timeout(60000) })).json()).count ?? null;
  } catch { /* the count is only for the log */ }
  for (let offset = 0; offset < 100000; offset += pageSize) {
    const qs = new URLSearchParams({
      where: `AADT >= ${BUSY_AADT}`, outFields: "AADT", returnGeometry: "true", outSR: "4326",
      geometry: `${w},${s},${e},${n}`, geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
      resultOffset: String(offset), resultRecordCount: String(pageSize), f: "json",
    });
    let j;
    for (let i = 1; ; i++) {
      try {
        const res = await fetch(`${FDOT()}/query?${qs}`, { headers: UA, signal: AbortSignal.timeout(60000) });
        if (!res.ok) throw new Error(`FDOT HTTP ${res.status}`);
        j = await res.json();
        if (j.error) throw new Error(j.error.message || "FDOT query error");
        break;
      } catch (e) {
        if (i >= attempts) throw e;
        await sleep(3000 * i);
      }
    }
    pages++; fetched += (j.features || []).length;
    all.push(...parseRoads(j));
    if (!j.exceededTransferLimit && (j.features || []).length < pageSize) break;
  }
  log(`  road segments: server count ${expected ?? "?"}, fetched ${fetched} in ${pages} page(s), kept ${all.length}`);
  return all;
}

/* ---------------- per listing ---------------- */
/** Box around a set of listings, padded by about 3 km: [S, W, N, E]. */
export function boxOf(listings, pad = 0.03) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const l of listings) {
    const lat = Number(l.lat), lng = Number(l.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) continue;
    s = Math.min(s, lat); n = Math.max(n, lat); w = Math.min(w, lng); e = Math.max(e, lng);
  }
  return s > n ? null : [s - pad, w - pad, n + pad, e + pad];
}

/**
 * Distances for each listing. parks: [{ name, rings }], roads: [{ aadt, paths }].
 * Returns { near: { [id]: [parkMeters|null, parkNameIndex|null, roadMeters|null, aadt|null] }, parkNames, stats }.
 */
export function computeNear(listings, parks, roads) {
  const parkIdx = new SegmentIndex(), roadIdx = new SegmentIndex();
  const parkNames = [], nameAt = new Map();
  const boxes = []; // parks containing a point: [minLng, minLat, maxLng, maxLat, ring, nameIndex]
  for (const p of parks) {
    let ni = nameAt.get(p.name);
    if (ni == null) { ni = parkNames.length; parkNames.push(p.name); nameAt.set(p.name, ni); }
    for (const ring of p.rings) {
      parkIdx.addLine(ring, ni);
      const closed = ring.length >= 4 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
      if (closed) {
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        for (const [x, y] of ring) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
        boxes.push([a, b, c, d, ring, ni]);
      }
    }
  }
  for (const r of roads) for (const path of r.paths) roadIdx.addLine(path, r.aadt);
  const near = {};
  const stats = { listings: listings.length, noLocation: 0, nearPark: 0, insidePark: 0, nearBusyRoad: 0, parks: parks.length, roadSegments: roads.length };
  for (const l of listings) {
    const lat = Number(l.lat), lng = Number(l.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) { stats.noLocation++; continue; }
    let park = null;
    for (const [a, b, c, d, ring, ni] of boxes) if (lng >= a && lng <= c && lat >= b && lat <= d && inRing(ring, lng, lat)) { park = { m: 0, ref: ni }; stats.insidePark++; break; }
    park ||= parkIdx.nearest(lat, lng, PARK_MAX_M);
    const road = roadIdx.nearest(lat, lng, ROAD_MAX_M);
    if (park) stats.nearPark++;
    if (road) stats.nearBusyRoad++;
    near[String(l.id)] = [park ? Math.round(park.m) : null, park ? park.ref : null, road ? Math.round(road.m) : null, road ? road.ref : null];
  }
  return { near, parkNames, stats };
}

/**
 * The daily job's entry point: parks and busy roads for each county's listings.
 * Throws if a source fails, so the site keeps its last good data instead of a partial set.
 */
export async function buildPlaces(byCounty, { log = () => {}, parksFile, budgetMs = Number(process.env.PLACES_BUDGET_MIN || 10) * 60000 } = {}) {
  const roads = [], listings = [];
  // Busy roads: one query per county (FDOT's ArcGIS Online copy handles that easily).
  for (const [county, ls] of Object.entries(byCounty)) {
    const box = boxOf(ls);
    if (!box) continue;
    const r = await fetchRoads(box, { log });
    log(`Places, ${county}: ${r.length} busy road segments`);
    roads.push(...r); listings.push(...ls);
  }
  await roadsByCounty(log);
  // Parks: from OpenStreetMap's Florida file when the workflow prepared it (one download from an OpenStreetMap extract site,
  // see record-check.yml); otherwise from the shared Overpass servers, within a time budget.
  const file = parksFile ?? process.env.PARKS_FILE ?? ".records-cache/osm/parks.geojsonseq";
  let parks;
  if (file && existsSync(file)) {
    parks = parseParksGeoJSONSeq(await readFile(file, "utf8"));
    log(`Places: ${parks.length} named public parks from the OpenStreetMap Florida file`);
  } else {
    parks = await parksFromOverpass(listings, { log, budgetMs });
  }
  if (!parks.length || !roads.length) throw new Error(`no ${parks.length ? "busy roads" : "parks"} returned`);
  return computeNear(listings, parks, roads);
}

/**
 * Parks from `osmium export -f geojsonseq --geometry-types=polygon --add-unique-id=type_id` (one feature
 * per line, maybe with a leading record separator) → the same shape as parseParks. Only outer rings are
 * kept; private and unnamed parks are dropped.
 */
export function parseParksGeoJSONSeq(text) {
  const out = [];
  for (let line of String(text).split("\n")) {
    line = line.replace(/^\u001e/, "").trim();
    if (!line) continue;
    let f;
    try { f = JSON.parse(line); } catch { continue; }
    const tags = f?.properties || {};
    if (tags.leisure !== "park" || !tags.name || /^(private|no)$/i.test(tags.access || "")) continue;
    const g = f.geometry || {};
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    const rings = polys.map((poly) => (poly?.[0] || []).map(([x, y]) => [Number(x), Number(y)])
      .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).filter((r) => r.length >= 2);
    if (rings.length) out.push({ key: String(f.id ?? out.length), name: String(tags.name).slice(0, 80), rings });
  }
  return out;
}

/** Backup: parks square by square from Overpass. Gives up (throws) when the time budget runs out. */
async function parksFromOverpass(listings, { log, budgetMs }) {
  const stopAt = Date.now() + budgetMs;
  const tiles = tilesFor(listings), byKey = new Map();
  let failed = [], done = 0;
  for (const box of tiles) {
    if (Date.now() > stopAt) throw new Error(`parks time budget used up after ${done} of ${tiles.length} map squares`);
    try { for (const p of await fetchParks(box, { attempts: 1, stopAt })) byKey.set(p.key, p); }
    catch { failed.push(box); }
    done++;
    await sleep(1500);
  }
  const firstFailures = failed.length;
  if (failed.length) {
    const retry = failed; failed = [];
    for (const box of retry) {
      if (Date.now() > stopAt) throw new Error(`parks time budget used up on the second try`);
      try { for (const p of await fetchParks(box, { stopAt })) byKey.set(p.key, p); }
      catch { failed.push(box); }
      await sleep(3000);
    }
  }
  const parks = [...byKey.values()];
  log(`Places: ${parks.length} named parks from ${tiles.length} map squares (${firstFailures} needed a second try, ${failed.length} still failed)`);
  if (failed.length) throw new Error(`${failed.length} map square(s) of parks failed`);
  return parks;
}

/** Log line only: busy road segments per county as FDOT counts them (county names and counts). */
async function roadsByCounty(log) {
  try {
    const qs = new URLSearchParams({ where: `AADT >= ${BUSY_AADT}`, groupByFieldsForStatistics: "COUNTY", f: "json",
      outStatistics: JSON.stringify([{ statisticType: "count", onStatisticField: "AADT", outStatisticFieldName: "n" }]) });
    const j = await (await fetch(`${FDOT()}/query?${qs}`, { headers: UA, signal: AbortSignal.timeout(60000) })).json();
    if (j.error || !Array.isArray(j.features)) {
      const meta = await (await fetch(`${FDOT()}?f=json`, { headers: UA, signal: AbortSignal.timeout(60000) })).json();
      log(`  road segments by county: not available; layer fields: ${(meta.fields || []).map((f) => f.name).join(", ").slice(0, 400)}`);
      return;
    }
    const want = /PALM|BROWARD|DADE/i;
    const rows = j.features.map((f) => f.attributes || {}).filter((a) => want.test(String(a.COUNTY ?? "")));
    log(`  road segments by county (FDOT): ${rows.map((a) => `${a.COUNTY} ${a.n}`).join(", ") || "none matched"}`);
  } catch (e) {
    log(`  road segments by county: not available (${String(e?.message || e).slice(0, 80)})`);
  }
}
