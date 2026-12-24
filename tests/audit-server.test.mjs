// The Dec 23 2026 audit, server side: nothing is lost when two people save at once, the daily MLS check never removes
// homes it simply hasn't seen yet, hidden addresses stay hidden, and tour requests don't get lost or kept for ever.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getStore } from "@netlify/blobs";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit-"));
process.env.SPARK_API_BEARER_TOKEN = "x"; process.env.SPARK_API_BASE_URL = "http://mls.test/Reso/OData";
process.env.LEAD_MAX = "3";
const S = await import("../netlify/lib/store.mjs");
const R = await import("../netlify/lib/reviews.mjs");
const { saveSettings } = await import("../netlify/lib/moderation.mjs");
const { saveTours, getTours } = await import("../netlify/lib/journal.mjs");
const { updateSaved, getSavedIds } = await import("../netlify/lib/saved.mjs");
const L = await import("../netlify/lib/leads.mjs");
const { getParcel, MATCH_VERSION } = await import("../netlify/lib/detail.mjs");
const { runSync } = await import("../netlify/lib/sync.mjs");
const { INDEX_FIELDS, INDEX_FLAGS, INDEX_SCHEMA } = await import("../netlify/lib/index-format.mjs");
const reviewsFn = (await import("../netlify/functions/reviews.mjs")).default;

const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
const input = (id, o = {}) => ({ listingId: id, address: `${id} Main St, Miami, FL 33101`, postalCode: "33101", tourDate: ago(86400).slice(0, 10),
  tourType: "open_house", ratings: { overall: 4 }, title: "A good solid home here", certified: true, ...o });
const user = (id) => ({ id, displayName: id });
const row = (o = {}, flags = []) => { const r = Array(INDEX_FIELDS.length + 1).fill(null); for (const [k, v] of Object.entries(o)) r[INDEX_FIELDS.indexOf(k)] = v; r[INDEX_FIELDS.length] = flags.reduce((n, f) => n | (1 << INDEX_FLAGS.indexOf(f)), 0); return r; };

/** These listings are for sale, by sellers who allow reviews. */
const forSale = async (...ids) => { await S.setIndex(Object.fromEntries(ids.map((id) => [id, row({ StreetAddress: `${id} Main St`, City: "Miami", PostalCode: "33101" })]))); await S.setState({ mode: "live", version: ((await S.getState()).version || 0) + 1 }); };

test("saved at the same moment: every review, vote, note and saved home is kept", async () => {
  await forSale(...Array.from({ length: 12 }, (_, i) => String(i + 1)), "77");
  const done = await Promise.all(Array.from({ length: 12 }, (_, i) => R.createReview(input(String(i + 1)), user(`u${i}`))));
  assert.equal(done.filter((d) => d.review).length, 12);
  assert.equal((await R.allReviews()).length, 12);
  const id = done[0].review.id;
  await Promise.all(["a", "b", "c"].map((u) => R.markHelpful(id, user(u))));
  assert.equal((await R.allReviews()).find((r) => r.id === id).helpful, 3);
  // The same person pressing Post twice still gets one review.
  const twice = await Promise.all([R.createReview(input("77"), user("z")), R.createReview(input("77"), user("z"))]);
  assert.deepEqual(twice.map((t) => !!t.review).sort(), [false, true]);
  await Promise.all(["x1", "x2", "x3"].map((i) => saveTours("j", [{ id: i, address: "a", at: Date.now(), note: i }])));
  assert.equal((await getTours("j")).length, 3);
  await Promise.all(["A", "B", "C"].map((i) => updateSaved("s", { add: [i] })));
  assert.equal((await getSavedIds("s")).length, 3);
});

test("the same with Netlify's own storage library, from separate functions", async () => {
  // A stand-in for the storage service: like the real one, every entry has a version tag and the check and the save are
  // one step. (Netlify's own local server sends no tags when reading, so it can't be used for this.)
  const files = new Map();
  let n = 0, tags = true, refused = 0;
  const server = createServer(async (req, res) => {
    const key = decodeURIComponent(new URL(req.url, "http://x").pathname.split("/").slice(3).join("/")), have = files.get(key);
    if (req.method === "GET") { res.writeHead(have ? 200 : 404, have && tags ? { etag: have.tag } : {}); res.end(have?.text); return; }
    if (req.method === "DELETE") { files.delete(key); res.writeHead(204).end(); return; }
    let text = ""; for await (const c of req) text += c;
    const now = files.get(key);
    if ((req.headers["if-none-match"] === "*" && now) || (req.headers["if-match"] && req.headers["if-match"] !== now?.tag)) { refused++; res.writeHead(412).end(); return; }
    const tag = `"v${++n}"`;
    files.set(key, { text, tag }); res.writeHead(200, { etag: tag }).end();
  });
  await new Promise((r) => server.listen(0, r));
  const s = (fetch) => getStore({ name: "idx", token: "t", siteID: "site", edgeURL: `http://localhost:${server.address().port}`, fetch });
  const src = readFileSync(new URL("../netlify/lib/store.mjs", import.meta.url), "utf8"); // the very code used on Netlify
  const netlify = new Function("s", `return { ${src.slice(src.indexOf("get: (k) => s()"), src.indexOf("        };\n      }\n      const dir"))} }`), b = netlify(s);
  // The library calls a server error a success (no version tag comes back): the visitor mustn't be told "posted".
  const failing = netlify(() => ({ setJSON: async () => ({ modified: true, etag: "" }), get: async () => ["old"], getWithMetadata: async () => ({ data: ["old"], etag: "e" }) }));
  await assert.rejects(S.changeOnce(failing, "reviews/all", (rows) => [...rows, "new"]), /Couldn't save/);
  try {
    const add = (i) => S.changeOnce(b, "reviews/all", (rows) => [...(rows || []), i]);
    await Promise.all([0, 1, 2, 3, 4, 5].map(add));
    assert.deepEqual((await b.get("reviews/all")).sort(), [0, 1, 2, 3, 4, 5]);
    assert.ok(refused > 0); // they really did run into each other
    await S.changeOnce(b, "none", () => undefined); // nothing to change: nothing is written
    assert.equal(files.has("none"), false);
    tags = false; // answers without version tags: they take turns, and still nothing is lost
    await Promise.all([6, 7, 8].map(add));
    assert.equal((await b.get("reviews/all")).length, 9);
  } finally { server.closeAllConnections(); server.close(); }
});

test("a version check that never works doesn't stop anyone from saving, and is never skipped", async () => {
  const files = new Map([["k", [1]]]);
  const b = { read: async (k) => ({ value: files.get(k) ?? null, etag: files.has(k) ? "e" : null }), set: async (k, x) => { files.set(k, x); }, del: async (k) => { files.delete(k); },
    setIf: async (k, x, was) => { if (was.etag || files.has(k)) return false; files.set(k, x); return true; } };
  assert.deepEqual(await S.changeOnce(b, "k", (x) => [...x, 2]), [1, 2]);
  assert.deepEqual([...files], [["k", [1, 2]]]);
});

test("editing a review keeps the answers the form doesn't show; ones it sends still change", async () => {
  const { review } = await R.createReview(input("500", { observations: { water: { level: "some", note: "stain" } }, positives: ["Better views"], positivesNote: "sea", pros: "light" }), user("e"));
  const { review: e } = await R.editReview(review.id, input("500", { title: "Now with a new line", pros: "" }), user("e"));
  assert.deepEqual([e.title, e.observations.water.level, e.positives, e.positivesNote, e.pros], ["Now with a new line", "some", ["Better views"], "sea", ""]);
});

test("reviews of a home the seller opted out of go to nobody but their author", async () => {
  await S.setJSON("reviews/all", []);
  await forSale("600", "601");
  await R.createReview(input("600"), user("me"));
  await R.createReview(input("601"), user("me"));
  const listed = async () => (await (await reviewsFn(new Request("http://x/api/reviews"))).json()).reviews.map((r) => r.listingId);
  assert.deepEqual(await listed(), ["600", "601"]);
  await saveSettings({ reviewsDisabled: ["600 Main Street, Miami, FL 33101"] });
  assert.deepEqual(await listed(), ["601"]);
  const { offList } = R;
  assert.equal(R.visibleTo(await R.allReviews(), user("me"), {}, offList({ reviewsDisabled: ["600"] })).length, 2);
  await saveSettings({ reviewsDisabled: [] });
});

test("a hidden address: the county record saved earlier isn't given out, and is removed", async () => {
  await S.setIndex({ K9: row({}, ["AddressHidden"]), K8: row() });
  await S.setState({ mode: "live", version: 3 });
  for (const k of ["K8", "K9"]) await S.setJSON(`parcel/${k}`, { at: ago(5), v: MATCH_VERSION, status: "matched", parcel: { address: "9 SECRET ST" } });
  assert.deepEqual(await getParcel("K9"), { status: "no_match", parcel: null });
  assert.equal(await S.getJSON("parcel/K9"), null);
  assert.equal((await getParcel("K8")).status, "matched");
});

test("the daily MLS check", async (t) => {
  let pages;
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (u) => {
    if (/OpenHouse/.test(u)) return Response.json({ value: [] });
    const p = Number(new URL(u).searchParams.get("page") || 0);
    return Response.json({ value: pages[p].map((k) => ({ ListingKey: k })), ...(pages[p + 1] ? { "@odata.nextLink": `http://mls.test/Reso/OData/Property?page=${p + 1}` } : {}) });
  };
  const run = ago(100);
  const start = async (keys, o = {}) => {
    await S.setIndex(Object.fromEntries(keys.map((k) => [k, row()])));
    await S.setState({ mode: "live", phase: "reconcile", next: "http://mls.test/Reso/OData/Property?page=1", schema: INDEX_SCHEMA, runStartedAt: run, lastSyncTimestamp: ago(1200),
      lastReconcileAt: ago(9e4), openHousesAt: ago(5), streetCaps: true, version: 5, ...o });
  };
  const left = async () => Object.keys(await S.getIndex()).length;
  await t.test("goes on where it stopped, and removes the homes that are gone", async () => {
    pages = [["1", "2"], ["3"]];
    await start(["1", "2", "3", "gone"]);
    await S.setJSON("reconcile-keys", { run, keys: ["1", "2"] });
    await runSync();
    assert.deepEqual(Object.keys(await S.getIndex()), ["1", "2", "3"]);
    assert.equal(await S.getJSON("reconcile-keys"), null);
  });
  await t.test("starts over when the homes seen so far are missing or from another check", async () => {
    for (const keys of [null, ["1"], { run: ago(9e4), keys: ["1"] }]) {
      await start(["1", "2", "3"]);
      if (keys) await S.setJSON("reconcile-keys", keys); else await S.del("reconcile-keys");
      await runSync();
      assert.equal(await left(), 3);
    }
  });
  await t.test("doesn't remove hundreds of homes on one answer, only when a second check agrees", async () => {
    const all = Array.from({ length: 1200 }, (_, i) => `h${i}`);
    pages = [all.slice(0, 100)];
    await start(all, { next: null });
    await runSync();
    assert.equal(await left(), 1200);
    const st = await S.getState();
    assert.equal(st.bigDrop, 1100);
    assert.match(st.lastRun.error, /1100 of 1200/);
    await S.setState({ ...st, phase: "reconcile", next: null, runStartedAt: ago(1) });
    await runSync();
    assert.equal(await left(), 100);
    assert.equal((await S.getState()).bigDrop, null);
  });
});

test("tour requests: none hidden from the owner, none kept once off the list", async () => {
  const lead = (id, days) => ({ id, at: ago(days * 86400), status: "new", name: id, subject: "x", triage: { priority: 1, suggestion: "" } });
  await S.setJSON("leads/item/lost", lead("lost", 3)); // saved, but the list was never updated
  await S.setJSON("leads/item/expired", lead("expired", 4000));
  assert.deepEqual((await L.listLeads()).map((r) => r.id), ["lost"]);
  assert.equal(await S.getJSON("leads/item/expired"), null);
  // Sent again by Netlify: put back on the list if it isn't there.
  await S.setJSON("leads/index", []);
  await L.saveLead(lead("lost", 3), null);
  assert.equal((await S.getJSON("leads/index")).length, 1);
  await Promise.all([1, 2, 3].map((n) => L.saveLead({ id: `n${n}`, at: ago(n), name: "n", message: "", subject: "" }, null)));
  assert.deepEqual((await L.listLeads()).map((r) => r.id), ["n1", "n2", "n3"]); // LEAD_MAX is 3 here
  assert.equal(await S.getJSON("leads/item/lost"), null);
});
