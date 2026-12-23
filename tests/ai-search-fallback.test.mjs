// AI search first reading: when one free Gemini model is busy, slow or answers with something that isn't JSON,
// the next model is tried (Dec 21, 2026: about half the live requests failed on a slow or bad first model).
// Today's results are counted for the admin page.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Answers per model: [status, text, delayMs].
const plan = new Map(), seen = [];
const mock = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const model = decodeURIComponent(req.url.match(/models\/([^:]+):/)?.[1] || "");
    seen.push(model);
    const [status, text, delay = 0] = plan.get(model) || [500, ""];
    setTimeout(() => {
      if (res.destroyed) return;
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }] }));
    }, delay);
  });
});

let S;
before(async () => {
  await new Promise((r) => mock.listen(0, r));
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${mock.address().port}`;
  process.env.GEMINI_API_KEY = "g"; delete process.env.GEMINI_MODEL; delete process.env.GROQ_API_KEY; delete process.env.REASONER_GEMINI_KEY;
  process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "aisearch-"));
  S = await import("../netlify/lib/ai-search.mjs");
});
after(() => mock.close());

const good = JSON.stringify({ bedsMin: 3, types: ["Condo"] });

test("a rate-limited model and a non-JSON answer fall through to the next model", async () => {
  seen.length = 0;
  plan.set("gemini-2.5-flash-lite", [429, ""]);
  plan.set("gemini-3.1-flash-lite", [200, "Sorry, I can't"]);
  plan.set("gemini-3.5-flash-lite", [200, good]);
  const r = await S.aiSearch("3 bed condo", "1.1.1.1");
  assert.equal(r.ok, true);
  assert.equal(r.patch.bedsMin, 3);
  assert.deepEqual(seen, ["gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
});

test("a slow model is given up after 6 s and the next one answers", async () => {
  seen.length = 0;
  plan.set("gemini-2.5-flash-lite", [200, good, 8000]);
  plan.set("gemini-3.1-flash-lite", [200, good]);
  const t0 = Date.now();
  const r = await S.aiSearch("3 bed condo with character", "1.1.1.2");
  assert.equal(r.ok, true);
  assert.ok(Date.now() - t0 < 8000);
  assert.deepEqual(seen, ["gemini-2.5-flash-lite", "gemini-3.1-flash-lite"]);
});

test("every model failing is an error, and today's tally is kept for the admin page", async () => {
  for (const m of ["gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]) plan.set(m, [503, ""]);
  const r = await S.aiSearch("3 bed condo with charm", "1.1.1.3");
  assert.equal(r.ok, false);
  const st = await S.aiSearchStatus();
  assert.equal(st.ok, 2);
  assert.equal(st.failed, 1);
  assert.equal(st.lastError.code, "503");
});
