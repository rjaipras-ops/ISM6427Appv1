// The reasoning second look (lib/reasoner.mjs) and the owner's list of requests the site can't filter.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// One stand-in for both Gemini and Groq: answers from a queue, records every request.
const queue = [], seen = [];
const mock = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const b = JSON.parse(body);
    seen.push({ url: req.url, body: b });
    const [status, out] = queue.shift() || [500, null];
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    if (req.url.startsWith("/openai/")) res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] }));
    else res.end(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(out) }] } }] }));
  });
});

let A, I;
before(async () => {
  await new Promise((r) => mock.listen(0, r));
  const base = `http://127.0.0.1:${mock.address().port}`;
  process.env.GEMINI_API_BASE = base; process.env.GROQ_API_BASE = base;
  process.env.GEMINI_API_KEY_2 = "g"; delete process.env.GROQ_API_KEY;
  process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "reasoner-"));
  A = await import("../netlify/lib/assistant.mjs");
  I = await import("../netlify/lib/insights.mjs");
});
after(() => mock.close());
const ask = (text) => A.askAssistant({ messages: [{ role: "user", content: text }] }, "9.9.9.9");

test("a request with an unfilterable part gets a second look from a thinking model", async () => {
  seen.length = 0;
  queue.push([200, { reply: "Searching condos.", search: { types: ["Condo"], unsupported: ["room for my boat"] } }]);
  queue.push([200, { reply: "Searching condos with a boat dock.", search: { types: ["Condo"], boatDock: true, unsupported: [{ wish: "near a marina", needs: "marina locations" }] } }]);
  const r = await ask("condo with room for my boat near a marina");
  assert.equal(r.second, true);
  assert.deepEqual(r.patch, { types: ["Condo"], boatDock: true });
  assert.deepEqual(r.ideas, [{ w: "near a marina", n: "marina locations" }]);
  assert.equal(seen.length, 2);
  assert.match(seen[1].url, /gemini-3\.8-flash/);
  assert.equal(seen[1].body.generationConfig.thinkingConfig.thinkingLevel, "medium"); // Gemini 3.x: no thinkingBudget
  assert.equal(seen[1].body.generationConfig.thinkingConfig.thinkingBudget, undefined);
  assert.match(seen[1].body.systemInstruction.parts[0].text, /SECOND LOOK/);
});

test("no second look when everything fit", async () => {
  seen.length = 0;
  queue.push([200, { reply: "Searching.", search: { types: ["Condo"], pool: true } }]);
  const r = await ask("condo with a pool");
  assert.equal(r.second, false);
  assert.equal(seen.length, 1);
});

test("Groq's reasoning model goes first when its key is set; Gemini thinking is the fallback", async () => {
  process.env.GROQ_API_KEY = "q";
  seen.length = 0;
  queue.push([200, { reply: "Searching.", search: { unsupported: ["home office"] } }]);
  queue.push([429, null]); // Groq busy
  queue.push([200, { reply: "Homes that mention an office are shown first.", search: { phrases: ["home office", "office", "den"], phrasesFor: "home office", unsupported: [{ wish: "home office", needs: "a room-type field" }] } }]);
  const r = await ask("home with an office");
  assert.match(seen[1].url, /\/openai\/v1\/chat\/completions/);
  assert.equal(seen[1].body.model, "openai/gpt-oss-120b");
  assert.equal(seen[1].body.reasoning_effort, "medium");
  assert.match(seen[2].url, /gemini-3\.8-flash/);
  assert.deepEqual(r.patch, { softQ: "home office|office|den", softLabel: "home office" });
  delete process.env.GROQ_API_KEY;
});

test("the daily cap keeps the free allowance safe", async () => {
  process.env.REASONER_DAILY_LIMIT = "1"; // already used today by the tests above
  seen.length = 0;
  queue.push([200, { reply: "Searching.", search: { unsupported: ["near a park"] } }]);
  const r = await ask("near a park");
  assert.equal(seen.length, 1);
  assert.equal(r.second, false);
  delete process.env.REASONER_DAILY_LIMIT;
});

test("requests the site can't filter reach the owner's list, without personal details or fair-housing wording", async () => {
  const f = { q: "Boca Raton" };
  await I.record({ kind: "search", f, unmet: [{ w: "near the beach", n: "distance to the nearest beach" }, "home office (the site can't exclude that)"] });
  await I.record({ kind: "search", f, unmet: [{ w: "Near the beach" }, { w: "call me 561-555-1234" }, { w: "safe neighborhood" }] });
  const s = await I.summary(1);
  assert.deepEqual(s.unmet, [["near the beach", 2, "distance to the nearest beach"], ["home office", 1, ""]]);
});
