// What the site asks of its AI services (netlify/lib/ai-usage.mjs): counted per request, a model that says "not now" is left
// alone, and the same everyday search isn't asked twice (netlify/lib/ai-search.mjs).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "aiuse-"));
for (const k of ["GROQ_API_KEY", "GROQ_API_BASE", "GEMINI_API_BASE", "GEMINI_MODEL", "REASONER_GEMINI_KEY", "GEMINI_API_KEY_2"]) delete process.env[k];
process.env.GEMINI_API_KEY = "g";
const S = await import("../netlify/lib/ai-search.mjs");
const { today, waitFrom } = await import("../netlify/lib/ai-usage.mjs");
const { reason, reasonWithTools } = await import("../netlify/lib/reasoner.mjs");
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });
const gemini = (out, usage = { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 50 }) =>
  new Response(JSON.stringify({ usageMetadata: usage, candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(out) }] } }] }));
function answers(fn) { const calls = []; globalThis.fetch = async (url, init) => { calls.push(String(url)); return fn(String(url), JSON.parse(init.body), calls.length); }; return calls; }

test("the same everyday search is read once; the words aren't kept, and today's limits aren't used", async () => {
  const calls = answers(() => gemini({ bedsMin: 3, pool: true }));
  const a = await S.aiSearch("Three beds with a swimming pool!", "1.1.1.1"), b = await S.aiSearch("show me three beds with a swimming pool", "2.2.2.2");
  assert.equal(calls.length, 1);
  assert.deepEqual([a.patch, b.patch, b.known], [{ bedsMin: 3, pool: true }, { bedsMin: 3, pool: true }, true]);
  assert.equal((await S.aiSearchStatus()).used, 1);
  const saved = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath || f.path, f.name), "utf8")).join("");
  assert.doesNotMatch(saved, /swimming/i);
  assert.deepEqual((await today()).search, { requests: 1, usd: 0.00016 }); // 1,000 in and 150 out on 2.5 Flash-Lite
});

test("a search that could be about the person isn't kept", () => {
  for (const t of ["condo near my office", "house for my wife and kids", "home near 123 Main St", "call me 561 555 0100", "I'm retired and want a condo", "casa para mis hijos"]) assert.equal(S.canRemember(t), false, t);
  for (const t of ["fixer-upper with land for a workshop", "somewhere to park a boat, low fees"]) assert.equal(S.canRemember(t), true, t);
});

test("a model that says when to come back is left alone until then", async () => {
  const busy = () => new Response(JSON.stringify({ error: { details: [{ retryDelay: "31s" }] } }), { status: 429 });
  const calls = answers((url) => (url.includes("2.5-flash-lite") ? busy() : gemini({ pool: true })));
  await S.aiSearch("cozy place with a pool", "1.1.1.1"); await S.aiSearch("sunny place with a pool", "1.1.1.1");
  assert.equal(calls.filter((u) => u.includes("2.5-flash-lite")).length, 1);
  assert.equal((await today()).search.limited, 1);
});

test("how long to wait: the header, Google's own words, or midnight in California for a daily limit", async () => {
  const r = (body, h = {}) => new Response(JSON.stringify(body), { status: 429, headers: h });
  assert.equal(await waitFrom(r({}, { "retry-after": "12" })), 12000);
  assert.equal(await waitFrom(r({ error: { details: [{ retryDelay: "7.5s" }] } })), 7500);
  assert.equal(await waitFrom(r({})), 0);
  const day = await waitFrom(r({ error: { details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }, { retryDelay: "2s" }] } }));
  assert.ok(day > 0 && day <= 864e5); assert.notEqual(day, 2000);
});

test("Groq: every request counts toward its day, one round of lookups, and busy means Gemini takes over", async () => {
  process.env.GROQ_API_KEY = "k";
  const groq = (message) => new Response(JSON.stringify({ usage: { prompt_tokens: 3000, completion_tokens: 500 }, choices: [{ message }] }), { headers: { "x-ratelimit-limit-requests": "100" } });
  const look = { tool_calls: [{ id: "1", function: { name: "count_homes", arguments: "{}" } }] };
  const opts = { tools: [{ name: "count_homes", description: "", parameters: { type: "object", properties: {} } }], run: async () => ({ count: 3 }) };
  let calls = answers((url, body) => groq(body.tool_choice === "none" ? { content: '{"reply":"done"}' } : look));
  assert.match(await reasonWithTools("rules", [{ role: "user", content: "x" }], opts), /done/);
  assert.equal(calls.length, 2);
  const u = (await today()).reasonGroq;
  assert.deepEqual([u.requests, u.limit], [2, 100]);
  process.env.REASONER_GROQ_REQUESTS = "2"; // the day's share is used
  calls = answers((url) => gemini({ reply: "g" }));
  assert.match(await reason("rules", [{ role: "user", content: "x" }]), /g/);
  assert.ok(calls.every((c) => c.includes("generateContent")));
  delete process.env.REASONER_GROQ_REQUESTS;
  calls = answers((url) => (url.includes("/openai/") ? new Response("{}", { status: 429 }) : gemini({ reply: "g" })));
  await reasonWithTools("rules", [{ role: "user", content: "x" }], opts); await reason("rules", [{ role: "user", content: "x" }]);
  assert.equal(calls.filter((c) => c.includes("/openai/")).length, 1); // asked once, then left alone
});
