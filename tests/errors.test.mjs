// Site errors from visitors' browsers (lib/errors.mjs): nothing personal kept, automated browsers left out,
// limits, and the owner's summary.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "errors-"));
const E = await import("../netlify/lib/errors.mjs");
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

test("messages keep no personal details", () => {
  assert.equal(E.cleanMessage("Bad input from jane.doe@example.com on 5615551234"), "Bad input from [email] on #");
  assert.equal(E.cleanMessage("Failed https://itoured.com/api/x?id=123&email=a@b.co"), "Failed https://itoured.com/api/x");
  assert.equal(E.cleanMessage("x".repeat(400)).length, 200);
  assert.equal(E.browserFamily(PHONE), "Safari (phone)");
  assert.equal(E.browserFamily(PC), "Chrome (computer)");
});

test("errors are counted per kind of error, with pages and browsers", async () => {
  const ev = { kind: "error", msg: "Cannot read properties of undefined (reading 'x')", src: "https://itoured.com/js/app.js?v=2", line: 120, page: "listing", lang: "es" };
  assert.equal(await E.recordError(ev, { userAgent: PHONE, visitor: "1.1.1.1" }), true);
  assert.equal(await E.recordError({ ...ev, page: "search", lang: "en" }, { userAgent: PC, visitor: "2.2.2.2" }), true);
  assert.equal(await E.recordError({ ...ev, msg: "Other problem" }, { userAgent: PC, visitor: "2.2.2.2" }), true);
  const s = await E.errorSummary(7);
  assert.equal(s.total, 3);
  assert.equal(s.errors.length, 2);
  const top = s.errors[0];
  assert.equal(top.count, 2);
  assert.equal(top.src, "/js/app.js");
  assert.equal(top.line, 120);
  assert.deepEqual(top.pages, { listing: 1, search: 1 });
  assert.deepEqual(top.browsers, { "Safari (phone)": 1, "Chrome (computer)": 1 });
  assert.deepEqual(top.langs, { es: 1, en: 1 });
  assert.equal(JSON.stringify(s).includes("1.1.1.1"), false);
});

test("automated browsers, junk and floods are left out", async () => {
  const ev = { kind: "error", msg: "Boom", src: "/js/app.js", line: 1, page: "search" };
  assert.equal(await E.recordError(ev, { userAgent: `${PHONE} HeadlessChrome iToured-site-check`, visitor: "3.3.3.3" }), false);
  assert.equal(await E.recordError(ev, { userAgent: "Googlebot/2.1", visitor: "3.3.3.3" }), false);
  assert.equal(await E.recordError({ msg: "" }, { userAgent: PC, visitor: "3.3.3.3" }), false);
  assert.equal(await E.recordError(null, { userAgent: PC }), false);
  let ok = 0;
  for (let i = 0; i < 25; i++) if (await E.recordError({ ...ev, msg: `Error ${String.fromCharCode(65 + i)}` }, { userAgent: PC, visitor: "4.4.4.4" })) ok++;
  assert.equal(ok, 15); // per visitor per day
});
