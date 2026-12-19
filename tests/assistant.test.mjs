import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A stand-in for the Gemini API: returns whatever the test puts in `next`, records what it was sent.
let next = null, seen = null, status = 200;
const mock = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    seen = { key: req.headers["x-goog-api-key"], body: JSON.parse(body) };
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(next) }] } }] }));
  });
});

let A;
before(async () => {
  await new Promise((r) => mock.listen(0, r));
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${mock.address().port}`;
  process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "asst-"));
  A = await import("../netlify/lib/assistant.mjs");
});
after(() => mock.close());

const ask = (messages, current) => A.askAssistant({ messages, current }, "1.2.3.4");

test("off without a key; prefers GEMINI_API_KEY_2", async () => {
  delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_API_KEY_2;
  assert.equal((await ask([{ role: "user", content: "hi" }])).reason, "off");
  process.env.GEMINI_API_KEY = "shared"; process.env.GEMINI_API_KEY_2 = "assistant";
  next = { reply: "Hello!", search: null };
  const r = await ask([{ role: "user", content: "hi" }]);
  assert.equal(r.reply, "Hello!");
  assert.equal(r.patch, null);
  assert.equal(seen.key, "assistant");
});

test("a home description becomes sanitized filters", async () => {
  next = { reply: "Searching 2-bed condos in Broward under $250K.", search: { counties: ["Broward County"], types: ["Condo", "Castle"], bedsMin: 2, priceMax: 250000, pool: true, hacked: "x", unsupported: ["near my job"] } };
  const r = await ask([{ role: "user", content: "2 bed condo in Broward under 250k with a pool" }]);
  assert.deepEqual(r.patch, { counties: ["Broward"], types: ["Condo"], bedsMin: 2, priceMax: 250000, pool: true });
  assert.deepEqual(r.unsupported, ["near my job"]);
});

test("fair-housing requests are flagged, not filtered", async () => {
  next = { reply: "I can't search by who lives in an area.", search: { declined: true, priceMax: 400000 } };
  const r = await ask([{ role: "user", content: "safe area with no kids under 400k" }]);
  assert.equal(r.declined, true);
  assert.deepEqual(r.patch, { priceMax: 400000 });
});

test("current filters reach the model, cleaned; no listing data is sent", async () => {
  next = { reply: "Added a pool.", search: { q: "Boca Raton", pool: true } };
  await ask([{ role: "user", content: "add a pool" }], { q: "Boca Raton", priceMax: 500000, bounds: [1, 2, 3, 4], secret: "x" });
  const sys = seen.body.systemInstruction.parts[0].text;
  assert.match(sys, /Current search filters: \{"priceMax":500000,"q":"Boca Raton"\}/);
  assert.ok(!/bounds|secret/.test(sys.split("Current search filters:")[1]));
  assert.equal(seen.body.generationConfig.responseMimeType, "application/json");
  assert.deepEqual(seen.body.contents.map((c) => c.role), ["user"]);
});

test("history is trimmed and roles map to Gemini's", async () => {
  next = { reply: "ok", search: null };
  const msgs = Array.from({ length: 21 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "x".repeat(3000) }));
  await ask(msgs);
  assert.ok(seen.body.contents.length <= 12);
  assert.equal(seen.body.contents[0].role, "user");
  assert.ok(seen.body.contents.some((c) => c.role === "model"));
  assert.ok(seen.body.contents.every((c) => c.parts[0].text.length <= 1000));
  assert.equal((await ask([{ role: "assistant", content: "hi" }])).reason, "empty");
});

test("busy and broken answers are handled", async () => {
  status = 429;
  assert.equal((await ask([{ role: "user", content: "hi" }])).reason, "busy");
  status = 200; next = "not json";
  const r = await ask([{ role: "user", content: "hi" }]);
  assert.ok(r.ok && /can't help/.test(r.reply));
});

test("a site problem is flagged for the Report a problem button (only a real true counts)", async () => {
  next = { reply: "Sorry about that! Please tap Report a problem below.", search: null, report: true };
  let r = await ask([{ role: "user", content: "the map won't load on my phone" }]);
  assert.equal(r.report, true); assert.equal(r.patch, null);
  next = { reply: "Hello!", search: null, report: "yes" };
  r = await ask([{ role: "user", content: "hi again" }]);
  assert.equal(r.report, false);
  assert.match(seen.body.systemInstruction.parts[0].text, /"report": true/);
});
