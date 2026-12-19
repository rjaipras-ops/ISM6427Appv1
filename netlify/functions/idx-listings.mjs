// GET /api/idx/listings — compact index of every active listing (map, cards, filters).
// Gzip-compressed, with an ETag so browsers re-download only after a sync changes it.
// GET /api/idx/listings-v2 — the same, about 22% smaller (what the site loads): columns that repeat a few values
// (city, ZIP, office name, home type...) are sent once in `dicts` and the rows hold their numbers, and it is
// brotli-compressed when the browser accepts it. /api/idx/listings stays as it is for older pages and the record check.
import { gzipSync, brotliCompressSync, constants as Z } from "node:zlib";
import { getIndex, getState } from "../lib/store.mjs";
import { runSync } from "../lib/sync.mjs";
import { idxConfig } from "../lib/config.mjs";
import { INDEX_FIELDS, INDEX_FLAGS } from "../lib/index-format.mjs";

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
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ETag: etag } });

  // Index left over from a different mode (e.g. samples from before the feed key was added):
  // don't show it; the first live sync replaces it within a few minutes.
  const current = state.mode === (cfg.mock ? "mock" : "live");
  const accept = req.headers.get("accept-encoding") || "";
  const gzipOk = /\bgzip\b/.test(accept), brOk = /\bbr\b/.test(accept);
  const v2 = new URL(req.url).pathname.endsWith("-v2");
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache", ETag: etag,
    // Netlify's CDN keeps a copy for a few minutes, so most visitors never start this function.
    "Netlify-CDN-Cache-Control": "public, durable, s-maxage=300, stale-while-revalidate=600", Vary: "Accept-Encoding" };
  if (bodyMemo?.etag !== etag) {
    const index = current ? await getIndex() : {};
    bodyMemo = { etag, head: {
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
  if (v2) {
    if (!m.v2) {
      const body = Buffer.from(JSON.stringify({ ...m.head, ...dictEncode(m.head.fields, m.rows) }));
      m.v2 = { json: body };
    }
    if (brOk) {
      m.v2.br ||= brotliCompressSync(m.v2.json, { params: { [Z.BROTLI_PARAM_QUALITY]: 5, [Z.BROTLI_PARAM_SIZE_HINT]: m.v2.json.length } });
      return new Response(stream(m.v2.br), { headers: { ...headers, "Content-Encoding": "br" } });
    }
    if (gzipOk) { m.v2.gz ||= gzipSync(m.v2.json); return new Response(stream(m.v2.gz), { headers: { ...headers, "Content-Encoding": "gzip" } }); }
    return new Response(stream(m.v2.json), { headers });
  }
  if (!m.v1) m.v1 = { json: Buffer.from(JSON.stringify({ ...m.head, rows: m.rows })) };
  if (gzipOk) { m.v1.gz ||= gzipSync(m.v1.json); return new Response(stream(m.v1.gz), { headers: { ...headers, "Content-Encoding": "gzip" } }); }
  return new Response(stream(m.v1.json), { headers });
};

export const config = { path: ["/api/idx/listings", "/api/idx/listings-v2"] };
