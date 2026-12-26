// GET /api/idx/listings — compact index of every active listing (map, cards, filters).
// Gzip-compressed, with an ETag so browsers re-download only after a sync changes it.
// GET /api/idx/listings-v2 — the same, about 22% smaller (pages opened before v3 load it): columns that repeat a few values
// (city, ZIP, office name, home type...) are sent once in `dicts` and the rows hold their numbers, and it is
// brotli-compressed when the browser accepts it. /api/idx/listings stays as it is for older pages and the record check.
// GET /api/idx/listings-v3 — what the site loads now: v2 by column, about a quarter smaller again (lib/feed-cols.mjs).
import { gzipSync, brotliCompressSync, constants as Z } from "node:zlib";
import { getIndex, getState } from "../lib/store.mjs";
import { runSync } from "../lib/sync.mjs";
import { idxConfig } from "../lib/config.mjs";
import { INDEX_FIELDS, INDEX_FLAGS } from "../lib/index-format.mjs";
import { colsEncode } from "../lib/feed-cols.mjs";
import { searchRemarks, searchRemarksAny } from "../lib/remarks.mjs";
import { savedOpenHouses } from "../lib/openhouses.mjs";
import { mortgageRate } from "../lib/rates.mjs";
import { loadFlood } from "../lib/flood.mjs";
import { loadPlaces, compact } from "../lib/places.mjs";
import { loadLastSale } from "../lib/lastsale.mjs";
import { loadSchools, compactGrades } from "../lib/schools.mjs";
import { decodeIndex } from "../../js/decode.js";
import { defaults, fromQuery, matches, setCities, sortListings, starterQuery, setPhraseKeys, PHRASE_FILTERS, MOTIVATED_PHRASES, setSchoolGrades, applyFlood, applyPlaces, applySales } from "../../js/filters.js";

const PHOTO_PREFIX = "https://cdn.photos.sparkplatform.com/";
const PHOTO_COL = INDEX_FIELDS.indexOf("primaryPhotoUrl");
// Stream large bodies: buffered function responses are capped at 6 MB.
const stream = (buf) => new ReadableStream({ start(c) { for (let i = 0; i < buf.length; i += 1 << 20) c.enqueue(buf.subarray(i, i + (1 << 20))); c.close(); } });

let bodyMemo = null; // { etag, v1, v2 } for the current sync version (reused while this instance is warm)

/** Columns where every value is text (or empty) and few values repeat: sent once each, rows hold their position. */
export function dictEncode(fields, rows) {
  const nf = fields.length, n = rows.length, dicts = {};
  // A row saved before a field was added is shorter: its flags are still the last value. Pad it first.
  rows = rows.map((r) => (r.length < nf ? [...r.slice(0, -1), ...Array(nf - r.length).fill(null), r[r.length - 1]] : r));
  const cols = [];
  for (let i = 0; i < nf - 1; i++) {
    const seen = new Map(); let strings = 0, other = false;
    for (const r of rows) {
      const v = r[i];
      if (typeof v === "string") { strings++; if (!seen.has(v)) seen.set(v, seen.size); } else if (v != null) { other = true; break; }
    }
    if (!other && strings > n / 10 && seen.size < strings / 4) { dicts[i] = [...seen.keys()]; cols.push([i, seen]); }
  }
  return { dicts, rows: rows.map((r) => { const o = r.slice(); for (const [i, m] of cols) if (typeof o[i] === "string") o[i] = m.get(o[i]); return o; }) };
}

// GET /api/idx/starter — the first homes of the default search (about 120, ~10 KB), so the page shows homes at once
// while the full file loads behind it; ?id=<ListingId> adds that home, so a listing page opened from a link shows
// without waiting. Same format as listings-v2, with `starter: true` and `total` (the full count).
const STARTER_N = 120;
const COL = (n) => INDEX_FIELDS.indexOf(n);
export function starterRows(rows, { reviewed = new Set(), id = null, n = STARTER_N } = {}) {
  const st = COL("demo.StandardStatus"), dom = COL("demo.DaysOnMarket"), pt = COL("PropertyType"), pr = COL("ListPrice"), idc = COL("ListingId");
  const noPin = 1 << INDEX_FLAGS.indexOf("NoPin"), off = 1 << INDEX_FLAGS.indexOf("CommentsOff");
  // The default search: active and under-contract homes; the same order as the site's "Recommended" sort
  // (js/filters.js sortListings): reviewed first, listed in the last 30 days, homes before land, then newest listing
  // first. Rows the site drops as rentals or typos (js/store.js decodeIndex: homes under $10,000, land under $5,000)
  // are skipped so they don't take places in the file.
  const rank = (r) => (reviewed.has(r[idc]) && !(r[r.length - 1] & off) ? 0 : 4) + (r[dom] > 30 ? 2 : 0) + (r[pt] === "Land" ? 1 : 0);
  const priced = (r) => Number(r[pr]) >= (r[pt] === "Land" ? 5000 : 10000);
  const first = rows.filter((r) => (r[st] === "Active" || r[st] === "Active Under Contract") && !(r[r.length - 1] & noPin) && priced(r))
    .map((r) => [rank(r), String(r[idc]), r]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0)).slice(0, n).map((x) => x[2]);
  const home = id ? rows.find((r) => r[idc] === id) : null;
  return home && !first.includes(home) ? [home, ...first] : first;
}

// GET /api/idx/starter?q=Boca%20Raton&types=Condo — the first homes of a search that is in the page's address (an ad
// link, a shared or saved search), with the exact count (`matched`), so it doesn't wait for the full 4 MB file. The
// same matching and sorting rules as the page (js/filters.js); `filters` repeats the search it answered. Returns null
// for a search that needs data this function doesn't have (commute, area prices, optional features...).
let phraseMemo = { etag: null, sets: {} };
export async function filteredStarter(m, search, { rate = mortgageRate, n = STARTER_N } = {}) {
  const f = fromQuery(search), filters = starterQuery(f);
  if (!filters) return null;
  const summaries = {};
  const listings = (m.listings ||= decodeIndex({ fields: m.head.fields, flags: m.head.flags, rows: m.rows, openHouses: m.openHouses }));
  const rowOf = (m.rowOf ||= new Map(m.rows.map((r) => [r[COL("ListingId")], r])));
  for (const l of listings) if (m.reviewed?.has(l.ListingId) && !l.CommentsOff) summaries[l.ListingId] = { count: 1, avg: 0 };
  // The page estimates payments with this week's average rate unless the visitor picked one.
  if (f.payMax != null && f.payRate == null) {
    f.payRate = (await rate().catch(() => null))?.rate30 || null;
    if (!f.payRate) return null; // the count would differ from the page's
  }
  // Facts the page loads as files of their own: the same data, put on the homes the same way. None yet: the page
  // waits for the full file and says what's missing.
  const put = async (name, load, apply) => {
    const data = await load().catch(() => null);
    if (!data || !Object.keys(data).length) return false;
    if ((m.facts ||= {})[name] !== data) { apply(listings, data); m.facts[name] = data; }
    return true;
  };
  if ((f.noFloodZone || f.payMax != null) && !(await put("flood", async () => (await loadFlood()).zones, applyFlood))) return null;
  if ((f.parkMax != null || f.awayBusy) && !(await put("places", async () => (await loadPlaces()).near, (ls, near) => applyPlaces(ls, compact({ near }))))) return null;
  if ((f.soldFrom != null || f.soldTo != null) && !(await put("sales", async () => (await loadLastSale()).sales, applySales))) return null;
  if (f.schoolGrade) {
    const { grades } = compactGrades(await loadSchools());
    if (!Object.keys(grades || {}).length) return null;
    setSchoolGrades(grades);
  }
  for (const [name, set] of Object.entries(PHRASE_FILTERS)) {
    if (!f[name]) continue;
    if (phraseMemo.etag !== m.etag) phraseMemo = { etag: m.etag, sets: {} };
    if (!phraseMemo.sets[name]) {
      const found = await searchRemarksAny(set.yes, set.no);
      if (!found.searched) return null; // descriptions not available
      phraseMemo.sets[name] = new Set(found.keys);
    }
    setPhraseKeys(name, phraseMemo.sets[name]);
  }
  const kw = f.keyword ? await searchRemarks(f.keyword) : null, mo = f.motivated ? await searchRemarksAny(MOTIVATED_PHRASES) : null;
  if (kw?.searched === 0 || mo?.searched === 0) return null;
  const kwKeys = kw && new Set(kw.keys), mk = mo && new Set(mo.keys);
  setCities(listings);
  const found = sortListings(listings.filter((l) => matches(l, f, summaries[l.ListingId], kwKeys, mk)), f.sort, summaries);
  return { filters, matched: found.length, rows: found.slice(0, n).map((l) => rowOf.get(l.ListingId)) };
}
/** The filters in an address that differ from the default search (tracking parameters and unknown names ignored). */
const fromSearch = (search) => { const d = defaults(), f = fromQuery(search); return Object.fromEntries(Object.entries(f).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(d[k]))); };
const reviewedIds = async () => {
  try {
    const [{ reviewsNow, isPublic }, { listingsOf }] = await Promise.all([import("../lib/reviews.mjs"), import("../lib/visibility.mjs")]);
    const { rows, homes, off } = await reviewsNow();
    // (Reviews follow the home: also ones written on an earlier listing of it, or from "Look up a home".)
    return new Set(rows.filter((r) => isPublic(r, homes, off)).flatMap((r) => [r.listingId, ...listingsOf(r, homes)]));
  } catch { return new Set(); }
};

export default async (req) => {
  const cfg = idxConfig();
  // Before the feed is live, the public site shows no listings at all ("pending").
  if (cfg.mock && !cfg.sampleData) {
    return Response.json({ mode: "pending", lastSyncTimestamp: null, version: 0, count: 0, fields: [...INDEX_FIELDS, "_flags"], flags: INDEX_FLAGS, rows: [] },
      { headers: { "Cache-Control": "no-cache" } });
  }
  let state = await getState();
  // Test mode builds its sample index instantly on first request.
  if (cfg.mock && (state.mode !== "mock" || !state.lastSyncTimestamp)) state = (await runSync({ force: true, reason: "first request" })).state;

  const etag = `"${state.mode}-${state.version || 0}"`;
  if (req.headers.get("if-none-match") === etag && !new URL(req.url).pathname.endsWith("/starter")) return new Response(null, { status: 304, headers: { ETag: etag } });

  // Index left over from a different mode (e.g. samples from before the feed key was added):
  // don't show it; the first live sync replaces it within a few minutes.
  const current = state.mode === (cfg.mock ? "mock" : "live");
  const accept = req.headers.get("accept-encoding") || "";
  const gzipOk = /\bgzip\b/.test(accept), brOk = /\bbr\b/.test(accept);
  const url = new URL(req.url);
  const v = url.pathname.match(/-(v[23])$/)?.[1], starter = url.pathname.endsWith("/starter");
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache", ETag: etag,
    // Netlify's CDN keeps a copy for a few minutes, so most visitors never start this function.
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=300, stale-while-revalidate=600", Vary: "Accept-Encoding" };
  if (bodyMemo?.etag !== etag) {
    const [index, openHouses] = current ? await Promise.all([getIndex(), savedOpenHouses()]) : [{}, {}];
    bodyMemo = { etag, openHouses, head: {
      mode: cfg.mock ? "mock" : "live",
      lastSyncTimestamp: current ? state.lastSyncTimestamp : null,
      version: state.version || 0,
      count: Object.keys(index).length,
      fields: [...INDEX_FIELDS, "_flags"],
      flags: INDEX_FLAGS,
      // Photo URLs share a long prefix; send "~" instead (js/store.js expands it).
      photoPrefix: PHOTO_PREFIX,
    }, rows: Object.values(index).map((r) => {
      const i = PHOTO_COL;
      return typeof r[i] === "string" && r[i].startsWith(PHOTO_PREFIX) ? [...r.slice(0, i), "~" + r[i].slice(PHOTO_PREFIX.length), ...r.slice(i + 1)] : r;
    }) };
  }
  const m = bodyMemo;
  if (starter) {
    const id = (url.searchParams.get("id") || "").replace(/[^\w-]/g, "").slice(0, 40) || null;
    m.reviewed ||= await reviewedIds();
    let extra = {}, rows;
    const asked = id ? "" : url.search.slice(1);
    if (asked && Object.keys(fromSearch(asked)).length) {
      const r = await filteredStarter(m, asked).catch((e) => { console.warn("[starter]", e.message); return null; });
      if (!r) return new Response(null, { status: 204, headers }); // the page then waits for the full file, as for any search
      ({ rows, ...extra } = r);
    } else rows = starterRows(m.rows, { reviewed: m.reviewed, id });
    const body = Buffer.from(JSON.stringify({ ...m.head, starter: true, total: m.head.count, count: rows.length, openHouses: Object.fromEntries(rows.map((r) => [r[COL("ListingId")], m.openHouses[r[COL("ListingId")]]]).filter((x) => x[1])), ...extra, ...dictEncode(m.head.fields, rows) }));
    // An older copy (up to 6 hours, like the copy a returning visitor's browser keeps) is sent at once while a new one
    // is made: ad clicks can be an hour apart, and the full, current file replaces these homes seconds later.
    headers["Netlify-CDN-Cache-Control"] = "public, durable, s-maxage=300, stale-while-revalidate=21600";
    return new Response(brOk ? brotliCompressSync(body) : gzipOk ? gzipSync(body) : body,
      { headers: { ...headers, ...(brOk ? { "Content-Encoding": "br" } : gzipOk ? { "Content-Encoding": "gzip" } : {}) } });
  }
  if (v) {
    if (!m[v]) {
      const { dicts, rows } = dictEncode(m.head.fields, m.rows);
      m[v] = { json: Buffer.from(JSON.stringify({ ...m.head, openHouses: m.openHouses, dicts, ...(v === "v3" ? colsEncode(m.head.fields, rows) : { rows }) })) };
    }
    const b = m[v];
    if (brOk) {
      b.br ||= brotliCompressSync(b.json, { params: { [Z.BROTLI_PARAM_QUALITY]: 5, [Z.BROTLI_PARAM_SIZE_HINT]: b.json.length } });
      return new Response(stream(b.br), { headers: { ...headers, "Content-Encoding": "br" } });
    }
    if (gzipOk) { b.gz ||= gzipSync(b.json); return new Response(stream(b.gz), { headers: { ...headers, "Content-Encoding": "gzip" } }); }
    return new Response(stream(b.json), { headers });
  }
  if (!m.v1) m.v1 = { json: Buffer.from(JSON.stringify({ ...m.head, rows: m.rows })) };
  if (gzipOk) { m.v1.gz ||= gzipSync(m.v1.json); return new Response(stream(m.v1.gz), { headers: { ...headers, "Content-Encoding": "gzip" } }); }
  return new Response(stream(m.v1.json), { headers });
};

// One of the two limits per visitor (tests/rate-limits.test.mjs): Netlify allows 2 for the whole site on the smaller plans.
export const config = { path: ["/api/idx/listings", "/api/idx/listings-v2", "/api/idx/listings-v3", "/api/idx/starter"], rateLimit: { windowLimit: 60, windowSize: 180, aggregateBy: ["ip", "domain"] } };
