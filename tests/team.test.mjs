// The agent team: agent files parse, the generated roster and chat data match them, and "Ask the whole team"
// routes, answers in parallel and combines (with a stand-in for Gemini).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const queue = [], seen = [];
const mock = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    seen.push({ url: req.url, body: JSON.parse(body) });
    const out = queue.shift() ?? "";
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: typeof out === "string" ? out : JSON.stringify(out) }] } }] }));
  });
});
let T, A, B;
before(async () => {
  await new Promise((r) => mock.listen(0, r));
  Object.assign(process.env, { GEMINI_API_BASE: `http://127.0.0.1:${mock.address().port}`, GEMINI_API_KEY: "g", IDX_CACHE_DIR: mkdtempSync(join(tmpdir(), "team-")),
    TEAM_UNTIL: "2099-01-01T00:00:00Z" }); // the real demo closed Dec 18, 2026; the closing itself is tested below
  A = await import("../scripts/team/agents.mjs");
  B = await import("../scripts/team/build-team.mjs");
  T = await import("../netlify/lib/team.mjs");
});
after(() => mock.close());

test("all 13 agents have a model and a personality, and the reviewers are read-only", () => {
  const team = A.loadTeam();
  assert.equal(team.length, 13);
  for (const a of team) {
    assert.match(a.model, /^(opus|sonnet|haiku)$/, a.name);
    assert.ok(a.personality.length > 20, a.name);
    assert.ok(a.instructions.length > 100, a.name);
  }
  const ro = team.filter(A.readOnly).map((a) => a.name).sort();
  assert.deepEqual(ro, ["fair-housing-consumer-law-reviewer", "idx-compliance-expert", "security-expert"]);
});

test("team/roster.json and netlify/lib/team-data.mjs are up to date (run scripts/team/build-team.mjs)", () => {
  for (const [path, text] of Object.entries(B.renderFiles(B.buildTeam()))) {
    assert.equal(readFileSync(join(A.ROOT, path), "utf8"), text, `${path} is out of date`);
  }
});

test("the orchestrator routes to experts, they answer in parallel with their own instructions, and it combines", async () => {
  seen.length = 0;
  queue.push({ experts: [{ name: "netlify-engineer", why: "deploys" }, { name: "nobody", why: "x" }, { name: "security-expert", why: "secrets" }] });
  queue.push("Save with [skip netlify], deploy only on the owner's word.");
  queue.push("REQUIRED: no keys in the repo; use Netlify environment variables.");
  queue.push("Plan: save now, deploy in the next batch. Netlify engineer owns the deploy; security expert checks the key.");
  const r = await T.askTeam("How do we add a new API key and deploy it?", "1.2.3.4");
  assert.equal(r.ok, true);
  assert.deepEqual(r.experts.map((e) => e.name), ["netlify-engineer", "security-expert"]); // unknown names dropped
  assert.equal(r.experts[0].model, "haiku");
  assert.match(r.answer, /^Plan:/);
  assert.equal(seen.length, 4);
  const sys = (i) => seen[i].body.systemInstruction.parts[0].text;
  assert.match(sys(0), /orchestrator/); assert.match(sys(0), /security-expert:/);
  assert.match(sys(1) + sys(2), /Netlify engineer/); assert.match(sys(1) + sys(2), /read-only reviewer/);
  assert.match(sys(3), /Combine the agents' answers/);
});

test("asking one agent directly skips routing and combining", async () => {
  seen.length = 0;
  queue.push("I check the BeachesMLS display rules before anything visible ships.");
  const r = await T.askTeam("What do you check?", "1.2.3.5", { only: "idx-compliance-expert" });
  assert.equal(seen.length, 1);
  assert.equal(r.experts[0].name, "idx-compliance-expert");
  assert.match(r.answer, /display rules/);
});

test("fair-housing questions are declined without calling the AI; limits apply", async () => {
  seen.length = 0;
  const r = await T.askTeam("Which neighborhoods are safe for families?", "1.2.3.6");
  assert.equal(r.declined, true);
  assert.equal(seen.length, 0);
  process.env.TEAM_PER_VISITOR = "1";
  queue.push("Answer."); // routing reply isn't JSON: falls back to one expert
  queue.push("Answer.");
  assert.equal((await T.askTeam("How are tests run?", "9.9.9.9")).ok, true);
  const again = await T.askTeam("And deploys?", "9.9.9.9");
  assert.deepEqual([again.ok, again.status], [false, 429]);
  delete process.env.TEAM_PER_VISITOR;
  assert.deepEqual(T.pickExperts({ experts: ["orchestrator", "qa-engineer", "qa-engineer", "ui-designer", "ux-designer", "security-expert"] }).map((e) => e.name), ["qa-engineer", "ui-designer", "ux-designer"]);
});

test("fair-housing check: 'safe' about code is fine, about places or people it is declined", () => {
  for (const q of ["Is the new error log endpoint safe?", "How do we keep API keys safe?", "Is it safe to deploy on Friday?"]) assert.equal(T.fairHousingBlocked(q), false, q);
  for (const q of ["Which neighborhoods are safe for families?", "Is Miami Gardens a safe area?", "Show homes in low crime areas", "homes near good churches", "Which areas have Hispanic families?"]) assert.equal(T.fairHousingBlocked(q), true, q);
});

test("the team demo is temporary: pages and chat close after the end date", async () => {
  const E = await import("../netlify/edge-functions/team-window.js");
  assert.deepEqual(E.config.path, ["/team", "/team/*"]);
  assert.equal(Date.parse(E.TEAM_CLOSES), Date.parse("2026-12-19T00:00:00-05:00")); // the end of Dec 18 in Florida
  const ctx = { next: () => "served" };
  globalThis.Netlify = { env: { get: () => "2099-01-01T00:00:00Z" } };
  assert.equal(await E.default(new Request("https://itoured.com/team/"), ctx), "served");
  globalThis.Netlify = { env: { get: () => "2020-01-01T00:00:00Z" } };
  const r = await E.default(new Request("https://itoured.com/team/guide"), ctx);
  assert.equal(r.status, 410);
  assert.match(await r.text(), /This demo has ended/);
  delete globalThis.Netlify;
  delete process.env.TEAM_UNTIL; // the built-in closing date
  assert.equal(T.teamOpen(Date.parse("2026-12-18T23:59:00-05:00")), true);
  assert.equal(T.teamOpen(Date.parse("2026-12-19T00:01:00-05:00")), false);
  process.env.TEAM_UNTIL = "2020-01-01T00:00:00Z";
  const closed = await T.askTeam("How are tests run?", "5.5.5.5");
  assert.deepEqual([closed.ok, closed.status], [false, 410]);
  process.env.TEAM_UNTIL = "2099-01-01T00:00:00Z";
});
