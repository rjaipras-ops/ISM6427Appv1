// Turns the compact listings file (/api/idx/listings-v3, -v2, /api/idx/starter) into listing objects. Used by the page
// (js/store.js) and by the server when it applies an ad link's filters (netlify/functions/idx-listings.mjs), so both
// start from exactly the same homes.
import { marketDays } from "./listing-age.js";
import { checkLot } from "./lotsize.js";
import { addressOf } from "./place.js";
import { openHouseFrom } from "./openhouse.js";

const MIN_HOME_PRICE = 10000;
const MIN_LAND_PRICE = 5000; // South Florida land under $5,000 is a lease or a typo ("$1,500 for 2 acres in Miami")

// Rebuilds listing objects from the compact column format sent by /api/idx/listings.
// Same check as the server (netlify/lib/normalize.mjs fixCoords), for listings synced before it existed.
function fixCoords(lat, lng) {
  const ok = (a, b) => a >= 24.3 && a <= 31.1 && b >= -87.7 && b <= -79.7; // Florida
  for (const [a, b] of [[lat, lng], [lat, -lng], [-lat, lng], [-lat, -lng], [lng, lat], [lng, -lat], [-lng, lat], [-lng, -lat]]) if (ok(a, b)) return [a, b];
  return null;
}

/** Builds `row => listing` for these field and flag names (names only ever come from the site's own index). */
function rowDecoder(fields, flags, fi) {
  const top = [], demo = [];
  const name = (n) => (/^[A-Za-z_$][\w$]*$/.test(n) ? n : null);
  fields.forEach((f, i) => {
    if (i === fi) return;
    const [a, b] = f.split(".");
    if (b ? !name(b) : !name(a)) return;
    (b ? demo : top).push(`${b || a}: r[${i}]`);
  });
  flags.forEach((f, bit) => {
    const [a, b] = f.split(".");
    if (b ? !name(b) : !name(a)) return;
    (b ? demo : top).push(`${b || a}: (r[${fi}] & ${2 ** bit}) !== 0`);
  });
  // eslint-disable-next-line no-new-func
  return new Function("r", `return { ${top.join(", ")}${top.length ? ", " : ""}demo: { ${demo.join(", ")} } };`);
}

/** listings-v3 (netlify/lib/feed-cols.mjs): the file by column, back into rows. */
export function colsToRows({ cols, enc = {} }) {
  const p2 = (n) => (n < 10 ? "0" + n : "" + n), out = cols.slice();
  const day = new Map(); // (the date part of an ID, worked out once a day)
  const idText = (sec, micros) => {
    const d = Math.floor(sec / 86400), t = sec - d * 86400;
    let s = day.get(d);
    if (!s) day.set(d, (s = new Date(d * 864e5).toISOString().slice(0, 10).replace(/-/g, "")));
    return s + p2(Math.floor(t / 3600)) + p2(Math.floor(t / 60) % 60) + p2(t % 60) + String(micros).padStart(6, "0") + "000000";
  };
  let secs = [];
  for (const [k, [how, a, b]] of Object.entries(enc).sort((x, y) => (y[1][0] === "id") - (x[1][0] === "id"))) {
    const c = cols[k];
    if (how === "id") { let t = 0; secs = c.s.map((d) => (t += d)); out[k] = secs.map((s, i) => idText(s, c.u[i])); }
    else if (how === "photo") {
      const parts = b.map((x) => x.split("#"));
      out[k] = c.k.map((n, i) => (n < 0 ? null : parts[n][0] + idText(secs[i] + c.s[i], c.u[i]) + parts[n][1]));
    } else if (how === "same") out[k] = c.map((v, i) => (v === -1 ? cols[a][i] : v));
    else if (how === "given") {
      const first = new Map(), by = cols[a];
      out[k] = c.map((v, i) => { if (!first.has(by[i])) first.set(by[i], v); return v === -1 ? first.get(by[i]) : v; });
    } else if (how === "min") out[k] = c.map((v) => (v == null ? null : new Date((v + a) * 6e4).toISOString().slice(0, 19) + "Z"));
  }
  const n = out.length;
  return Array.from({ length: n ? out[n - 1].length : 0 }, (_, i) => { const r = new Array(n); for (let j = 0; j < n; j++) r[j] = out[j][i]; return r; });
}

export function decodeIndex(data) {
  if (data.cols) data.rows = colsToRows(data);
  // listings-v2: repeated text (city, office, home type...) comes once in `dicts`; the rows hold its position.
  if (data.dicts) for (const [k, vals] of Object.entries(data.dicts)) {
    const c = Number(k);
    for (const r of data.rows) if (typeof r[c] === "number") r[c] = vals[r[c]];
  }
  const fi = data.fields.indexOf("_flags");
  const pi = data.fields.indexOf("primaryPhotoUrl");
  if (data.photoPrefix && pi >= 0) for (const r of data.rows) if (typeof r[pi] === "string" && r[pi][0] === "~") r[pi] = data.photoPrefix + r[pi].slice(1);
  // One function that builds a home from a row with every field in its place ("demo.X" goes in l.demo), made
  // once from the field names: a fixed object shape is several times faster than filling fields in a loop.
  const nf = data.fields.length;
  let make;
  try { make = rowDecoder(data.fields, data.flags, fi); } catch { // a security policy that blocks new Function: plain loop
    make = (r) => {
      const l = { demo: {} };
      data.fields.forEach((f, i) => { if (i === fi) return; const [a, b] = f.split("."); if (b) l.demo[b] = r[i]; else l[a] = r[i]; });
      data.flags.forEach((f, bit) => { const [a, b] = f.split("."); const v = (r[fi] & 2 ** bit) !== 0; if (b) l.demo[b] = v; else l[a] = v; });
      return l;
    };
  }
  return data.rows.map((row) => {
    // A row saved before a field was added is shorter: its flags are still the last value.
    if (row.length < nf) row = [...row.slice(0, -1), ...Array(nf - row.length).fill(null), row[row.length - 1]];
    const l = make(row);
    l.demo.DaysOnMarket = marketDays(l);
    l.Source = "mls";
    l.ListingKey = l.ListingId;
    l.StateOrProvince = "FL";
    l.UnparsedAddress = addressOf(l);
    l.PricePerSqFt = l.LivingArea ? Math.round(l.ListPrice / l.LivingArea) : 0;
    l.demo.OpenHouse = data.openHouses?.[l.ListingId] ? openHouseFrom(data.openHouses[l.ListingId], l.County) : null;
    // Unknown beds/baths are null (a multi-family "0 beds" or any home's "0 baths" means missing).
    if (l.PropertyType === "Land") { l.BedroomsTotal = null; l.BathroomsTotalInteger = null; }
    else {
      if (l.PropertyType === "Multi-Family" && !l.BedroomsTotal) l.BedroomsTotal = null;
      if (!l.BathroomsTotalInteger) l.BathroomsTotalInteger = null;
    }
    l.demo.PublicRemarks = null; // loaded with the listing details
    checkLot(l); // square feet typed as acres: hide the impossible lot size
    const c = fixCoords(Number(l.Latitude), Number(l.Longitude));
    if (!c) return null;
    [l.Latitude, l.Longitude] = c;
    // A "home for sale" under $10,000 is almost always a rental entered as a sale; land under $5,000
    // is a lease or a typo. A $0 price is missing data.
    if (!(l.ListPrice > 0) || l.ListPrice < (l.PropertyType === "Land" ? MIN_LAND_PRICE : MIN_HOME_PRICE)) return null;
    return l;
  }).filter(Boolean);
}
