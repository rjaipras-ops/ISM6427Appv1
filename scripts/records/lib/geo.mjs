// Point-in-polygon for GeoJSON Polygon / MultiPolygon features in longitude/latitude.
// Even-odd rule over every ring, so holes (inner rings) are handled without special cases.

function bboxOf(coords, box = [Infinity, Infinity, -Infinity, -Infinity]) {
  if (typeof coords[0] === "number") {
    const [x, y] = coords;
    if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y;
    if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
    return box;
  }
  for (const c of coords) bboxOf(c, box);
  return box;
}

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Polygons of a GeoJSON geometry as arrays of rings ([] for anything else). */
export function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return [geometry.coordinates];
  if (geometry.type === "MultiPolygon") return geometry.coordinates;
  return [];
}

/** Prepares features for lookups: [{ props, box, polys }]. Features without an area are dropped. */
export function prepare(features) {
  const out = [];
  for (const f of features || []) {
    const polys = polygonsOf(f.geometry);
    if (!polys.length) continue;
    out.push({ props: f.properties || {}, box: bboxOf(polys), polys });
  }
  return out;
}

/** True if (lng, lat) is inside any polygon of the prepared feature. */
export function contains(feature, lng, lat) {
  const [x0, y0, x1, y1] = feature.box;
  if (lng < x0 || lng > x1 || lat < y0 || lat > y1) return false;
  for (const rings of feature.polys) {
    let inside = false;
    for (const ring of rings) if (inRing(ring, lng, lat)) inside = !inside;
    if (inside) return true;
  }
  return false;
}

/** Every prepared feature containing the point. */
export function featuresAt(prepared, lng, lat) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return [];
  return prepared.filter((f) => contains(f, lng, lat));
}
