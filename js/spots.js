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

/**
 * Which fan slot each fanned pin goes to. Pins are drawn with a line from the home's real spot to its slot;
 * pairing them so the lines' total length is as short as possible means no two lines cross (if two crossed,
 * swapping their slots would make both shorter). Exact (Hungarian method); a fan has at most a few dozen pins.
 * points, slots: [{x, y}], same length. Returns order: order[i] = index of the slot for points[i].
 */
export function fanOrder(points, slots) {
  const n = points.length;
  if (n !== slots.length) throw new Error("fanOrder: points and slots differ in length");
  const cost = (i, j) => Math.hypot(points[i].x - slots[j].x, points[i].y - slots[j].y);
  const u = new Float64Array(n + 1), v = new Float64Array(n + 1), p = new Int32Array(n + 1), way = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(Infinity), used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost(i0 - 1, j - 1) - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const order = new Array(n);
  for (let j = 1; j <= n; j++) order[p[j] - 1] = j - 1;
  return order;
}

// The usable rectangle excludes the map controls, attribution and phone list button.
// Keep a lane through the middle for the real locations. Page dense groups instead of
// shrinking targets. A very short map retains its ordinary pin / building list.
export function photoFanPlan(count, width, height) {
  const gap = 12, lane = 36, minW = 132, minH = 134;
  if (count < 2 || width < minW || height < minH) return null;
  const fit = (h) => {
    const twoRows = h >= 2 * minH + lane && !(count === 2 && width >= 368);
    const cols = Math.min(3, Math.floor((width + gap) / (minW + gap)));
    if (twoRows) return { capacity: cols * 2, rows: 2 };
    return { capacity: width >= 2 * minW + lane ? 2 : 1, rows: 1 };
  };
  const pager = count > fit(height).capacity ? 46 : 0;
  const available = height - pager;
  if (available < minH) return null;
  const { capacity, rows } = fit(available);
  const perRow = Math.ceil(Math.min(count, capacity) / rows);
  // Leave map context around the group without shrinking the touch controls.
  const maxW = width < 480 ? 150 : 172;
  const span = rows === 2 ? gap : Math.min(56, width - minW * 2);
  const w = Math.min(maxW, Math.floor((width - span * (perRow - 1)) / perRow));
  const h = Math.min(Math.round(w * 0.56) + 66, Math.floor((available - (rows - 1) * lane) / rows));
  const halfX = (w * perRow + (perRow - 1) * span) / 2;
  const gutter = Math.min(52, available - h * 2);
  const halfY = rows === 2 ? h + gutter / 2 : h / 2;
  return { capacity, pager, w, h, halfX, halfY, slots(n) {
    const split = rows === 2 ? Math.ceil(n / 2) : n;
    return Array.from({ length: n }, (_, i) => {
      const top = i < split, rowSize = top ? split : n - split;
      const x = ((top ? i : i - split) - ((rows === 1 ? perRow : rowSize) - 1) / 2) * (w + span);
      const y = rows === 2 ? (top ? -1 : 1) * (h + gutter) / 2 : 0;
      return { x, y };
    });
  } };
}
