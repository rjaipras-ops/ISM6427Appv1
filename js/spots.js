/**
 * Groups homes that sit at (nearly) the same map point: a condo building's units, which the MLS gives one
 * location. Homes within SPOT_METERS of each other share a group, chained (A near B, B near C: one group).
 * Measuring real distance matters: rounding coordinates split homes 1 m apart when they fell on either side
 * of a rounding line (about 1,000 homes did).
 */
export const SPOT_METERS = 3;
const M_PER_DEG = 111320;

export function groupBySpot(rows, meters = SPOT_METERS) {
  const n = rows.length, parent = new Int32Array(n);
  for (let k = 0; k < n; k++) parent[k] = k;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const cell = meters / M_PER_DEG, grid = new Map(), max2 = meters * meters;
  const lats = new Float64Array(n), lngs = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const lat = (lats[k] = Number(rows[k].Latitude)), lng = (lngs[k] = Number(rows[k].Longitude));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || rows[k].Latitude == null || rows[k].Longitude == null) continue;
    const cx = Math.floor(lat / cell), cy = Math.floor(lng / cell), cosM = Math.cos(lat * Math.PI / 180) * M_PER_DEG;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const near = grid.get((cx + a) * 1e8 + (cy + b));
      if (!near) continue;
      for (let t = 0; t < near.length; t++) {
        const j = near[t], dy = (lats[j] - lat) * M_PER_DEG, dx = (lngs[j] - lng) * cosM;
        if (dx * dx + dy * dy <= max2) { const rj = find(j), rk = find(k); if (rj !== rk) parent[rk] = rj; }
      }
    }
    const key = cx * 1e8 + cy, list = grid.get(key);
    if (list) list.push(k); else grid.set(key, [k]);
  }
  const groups = new Map();
  for (let k = 0; k < n; k++) {
    const r = find(k), g = groups.get(r);
    if (g) g.push(rows[k]); else groups.set(r, [rows[k]]);
  }
  return [...groups.values()];
}
