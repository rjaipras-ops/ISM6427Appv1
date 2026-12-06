// FEMA flood zones for listings (National Flood Hazard Layer, "Flood Hazard Zones"), for the
// site's "Not in a flood zone" filter and the listing page. The MLS feed doesn't carry the zone, so
// the daily job looks each listing's map location up in FEMA's public map service.
//
// Zones don't change from day to day, so results are kept: the job starts from what the site
// already has (/api/flood?all=1), looks up only listings it hasn't seen, and stops after a time
// budget, finishing the rest on later days. Public data only; the job prints counts only.

const LAYER = "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28";
export const FLOOD_SOURCE = "FEMA National Flood Hazard Layer (NFHL)";
const UA = { "User-Agent": "iToured flood zone lookup (FEMA NFHL)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * FEMA attributes -> the zone code the site stores: "X" (minimal risk), "X0.2" (shaded X: 0.2%
 * annual chance, moderate risk), "AE", "VE", "A", "AH", "AO", "D" (undetermined)...
 * Null when FEMA has no zone there.
 */
export function zoneCode(attrs) {
  const z = String(attrs?.FLD_ZONE || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!z || z === "AREANOTINCLUDED" || z === "OPENWATER") return null;
  if (z === "X" && /0\.2/.test(String(attrs.ZONE_SUBTY || ""))) return "X0.2";
  return z.slice(0, 8);
}

/** FEMA zone at one point, or null (no mapped zone). Throws after retries on service errors. */
export async function lookupZone(lat, lng, { attempts = 3 } = {}) {
  const qs = new URLSearchParams({
    geometry: `${lng},${lat}`, geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
    outFields: "FLD_ZONE,ZONE_SUBTY,SFHA_TF", returnGeometry: "false", f: "json",
  });
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`${LAYER}/query?${qs}`, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (j.error) throw new Error(j.error.message || "query error");
      const zones = (j.features || []).map((f) => zoneCode(f.attributes)).filter(Boolean);
      // A point on a boundary can touch two zones: keep the riskier (a special flood hazard area first).
      return zones.sort((a, b) => Number(b[0] !== "X" && b !== "D") - Number(a[0] !== "X" && a !== "D"))[0] || null;
    } catch (e) {
      if (i >= attempts) throw e;
      await sleep(2000 * i);
    }
  }
}

/** What the site already knows: { [ListingId]: zone }. Empty if unavailable. */
export async function previousZones(siteUrl) {
  try {
    const res = await fetch(`${siteUrl}/api/flood?all=1`, { headers: UA, signal: AbortSignal.timeout(60000) });
    if (!res.ok) return {};
    const j = await res.json();
    return j && typeof j.zones === "object" ? j.zones : {};
  } catch { return {}; }
}

/**
 * Zones for the current listings: known ones are kept, new ones looked up (a few at a time) until
 * the time budget runs out. Listings no longer active are dropped.
 * Returns { zones: { id: zone|"" }, stats } ("" = looked up, FEMA has no zone there).
 */
export async function buildFlood(listings, previous, { budgetMs = 15 * 60000, concurrency = 4, lookup = lookupZone } = {}) {
  const zones = {}, todo = [];
  const stats = { listings: listings.length, known: 0, lookedUp: 0, failed: 0, noLocation: 0, left: 0 };
  for (const l of listings) {
    const id = String(l.id);
    if (Object.prototype.hasOwnProperty.call(previous, id)) { zones[id] = previous[id]; stats.known++; continue; }
    if (!Number.isFinite(Number(l.lat)) || !Number.isFinite(Number(l.lng)) || (!Number(l.lat) && !Number(l.lng))) { stats.noLocation++; continue; }
    todo.push(l);
  }
  const deadline = Date.now() + budgetMs;
  let next = 0, failedInARow = 0;
  const worker = async () => {
    while (next < todo.length && Date.now() < deadline && failedInARow < 25) {
      const l = todo[next++];
      try {
        zones[String(l.id)] = (await lookup(Number(l.lat), Number(l.lng))) || "";
        stats.lookedUp++; failedInARow = 0;
      } catch { stats.failed++; failedInARow++; }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  stats.left = todo.length - stats.lookedUp - stats.failed;
  return { zones, stats };
}
