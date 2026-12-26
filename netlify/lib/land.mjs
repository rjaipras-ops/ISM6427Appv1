// Read-only public layers for a single, already matched Florida parcel.
// No address, owner, listing number or visitor input goes to a map service.
import clipping from "polygon-clipping";
import { plane, spans } from "../../js/parcel-geometry.js";
import { COUNTY_NO, PARCEL_LAYER } from "./parcels.mjs";
import { idxConfig } from "./config.mjs";
import { sparkGet, qs } from "./spark.mjs";

const NWI = "https://fwspublicservices.wim.usgs.gov/wetlandsmapservice/rest/services/Wetlands/MapServer/0";
const SLC = "https://map.paslc.gov/arcgis/rest/services/BHA/StLucie_PAT_Layers/MapServer/";
const layers = {
  "Palm Beach": ["https://maps.pbc.gov/arcgis/rest/services/OpenData/Planning_Open_Data/MapServer/9", "FCODE", "FNAME"],
  "Miami-Dade": ["https://gisweb.miamidade.gov/arcgis/rest/services/MD_MDCZoning/MapServer/6", "ZONE", "ZONE_DESC"],
  Lee: ["https://gismapserver.leegov.com/gisserver910/rest/services/DataExplorer/Zoning/MapServer/4", "ZONING"],
  "St. Lucie": [SLC + "29", "Zoned"],
  Highlands: ["https://gis.highlandsfl.gov/server/rest/services/Layers/Zoning/FeatureServer/0", "ZON"],
  Broward: ["https://services.arcgis.com/JMAJrTsHNLrSsWf5/ArcGIS/rest/services/Broward_Municipal_Service_District_Zoning/FeatureServer/2", "ZONING", "DESCRIPTION"],
  Okeechobee: ["https://services3.arcgis.com/jE4lvuOFtdtz6Lbl/ArcGIS/rest/services/Zoning/FeatureServer/0", "Zoning", "DESCRIPTION"],
};
function layerFor({County, City}) {
  if (County === "St. Lucie") {
    if (/^port (?:st\.?|saint) lucie$/i.test(City)) return [SLC+"20", "ZONING"];
    if (/^(?:fort|ft\.?) pierce$/i.test(City)) return [SLC+"18", "Zoning"];
  }
  if (County === "Broward" && /^(?:fort|ft\.?) lauderdale$/i.test(City))
    return ["https://gis.fortlauderdale.gov/server/rest/services/ZoningDistrict/FeatureServer/0", "ZONECLASS", "ZONEDESC"];
  return Object.hasOwn(layers, County) ? layers[County] : null;
}

// An incomplete or truncated feature set must never be presented as a clean lot.
async function query(url, args, geo = false) {
  const res = await fetch(url + "?" + new URLSearchParams({ f: geo ? "geojson" : "json", ...args }),
    { signal: AbortSignal.timeout(geo ? 8500 : 5200) });
  if (!res.ok || Number(res.headers.get("content-length")) > 8e6) throw Error("Map service unavailable");
  const body = await res.text();
  if (body.length > 8e6) throw Error("Map response too large");
  const j = JSON.parse(body);
  if (j.error || j.exceededTransferLimit || j.properties?.exceededTransferLimit || !Array.isArray(j.features) ||
      (geo && (j.type !== "FeatureCollection" || j.features.length >= 1000))) throw Error("Incomplete map response");
  return j.features;
}
const spatial = (geometry, outFields) => ({
  geometry: geometry.join(","), geometryType: geometry.length === 2 ? "esriGeometryPoint" : "esriGeometryEnvelope",
  inSR: 4326, outSR: 4326, spatialRel: "esriSpatialRelIntersects", outFields, returnGeometry: geometry.length === 4,
});

// A tax roll's sale OR book/page refers to a deed. Only use explicit plat notation.
// S_LEGAL may end mid-number at the state's 35-character field limit.
export function platRef(text) {
  const s = String(text || "").trim().toUpperCase();
  const m = /\b(?:P\.?\s?B\.?|PLAT (?:BOOK|BK)\.?)\s*#?\s*(\d{1,4})\s*(?:[-/]|,?\s*(?:PGS?\.?|PAGES?|P\.))\s*(\d{1,4})(?![A-Z0-9])/.exec(s);
  if (!m || !+m[1] || !+m[2] || (s.length >= 35 && m.index + m[0].length >= 35)) return null;
  return { book: +m[1], page: +m[2] };
}
async function readPlat(l) {
  const co = COUNTY_NO[l.County], id = l.Parcel.ParcelId;
  if (!Number.isInteger(co) || !/^[A-Za-z0-9 ._-]{1,64}$/.test(id)) return null;
  const rows = await query(PARCEL_LAYER, { where: "CO_NO=" + co + " AND PARCEL_ID='" + id + "'",
    outFields: "S_LEGAL", returnGeometry: false });
  return rows.length === 1 ? platRef(rows[0].attributes?.S_LEGAL) : null;
}

const area = rings => rings.reduce((total, r, i) => {
  let a = 0;
  for (let j = 1; j < r.length; j++) a += r[j-1][0]*r[j][1] - r[j][0]*r[j-1][1];
  return total + (i ? -1 : 1) * Math.abs(a)/2;
}, 0);
const surface = polys => polys.reduce((s,p) => s + area(p), 0);

// A point in the largest piece, even if the centroid falls inside a hole or off the parcel.
function interior(poly) {
  const ys = poly[0].map(p => p[1]), low = Math.min(...ys), high = Math.max(...ys);
  let best = 0, point = null;
  for (const part of [.5,.33,.67,.2,.8]) {
    const y = low + (high-low)*part, xs = [];
    for (const r of poly) for (let j = 1; j < r.length; j++) {
      const [a,b] = r[j-1], [c,d] = r[j];
      if ((b>y) !== (d>y)) xs.push(a + (c-a)*(y-b)/(d-b));
    }
    xs.sort((a,b) => a-b);
    for (let i = 1; i < xs.length; i += 2) {
      const width = xs[i]-xs[i-1];
      if (width > best) { best = width; point = [(xs[i]+xs[i-1])/2, y]; }
    }
  }
  return point;
}

export function parcelGeometry(rings) {
  const frame = plane(rings);
  if (!frame) return null;
  // Even/odd rings support disjoint lots, holes and islands without relying on winding.
  const parts = clipping.xor(...rings.map(r => [r.map(frame.project)])).sort((a,b) => area(b)-area(a));
  if (!parts.length || !(area(parts[0]) > 1)) return null;
  const sample = interior(parts[0]);
  return { ...frame, parts, sq: surface(parts), point: sample && frame.unproject(sample),
    dimensions: parts.length === 1 ? spans(parts[0][0]) : null };
}

const water = new Set(["Freshwater Pond", "Lake", "Riverine", "Estuarine and Marine Deepwater"]);
const wetland = new Set(["Freshwater Emergent Wetland", "Freshwater Forested/Shrub Wetland", "Estuarine and Marine Wetland"]);
export function measureWetlands(g, features) {
  const wet = [], open = [];
  let vertices = 0;
  for (const { geometry, properties } of features) {
    const kind = properties?.WETLAND_TYPE;
    if (!water.has(kind) && !wetland.has(kind)) throw Error("Unclassified NWI feature");
    const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : null;
    if (!polygons?.length) throw Error("No geometry");
    for (const poly of polygons) {
      if (!poly.length) throw Error("Empty polygon");
      const projected = poly.map(r => {
        if (r.length < 4 || (vertices += r.length) > 85000) throw Error("Incomplete or oversized polygon");
        return r.map(pt => {
          if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) throw Error("Invalid coordinate");
          return g.project(pt);
        });
      });
      const clipped = clipping.intersection(g.parts, projected);
      if (clipped.length) (water.has(kind) ? open : wet).push(clipped);
    }
  }
  const merge = pieces => pieces.length ? clipping.union(...pieces) : [];
  const wetlands = merge(wet), waters = merge(open);
  const compact = polygons => polygons.flat().map(r => r.map(p => p.map(v => +v.toFixed(1))));
  return { sqft: surface(wetlands), waterSqft: surface(waters), wet: compact(wetlands), water: compact(waters) };
}
export async function readWetlands(g) {
  if ((g.box[2]-g.box[0])*(g.box[3]-g.box[1]) > .02) throw Error("Use NWI map");
  const rows = await query(NWI + "/query", spatial(g.box,"WETLAND_TYPE"), true);
  return measureWetlands(g, rows);
}

const clean = v => String(v || "").replace(/[^\p{L}\d .()/&,+_-]/gu, " ").trim().slice(0,90);
export async function mapZone(l, point) {
  const layer = layerFor(l);
  if (!layer || !point) return null;
  for (const [url, code, name] of layer === layers[l.County] ? [layer] : [layer, layers[l.County]]) {
    const rows = await query(url+"/query", spatial(point.map(v=>v.toFixed(7)), [code,name].filter(Boolean).join(",")));
    const values = [...new Set(rows.map(r => clean(r.attributes[code])).filter(Boolean))];
    if (values.length > 1) return null;
    if (values.length && !/^(?:N\/?A|UNKNOWN|NULL|INCORPORATED|CITY|MUNICIPALITY)$/i.test(values[0]))
      return { code: values[0], description: name ? clean(rows[0].attributes[name]) : "", source: "map" };
  }
  return null;
}

// Isolate optional RESO fields from the primary sync. A missing field can't break listings.
const unavailable = new Map();
async function listedZone(l) {
  const cfg = idxConfig();
  if (cfg.mock || cfg.flavor !== "reso") return null;
  const deadline = Date.now()+3300;
  for (const field of ["Zoning","ZoningDescription"]) {
    if (unavailable.get(field) > Date.now()) continue;
    try {
      const url = cfg.baseUrl + "/Property('" + encodeURIComponent(l.ListingId) + "')?" + qs({ $select: field + ",InternetAddressDisplayYN,InternetEntireListingDisplayYN,StandardStatus" });
      const rec = await sparkGet(url, {attempts:1,deadline});
      if (rec?.InternetAddressDisplayYN === false || rec?.InternetEntireListingDisplayYN === false || rec?.StandardStatus !== "Active") return { withheld: true };
      const code = clean(rec[field]);
      if (code && code.length <= 32 && !/^(N\/?A|NONE|UNKNOWN)$/i.test(code)) return { code, source:"listing" };
      return null;
    } catch (e) {
      if (!/Spark API 400/.test(e.message)) throw e;
      unavailable.set(field, Date.now()+6*3600e3);
    }
  }
  return null;
}

export async function research(l) {
  const g = parcelGeometry(l.Parcel.Shape);
  if (!g) return null;
  let retry = false;
  const failed = () => { retry = true; return null; };
  const [plat, zone, wetlands] = await Promise.all([
    readPlat(l).catch(failed),
    mapZone(l, g.point).catch(failed).then(z => z || listedZone(l)).catch(failed),
    readWetlands(g).catch(failed),
  ]);
  if (zone?.withheld) return null;
  return { plat, zone, wetlands, retry, sampled: g.point?.map(v=>+v.toFixed(7)), parcelSqft: g.sq,
    pieces: g.parts.length, dimensions: g.dimensions };
}
