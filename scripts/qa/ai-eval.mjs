// AI search test set: real kinds of buyer requests, each with what a correct answer must (and must not)
// contain. Run it before each deploy that touches the AI search or the chat assistant, and after the deploy
// against the live site, and compare the scores:
//   node scripts/qa/ai-eval.mjs https://itoured.com            (the search box's AI search, /api/search/ai)
//   node scripts/qa/ai-eval.mjs https://itoured.com assistant  (the chat assistant, /api/assistant)
//   node scripts/qa/ai-eval.mjs https://itoured.com search 9,10,11   (only some cases, by number)
// Each run uses the site's daily AI allowance like a visitor (31 requests; a visitor gets 30 searches and 40
// chat messages a day), so run each mode once a day at most from one connection.
// Add new cases from Admin > Search insights ("Requests the site couldn't filter"): those are what buyers
// really type. Never put personal details in a case. This file is public: requests only, no results logged.

const base = (process.argv[2] || "https://itoured.com").replace(/\/$/, "");
const mode = process.argv[3] || "search";
const only = process.argv[4] ? new Set(process.argv[4].split(",").map(Number)) : null;

import { CASES, check } from "./ai-cases.mjs";

async function ask(text) {
  const t0 = Date.now();
  const url = mode === "assistant" ? `${base}/api/assistant` : `${base}/api/search/ai`;
  const body = mode === "assistant" ? { messages: [{ role: "user", content: text }], current: {} } : { text };
  // The chat answers only requests from its own site (Origin), like the site's pages send.
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const r = await res.json().catch(() => ({}));
  return { status: res.status, ms: Date.now() - t0, r };
}

let pass = 0, ran = 0, second = 0, net = 0;
const fails = [];
for (const [i, c] of CASES.entries()) {
  const n = i + 1;
  if (only && !only.has(n)) continue;
  ran++;
  const { status, ms, r } = await ask(c.text);
  if (status !== 200) { console.log(`ERR  ${String(n).padStart(2)}  HTTP ${status} ${r.error || r.reason || ""}  "${c.text}"`); fails.push(n); if (status === 429) break; continue; }
  const why = check(c, r);
  if (r.second) second++;
  if (r.net) net++;
  const tag = `${r.second ? " [2nd look]" : ""}${r.net ? " [net]" : ""} ${(ms / 1000).toFixed(1)}s`;
  if (!why.length) { pass++; console.log(`PASS ${String(n).padStart(2)}  "${c.text}"${tag}`); }
  else { fails.push(n); console.log(`FAIL ${String(n).padStart(2)}  "${c.text}"${tag}\n         ${why.join("\n         ")}\n         got ${JSON.stringify(r.patch || {})}${r.declined ? " declined" : ""}`); }
}
console.log(`\n${mode}: ${pass} of ${ran} passed (${Math.round((100 * pass) / Math.max(1, ran))}%) · second look on ${second} · description safety net on ${net}${fails.length ? ` · failed: ${fails.join(",")}` : ""}`);
