// The description on a listing's server-made page (/homes/…): one small MLS request the first time, then the saved copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "about-"));
process.env.SPARK_API_BEARER_TOKEN = "x"; process.env.SPARK_API_BASE_URL = "http://mls.test/Reso/OData";
const { fetchRemarks } = await import("../netlify/lib/detail.mjs");
const { setJSON, getJSON } = await import("../netlify/lib/store.mjs");

const at = "2026-12-20T10:00:00Z";
let asked = [], reply = {};
globalThis.fetch = async (url) => { asked.push(String(url)); return reply.fail ? new Response("busy", { status: 500 }) : Response.json({ StandardStatus: "Active", ModificationTimestamp: "2026-12-20T10:00:00.000Z", ...reply }); };

test("asks the MLS once, for the text only, then uses the saved copy until the listing changes", async () => {
  reply = { PublicRemarks: " Corner lot. " };
  assert.equal(await fetchRemarks("k1", at), "Corner lot."); assert.equal(asked.length, 1);
  assert.doesNotMatch(asked[0], /Media/);
  assert.equal(await fetchRemarks("k1", at), "Corner lot."); assert.equal(asked.length, 1);
  reply = { PublicRemarks: "Price cut.", ModificationTimestamp: "2026-12-21T10:00:00Z" };
  assert.equal(await fetchRemarks("k1", "2026-12-21T10:00:00Z"), "Price cut."); assert.equal(asked.length, 2);
  assert.equal(await fetchRemarks("k1", at), "Price cut."); assert.equal(asked.length, 2); // saved copy newer than the index
});

test("an opened home needs no request; no description is remembered too", async () => {
  asked = []; await setJSON("listing/k2", { listing: { ModificationTimestamp: at, demo: { PublicRemarks: "Opened." } } });
  assert.equal(await fetchRemarks("k2", at), "Opened."); assert.equal(asked.length, 0);
  reply = { PublicRemarks: null };
  assert.equal(await fetchRemarks("k3", at), ""); assert.equal(await fetchRemarks("k3", at), ""); assert.equal(asked.length, 1);
});

test("nothing is shown for a home that left the market or whose seller opted out", async () => {
  reply = { PublicRemarks: "Hidden", InternetEntireListingDisplayYN: false }; assert.equal(await fetchRemarks("k4", at), null);
  reply = { PublicRemarks: "Hidden", StandardStatus: "Closed" }; assert.equal(await fetchRemarks("k5", at), null);
  assert.equal(await getJSON("about/k4"), null);
});

test("after an MLS error the page goes out without it, and the MLS is left alone for a while", async () => {
  asked = []; reply = { fail: true }; assert.equal(await fetchRemarks("k6", at), null);
  const n = asked.length; reply = { PublicRemarks: "Later" }; assert.equal(await fetchRemarks("k7", at), null); assert.equal(asked.length, n);
});

test("no other site can show iToured in a frame: plain files and pages made by functions", async () => {
  const { PAGE_HEADERS } = await import("../netlify/lib/page-headers.mjs");
  assert.equal(PAGE_HEADERS["Content-Security-Policy"], "frame-ancestors 'self'");
  for (const f of ["seo-listing", "seo-city", "seo-reviews"]) assert.match(readFileSync(`netlify/functions/${f}.mjs`, "utf8"), /\.\.\.PAGE_HEADERS/);
  assert.match(readFileSync("netlify.toml", "utf8"), /frame-ancestors 'self'/);
});
