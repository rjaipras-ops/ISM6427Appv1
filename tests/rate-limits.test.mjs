// On Dec 24, 2026 one program asked for about 30 pages a second for over 4 hours (27 GB) and used up the month's Netlify
// credits, which paused the site. Netlify counts requests per visitor and answers 429, but allows only 2 such limits per
// project on the smaller plans: with 25 of them (Dec 25) none worked. Plain values: Netlify reads them without running the code.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

test("exactly two limits on the whole site, on what is heaviest", async () => {
  const found = [];
  for (const dir of ["../netlify/functions/", "../netlify/edge-functions/"])
    for (const f of readdirSync(new URL(dir, import.meta.url)).filter((x) => /\.m?js$/.test(x)))
      if (/rateLimit:/.test(readFileSync(new URL(dir + f, import.meta.url), "utf8"))) found.push(dir + f);
  assert.deepEqual(found, ["../netlify/functions/idx-listings.mjs", "../netlify/edge-functions/blocked-visitors.js"]);
  assert.ok(!/rate_limit/.test(readFileSync(new URL("../netlify.toml", import.meta.url), "utf8")));
  for (const f of found) {
    const { config } = await import(f), r = config.rateLimit;
    assert.ok(r.windowSize > 0 && r.windowSize <= 180, "Netlify allows 180 seconds at most");
    assert.deepEqual(r.aggregateBy, ["ip", "domain"]); // (the only kind outside Enterprise)
    assert.ok(r.windowLimit >= 60 && r.windowLimit <= 200, "room for a person, not for a program");
  }
  const { config } = await import("../netlify/edge-functions/blocked-visitors.js");
  for (const p of ["/homes/*", "/fl/*", "/api/idx/listing/*", "/api/idx/parcel/*"]) assert.ok(config.path.includes(p), p);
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
