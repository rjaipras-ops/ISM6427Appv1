// The reasoning second look: current Gemini request format, fallback across models, and the status
// the admin page shows. Google's API is replaced by a fake here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "reasoner-"));
process.env.GEMINI_API_KEY = "test-key";
delete process.env.GROQ_API_KEY; delete process.env.REASONER_GEMINI_MODEL; delete process.env.REASONER_GEMINI_KEY; delete process.env.GEMINI_API_KEY_2;
const { reason, reasonerStatus } = await import("../netlify/lib/reasoner.mjs");

function fakeGoogle(byModel) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const model = decodeURIComponent(String(url).match(/models\/([^:]+):/)[1]);
    calls.push({ model, body: JSON.parse(init.body) });
    const status = byModel[model] ?? 404;
    if (status !== 200) return new Response(JSON.stringify({ error: { code: status } }), { status });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ thought: true, text: "thinking…" }, { text: '{"reply":"ok"}' }] } }] }), { status: 200 });
  };
  return calls;
}

test("uses thinkingLevel, skips an unavailable model, records success", async () => {
  const calls = fakeGoogle({ "gemini-3.8-flash": 404, "gemini-3.6-flash": 200 });
  const text = await reason("rules", [{ role: "user", content: "3 beds near a park" }]);
  assert.equal(text, '{"reply":"ok"}');
  assert.deepEqual(calls.map((c) => c.model), ["gemini-3.8-flash", "gemini-3.6-flash"]);
  const cfg = calls[0].body.generationConfig;
  assert.equal(cfg.thinkingConfig.thinkingLevel, "medium");
  assert.equal(cfg.thinkingConfig.thinkingBudget, undefined);
  assert.equal(cfg.temperature, undefined);
  const s = await reasonerStatus();
  assert.equal(s.enabled, true);
  assert.equal(s.last.ok, true);
  assert.equal(s.last.model, "gemini-3.6-flash");
  assert.equal(s.today, 1);
});

test("every model refuses: no answer, and the error is recorded", async () => {
  fakeGoogle({ "gemini-3.8-flash": 400, "gemini-3.6-flash": 400, "gemini-3.5-flash-lite": 429 });
  assert.equal(await reason("rules", [{ role: "user", content: "x" }]), null);
  const s = await reasonerStatus();
  assert.equal(s.last.ok, false);
  assert.equal(s.last.code, 429);
});
