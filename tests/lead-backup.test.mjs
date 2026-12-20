// Tour request backup (/api/lead): stored for Admin > Leads when Netlify Forms doesn't take the form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "leadbackup-"));
const { default: lead } = await import("../netlify/functions/lead.mjs");
const { listLeads } = await import("../netlify/lib/leads.mjs");
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const post = (body, { origin = "https://itoured.com", ua = UA, ip = "1.2.3.4" } = {}) => lead(new Request("https://itoured.com/api/lead", {
  method: "POST", headers: { "Content-Type": "application/json", "User-Agent": ua, ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) }), { ip });
const form = { "form-name": "contact", name: "Ana Buyer", email: "ana@example.com", phone: "5555550123", timeline: "Within 3 months", financing: "Pre-approved",
  has_agent: "No", consent: "yes", consent_text: "I agree…", consent_version: "2026-11-24", message: "I'd like to tour it", home: "1 Main St", page: "https://itoured.com/#/home/ABC" };

test("stores a request, marked as having had no email", async () => {
  const r = await post(form);
  assert.equal(r.status, 200);
  const rows = await listLeads();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Ana Buyer"); assert.equal(rows[0].via, "backup");
});

test("refuses other sites, drops bots and the honeypot, limits each visitor", async () => {
  assert.equal((await post(form, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post(form, { origin: null })).status, 403);
  assert.equal((await post({ ...form, company: "spam" }, { ip: "9.9.9.9" })).status, 200);
  assert.equal((await post(form, { ua: "Googlebot/2.1", ip: "9.9.9.8" })).status, 200);
  assert.equal((await post({ ...form, email: "", phone: "" }, { ip: "9.9.9.7" })).status, 400);
  assert.equal((await listLeads()).length, 1);
  for (let i = 0; i < 7; i++) assert.equal((await post({ ...form, name: `N${i}` })).status, 200); // 8 a day per visitor
  assert.equal((await post({ ...form, name: "Too many" })).status, 429);
});
