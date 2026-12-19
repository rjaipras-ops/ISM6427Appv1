// Report a problem: what is kept (and what isn't), the per-visitor limit, and the owner's fixed/delete actions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "reports-"));
const R = await import("../netlify/lib/reports.mjs");
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

test("cleanReport keeps the report and the site's own page only", () => {
  const { report } = R.cleanReport({ kind: "map", what: "  The pin is in the ocean  ", email: "a@b.co", page: "https://itoured.com/?q=miami#/home/ABC", listing: "ABC", lang: "es", from: "chat", screen: { w: 390, h: 844 } }, { userAgent: UA });
  assert.equal(report.kind, "map"); assert.equal(report.what, "The pin is in the ocean"); assert.equal(report.email, "a@b.co");
  assert.equal(report.page, "/?q=miami#/home/ABC"); assert.equal(report.listing, "ABC"); assert.equal(report.lang, "es");
  assert.equal(report.from, "chat"); assert.equal(report.screen, "390×844"); assert.equal(report.browser, "Safari (phone)"); assert.equal(report.status, "open");
  assert.equal(R.cleanReport({ what: "Something broke", page: "https://evil.example/x" }).report.page, "");
  assert.equal(R.cleanReport({ what: "Something broke", kind: "hack", listing: "<b>", from: "x" }).report.kind, "other");
  assert.equal(R.cleanReport({ what: "Something broke", listing: "<b>" }).report.listing, null);
  assert.equal(R.cleanReport({ what: "hi" }).error, "short");
  assert.equal(R.cleanReport({ what: "Something broke", email: "not an email" }).error, "email");
  assert.equal(R.cleanReport({ what: "Something broke", company: "spam co" }).error, "spam");
});

test("saving, the per-visitor daily limit, and the owner's actions", async () => {
  for (let i = 0; i < 10; i++) assert.equal((await R.saveReport({ what: `Problem number ${i}` }, { userAgent: UA, visitor: "1.2.3.4" })).ok, true);
  assert.equal((await R.saveReport({ what: "One too many" }, { userAgent: UA, visitor: "1.2.3.4" })).reason, "limit");
  assert.equal((await R.saveReport({ what: "Another visitor" }, { userAgent: UA, visitor: "5.6.7.8" })).ok, true);
  assert.equal((await R.saveReport({ what: "From a crawler" }, { userAgent: "Googlebot/2.1", visitor: "9.9.9.9" })).ok, false);
  let l = await R.listReports();
  assert.equal(l.reports.length, 11); assert.equal(l.open, 11); assert.equal(l.reports[0].what, "Another visitor"); // newest first
  assert.equal(await R.updateReport(l.reports[0].id, "done"), true);
  assert.equal((await R.listReports()).open, 10);
  assert.equal(await R.updateReport(l.reports[1].id, "delete"), true);
  l = await R.listReports();
  assert.equal(l.reports.length, 10);
  assert.equal(await R.updateReport("nope", "done"), false);
});
