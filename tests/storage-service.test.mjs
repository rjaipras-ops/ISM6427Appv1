// Saving through Netlify's own storage library and its own test server, with the answers the real service may give when
// two people save at once. Dec 23 2026: Admin > Site health said "Couldn't save" on the live site, because any answer
// but 412 counted as a broken save instead of "somebody else was first, try again".
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BlobsServer } from "@netlify/blobs/server";

let server, S, answer = null, line = Promise.resolve();
const tags = new Map(); // the test server leaves the version tag out when reading; the real service sends it
const real = globalThis.fetch;
before(async () => {
  server = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), "blobs-")), token: "t", port: 0 });
  const { port } = await server.start(), url = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, siteID: "site", token: "t", primaryRegion: "us-east-2" })).toString("base64");
  globalThis.fetch = async (u, o = {}) => {
    const put = String(o.method).toLowerCase() === "put", cond = put && (o.headers?.["if-match"] || o.headers?.["if-none-match"]);
    if (cond && answer?.refuseAll) { return new Response(null, { status: answer.refuseAll }); }
    if (cond && answer?.ignore) { o = { ...o, headers: { ...o.headers } }; delete o.headers["if-match"]; delete o.headers["if-none-match"]; }
    // (The test server checks and writes in two steps; the real one does it in one, so saves go through one by one. Its version
    // tag is the file's modified time, so two saves in the same clock tick would share one: a tick passes after each.)
    let r = await (put ? (line = line.then(async () => { const got = await real(u, o); await new Promise((f) => setTimeout(f, 12)); return got; })) : real(u, o));
    if (put && r.ok) tags.set(`${u} ${o.body}`, r.headers.get("etag"));
    if (r.ok && String(o.method).toLowerCase() === "get") {
      const text = await r.text(), h = new Headers(r.headers), tag = tags.get(`${u} ${text}`); // (the tag of what was read)
      if (tag) h.set("etag", tag);
      r = new Response(text, { status: r.status, headers: h });
    }
    if (cond && r.status === 412 && answer?.conflict) r = new Response(null, { status: answer.conflict });
    if (put && answer?.noTag && r.ok) r = new Response(null, { status: r.status });
    if (!put && answer?.weak && r.headers.get("etag")) { const h = new Headers(r.headers); h.set("etag", `W/${h.get("etag")}`); r = new Response(r.body, { status: r.status, headers: h }); }
    if (!put && answer?.noTag && r.headers.get("etag") && answer.noTag === "ever") { const h = new Headers(r.headers); h.delete("etag"); r = new Response(r.body, { status: r.status, headers: h }); }
    return r;
  };
  S = await import("../netlify/lib/store.mjs");
});
after(async () => { globalThis.fetch = real; await server.stop(); });

const kinds = {
  "as Netlify's test server does (412)": {}, "409 when two save at once": { conflict: 409 }, "saves without a tag in the answer": { noTag: true },
  "409 and no tag": { conflict: 409, noTag: true }, "weak tags": { weak: true }, "no tags ever": { noTag: "ever" },
  "conditions not supported (501 is retried by the library, 400 isn't)": { refuseAll: 400 }, "conditions forbidden": { refuseAll: 405 },
};
for (const [name, a] of Object.entries(kinds)) {
  test(`the storage check says saves are kept: ${name}`, async () => {
    answer = a;
    const c = await S.storageCheck();
    assert.deepEqual([c.kind, c.single, c.together, c.error], ["netlify-blobs", true, true, undefined], JSON.stringify(c));
    if (!a.refuseAll && a.noTag !== "ever") assert.deepEqual([c.tags, c.createsOnce, c.refusesOld], [true, true, true], JSON.stringify(c));
    assert.deepEqual(await S.listKeys("locks/"), [], "no lock left behind");
  });
}
test("a save that has to take turns never writes over one that didn't", async () => {
  // A stand-in service: `a` is refused at first although nothing changed (a busy moment), so it takes the lock; `b` saves
  // the ordinary way in the instant between a's read and a's write.
  const kept = new Map(), tag = new Map(); let n = 0, refuse = 3, other = null;
  const put = (k, v) => { kept.set(k, JSON.stringify(v)); tag.set(k, String(++n)); };
  const svc = {
    read: async (k) => {
      const was = { value: kept.has(k) ? JSON.parse(kept.get(k)) : null, etag: tag.get(k) || null };
      if (k === "x" && kept.has("locks/x") && other) { const f = other; other = null; f(); }
      return was;
    },
    set: async (k, v) => { put(k, v); }, del: async (k) => { kept.delete(k); tag.delete(k); },
    setIf: async (k, v, was) => {
      if (k === "x" && refuse-- > 0) return false;
      if ((tag.get(k) || null) !== was.etag) return false;
      put(k, v); return true;
    },
  };
  put("x", { list: ["start"] });
  other = () => put("x", { list: [...JSON.parse(kept.get("x")).list, "b"] });
  await S.changeOnce(svc, "x", (v) => ({ list: [...v.list, "a"] }));
  assert.deepEqual(JSON.parse(kept.get("x")).list, ["start", "b", "a"]);
});
test("one person's save after another works, and says so only when it's stored", async () => {
  for (const a of Object.values(kinds)) {
    answer = a; await S.del("journal/u1");
    for (const n of [1, 2, 3]) await S.updateJSON("journal/u1", (now) => ({ n: [...(now?.n || []), n] }));
    assert.deepEqual((await S.getJSON("journal/u1")).n, [1, 2, 3]);
  }
  answer = null;
});
test("the check is open on the preview (behind Netlify's login), and only the owner's on the site itself", async () => {
  const health = (await import("../netlify/functions/admin-health.mjs")).default;
  const at = async (host, q = "?storage=1") => { const r = await health(new Request(`https://${host}/api/admin/health${q}`)); return [r.status, (await r.json()).result]; };
  assert.deepEqual(await at("preview--toured.netlify.app"), [200, "Working"]);
  assert.deepEqual(await at("preview--toured.netlify.app", ""), [403, undefined]);
  assert.deepEqual(await at("itoured.com"), [403, undefined]);
});
