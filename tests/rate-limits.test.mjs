// On Dec 24, 2026 one program asked for about 30 pages a second for over 4 hours (27 GB) and used up the month's Netlify
// credits, which paused the site. Every public page and service now has a limit per visitor (Netlify counts them before the
// function runs and answers 429). Written out in each file: Netlify reads `config` without running the code.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const DIR = new URL("../netlify/functions/", import.meta.url);
// Need a sign-in or a key, have their own daily limits, or only run on a schedule.
const OWN = /^(admin-.*|auth-.*|.*-scheduled|ai-search|assistant|alerts|journal|journal-voice|saved|lead|report|review-action|records-upload|idx-sync|submission-created|team)\.mjs$/;

test("every public function has a limit per visitor that Netlify accepts", async () => {
  let n = 0;
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".mjs") && !OWN.test(x))) {
    const { config } = await import(new URL(f, DIR)), r = config.rateLimit;
    assert.ok(r, `${f} has no rateLimit`);
    assert.ok(config.path, f);
    assert.ok(r.windowSize > 0 && r.windowSize <= 180, `${f}: Netlify allows 180 seconds at most`);
    assert.deepEqual(r.aggregateBy, ["ip", "domain"], f); // (the only kind outside Enterprise)
    assert.ok(r.windowLimit >= 60 && r.windowLimit <= 120, `${f}: room for a person, not for a program`);
    assert.match(readFileSync(new URL(f, DIR), "utf8"), /rateLimit: \{ windowLimit: \d+, windowSize: \d+, aggregateBy: \["ip", "domain"\] \}/, `${f}: plain values only`);
    n++;
  }
  assert.ok(n >= 25, `${n} functions`);
});

test("a program on the blocked list is turned away, and nobody else is", async () => {
  const { default: gate, BLOCKED, config } = await import("../netlify/edge-functions/blocked-visitors.js");
  const req = new Request("https://itoured.com/homes/2026-x");
  const res = await gate(req, { ip: BLOCKED[0] });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get("cache-control"), "no-store"); // never kept and shown to someone else
  for (const ip of ["95.217.114.14", "95.217.114.146", "73.1.2.3", "2601::1", undefined]) assert.equal(await gate(req, { ip }), undefined);
  assert.ok(BLOCKED.every((ip) => /^[\d.]+$|^[\da-f:]+$/.test(ip)), "single addresses only");
  assert.equal(config.onError, "bypass"); // if this ever breaks, the pages still open
});
