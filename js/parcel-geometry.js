// County rings are WGS84 [longitude,latitude]. Work in a local tangent plane in feet,
// using ellipsoidal scale at the center of this parcel, not Web Mercator distances.
export function plane(rings) {
  if (!Array.isArray(rings) || !rings.length || rings.length > 128) return null;
  let w = 180, e = -180, s = 90, n = -90, count = 0;
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 4 || (count += ring.length) > 6000) return null;
    for (const pt of ring) {
      if (!Array.isArray(pt)) return null;
      const [x, y] = pt;
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < -88 || x > -79 || y < 24 || y > 31.2) return null;
      w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
    }
    if (ring[0][0] !== ring[ring.length-1][0] || ring[0][1] !== ring[ring.length-1][1]) return null;
  }
  if (w >= e || s >= n || e-w > .5 || n-s > .5) return null;
  const rad = Math.PI / 180, lat = (s+n)/2 * rad, a = 6378137 / .3048 * rad;
  const k = 1 - .00669438 * Math.sin(lat) ** 2;
  const dx = a * Math.cos(lat) / Math.sqrt(k), dy = a * (1 - .00669438) / k ** 1.5;
  return { box: [w,s,e,n], project: ([x,y]) => [(x-w)*dx,(y-s)*dy], unproject: ([x,y]) => [x/dx+w,y/dy+s] };
}

// A rotated enclosure avoids overstating the size of diagonally oriented lots.
// These are spans, never frontage, side lengths or an assumption of a rectangle.
export function spans(points) {
  const sorted = [...points].sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  function half(pts) {
    const h = [];
    for (const p of pts) {
      while (h.length > 1) {
        const a = h[h.length-2], b = h[h.length-1];
        if ((b[0]-a[0])*(p[1]-a[1]) > (b[1]-a[1])*(p[0]-a[0])) break;
        h.pop();
      }
      h.push(p);
    }
    h.pop();
    return h;
  }
  const hull = half(sorted).concat(half(sorted.reverse()));
  let best = Infinity, dims = null;
  for (let i = 0; i < hull.length; i++) {
    const [x,y] = hull[i], [u,v] = hull[(i+1)%hull.length];
    const len = Math.hypot(u-x,v-y);
    if (!len) continue;
    const cos = (u-x)/len, sin = (v-y)/len;
    let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
    for (const [px,py] of hull) {
      const d = px*cos+py*sin, f = py*cos-px*sin;
      l = Math.min(l,d); r = Math.max(r,d); b = Math.min(b,f); t = Math.max(t,f);
    }
    const area = (r-l)*(t-b);
    if (area < best && area > 0) {
      best = area;
      dims = [r-l,t-b].map(Math.round).sort((a,b) => b-a);
    }
  }
  return dims?.[1] > 0 ? dims : null;
}
