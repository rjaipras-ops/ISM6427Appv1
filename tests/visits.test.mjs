// Visit steps (lib/journey.mjs, js/visits.js): only known names are kept, each visit's end can be taken back,
// automated browsers are left out, and the owner's summary adds up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "visits-"));
const J = await import("../netlify/lib/journey.mjs");
const V = await import("../js/visits.js");
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

test("where a visit came from: only the kind of site", () => {
  assert.equal(V.sourceOf("", "itoured.com", false), "direct");
  assert.equal(V.sourceOf("https://www.google.com/", "itoured.com", false), "search");
  assert.equal(V.sourceOf("https://duckduckgo.com/?q=x", "itoured.com", false), "search");
  assert.equal(V.sourceOf("https://l.facebook.com/l.php?u=x", "itoured.com", false), "social");
  assert.equal(V.sourceOf("https://www.instagram.com/", "itoured.com", false), "social");
  assert.equal(V.sourceOf("https://t.co/abc", "itoured.com", false), "social");
  assert.equal(V.sourceOf("https://itoured.com/about.html", "itoured.com", false), "own");
  assert.equal(V.sourceOf("https://www.zillow.com/x", "itoured.com", false), "other");
  assert.equal(V.sourceOf("https://www.google.com/", "itoured.com", true), "app");
  assert.equal(V.loadBucket(900), "fast");
  assert.equal(V.loadBucket(4999), "ok");
  assert.equal(V.loadBucket(7000), "slow");
  assert.equal(V.loadBucket(12000), "vslow");
});

test("a visit's steps, problems, end and load time are counted; unknown names are dropped", async () => {
  assert.equal(await J.recordVisit({ kind: "journey", device: "phone", steps: ["arrive", "results", "listing", "listing", "hacked"], signals: ["zero", "<script>"],
    entry: "search", source: "search", load: "ok", exit: { screen: "listing", why: "none" } }, { userAgent: PHONE }), true);
  // The same visit comes back, opens the tour form and leaves with it open: its first end is taken back.
  assert.equal(await J.recordVisit({ kind: "journey", device: "phone", steps: ["tourOpen"], exit: { screen: "listing", why: "tourForm" }, undo: { screen: "listing", why: "none" } }, { userAgent: PHONE }), true);
  assert.equal(await J.recordVisit({ kind: "journey", device: "computer", steps: ["arrive"], entry: "search", source: "direct", load: "quit", exit: { screen: "search", why: "loading" } }, { userAgent: PC }), true);
  // That one came back after all: "left before homes showed" and its end are taken back.
  assert.equal(await J.recordVisit({ kind: "journey", device: "computer", steps: ["results"], undoLoad: "quit", exit: { screen: "search", why: "none" }, undo: { screen: "search", why: "loading" } }, { userAgent: PC }), true);
  const s = await J.visitSummary(7);
  assert.deepEqual(s.visits, { all: 2, phone: 1, computer: 1 });
  assert.deepEqual(s.funnel.map((r) => [r.step, r.all]), [["arrive", 2], ["results", 2], ["listing", 1], ["tourOpen", 1], ["tourSent", 0]]);
  assert.deepEqual(s.signals, [["zero", 1]]);
  assert.deepEqual(s.exits.map((x) => [x.screen, x.why, x.n]).sort(), [["listing", "tourForm", 1], ["search", "none", 1]]);
  assert.deepEqual(s.loads, [["ok", 1]]);
  assert.deepEqual(Object.fromEntries(s.sources), { search: 1, direct: 1 });
  assert.equal(JSON.stringify(s).includes("hacked") || JSON.stringify(s).includes("script"), false);
});

test("automated browsers and junk are left out; take-backs never go below zero", async () => {
  assert.equal(await J.recordVisit({ kind: "journey", device: "phone", steps: ["arrive"] }, { userAgent: "Googlebot/2.1" }), false);
  assert.equal(await J.recordVisit({ kind: "journey", device: "phone", steps: ["arrive"] }, { userAgent: "Mozilla/5.0 HeadlessChrome/130" }), false);
  assert.equal(await J.recordVisit({ kind: "search", steps: ["arrive"] }, { userAgent: PC }), false);
  assert.equal(await J.recordVisit({ kind: "journey", steps: ["nope"], exit: { screen: "x", why: "y" } }, { userAgent: PC }), false);
  assert.equal(await J.recordVisit({ kind: "journey", device: "computer", undo: { screen: "saved", why: "signin" }, exit: { screen: "saved", why: "none" } }, { userAgent: PC }), true);
  // A take-back without a new end (never sent by the real page) is ignored: counts can't be wiped out.
  const before = (await J.visitSummary(7)).exits;
  for (let i = 0; i < 5; i++) await J.recordVisit({ kind: "journey", device: "phone", undo: { screen: "listing", why: "tourForm" }, undoLoad: "ok" }, { userAgent: PHONE });
  const s = await J.visitSummary(7);
  assert.deepEqual(s.exits, before);
  assert.deepEqual(s.loads, [["ok", 1]]);
  assert.equal(s.visits.all, 2);
  assert.equal(s.exits.some((x) => x.why === "signin"), false);
});

test("problems keep what they were, masked and with the browser; old load counts aren't shown", async () => {
  const send = (o) => J.recordVisit({ kind: "journey", device: "phone", ...o }, { userAgent: PHONE });
  await send({ signals: ["error"], details: { error: "Load failed for me@example.com 5615550199", slow: "not a problem of this visit" } });
  await send({ signals: ["error", "slow"], details: { error: "Load failed for me@example.com 5615550199", slow: "7 s, first visit" } });
  await send({ signals: ["slow"], details: { slow: { a: 1 } } });
  assert.equal(await send({ load: "left" }), false);
  const d = (await J.visitSummary(7)).details;
  assert.deepEqual(d.error, [["Load failed for [email] # · Safari (phone)", 2]]);
  assert.deepEqual(d.slow, [["7 s, first visit · Safari (phone)", 1]]);
  for (let i = 0; i < 60; i++) await send({ signals: ["zero"], details: { zero: `${i}+ beds` } });
  const s = await J.visitSummary(7);
  assert.equal(s.details.zero.length, 10);
  assert.equal(s.signals.find(([k]) => k === "zero")[1], 61);
});

test("the browser only sends names from the shared list, and the privacy page describes the counts", () => {
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  for (const [, name] of app.matchAll(/\bstep\("(\w+)"\)/g)) assert.ok(name in V.STEPS, `unknown step ${name}`);
  for (const [, name] of app.matchAll(/\bsignal\("(\w+)"\)/g)) assert.ok(name in V.SIGNALS, `unknown signal ${name}`);
  for (const [, name] of app.matchAll(/"(tourForm|contactForm|signin|reviewForm|loading|zero|install|error|none)"/g)) assert.ok(name in V.WHY);
  for (const k of V.FUNNEL) assert.ok(k in V.STEPS);
  assert.match(readFileSync(new URL("../privacy.html", import.meta.url), "utf8"), /Visit steps/);
});
