// Email alerts (netlify/lib/alerts.mjs): off until set up, opt-in, one a day, nothing from the MLS in them, easy to stop.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "alerts-"));
process.env.URL = "https://itoured.com"; process.env.SESSION_SECRET = "s";
const { setIndex, setState, setJSON, getJSON } = await import("../netlify/lib/store.mjs");
const { normalizeListing } = await import("../netlify/lib/normalize.mjs");
const { toRow } = await import("../netlify/lib/index-format.mjs");
const { updateSaved, updateSavedSearches } = await import("../netlify/lib/saved.mjs");
const A = await import("../netlify/lib/alerts.mjs");
const { sessionCookie } = await import("../netlify/lib/auth.mjs");
const api = (await import("../netlify/functions/alerts.mjs")).default, features = (await import("../netlify/functions/features.mjs")).default, daily = (await import("../netlify/functions/alerts-scheduled.mjs")).default;

const idOf = (d, n) => `202612${d}120000${String(n).padStart(6, "0")}000000`;
const homes = {}; let version = 0;
const put = async (id, price) => { homes[id] = toRow(normalizeListing({ ListingKey: id, ListingId: id, City: "Miami", PostalCode: "33101", StateOrProvince: "FL", UnparsedAddress: "77 Secret Palm Way, Miami, FL 33101", Latitude: 25.77, Longitude: -80.19, PropertyType: "Residential", StandardStatus: "Active", ListPrice: price }));
  await setIndex(homes); await setState({ mode: "live", version: ++version }); };
let mails = [], answer = 200; const real = globalThis.fetch;
globalThis.fetch = async (u, o) => { assert.equal(String(u), "https://api.resend.com/emails"); if (answer === 200) mails.push({ ...JSON.parse(o.body), once: o.headers["Idempotency-Key"] }); return new Response("{}", { status: answer }); };
const nextDay = async (id) => { const { updateJSON } = await import("../netlify/lib/store.mjs"); await updateJSON(`alerts/${id}`, (d) => ({ ...d, checkedOn: "2026-01-01", sentOn: d.sentOn && "2026-01-01" })); };
const run = () => A.runAlerts({ pause: 0 });
const user = { id: "g_1", displayName: "Ana", email: "ana@example.com" };
const call = async (path, o = {}) => api(new Request(`https://itoured.com${path}`, { ...o, headers: { origin: "https://itoured.com", cookie: (await sessionCookie(new Request("https://itoured.com/"), user)).split(";")[0], ...(o.headers || {}) } }));

test("not set up: not offered, can't be turned on, nothing runs", async () => {
  assert.equal((await (await features()).json()).alerts, false);
  assert.equal((await call("/api/alerts", { method: "POST", body: JSON.stringify({ on: true }) })).status, 404);
  await daily(); assert.equal(mails.length, 0);
  process.env.RESEND_API_KEY = "k"; process.env.ALERTS_FROM = "iToured <alerts@itoured.com>";
  assert.equal(A.alertsReady(), false, "no postal address: still off");
  process.env.ALERTS_ADDRESS = "1 Test Rd, Miami, FL 33101"; assert.equal(A.alertsReady(), true);
});
test("one email with counts and links only, when something changed", async () => {
  await setJSON("users/g_1", user); await setJSON("users/g_2", { id: "g_2", email: "ben@example.com" });
  await put(idOf(10, 1), 500000); await put(idOf(10, 2), 450000);
  await updateSaved("g_1", { add: [idOf(10, 1)] }); await updateSavedSearches("g_1", { add: ["q=Miami&priceMax=480000", "noFloodZone=1"] });
  await updateSaved("g_2", { add: [idOf(10, 1)] }); // never turned alerts on
  assert.deepEqual(await (await call("/api/alerts")).json(), { on: false });
  assert.deepEqual(await (await call("/api/alerts", { method: "POST", body: JSON.stringify({ on: true, lang: "en" }) })).json(), { on: true });
  assert.deepEqual(await run(), { people: 1, sent: 0, failed: 0 }); // the first run only notes how things are
  await put(idOf(10, 1), 470000); await put(idOf(21, 3), 300000); await put(idOf(21, 4), 900000);
  assert.equal((await run()).people, 0); // checked today already
  await nextDay("g_1"); answer = 500; assert.deepEqual(await run(), { people: 1, sent: 0, failed: 1 }); // the service is down: still news later
  answer = 200; assert.equal((await run()).sent, 1); assert.equal((await run()).sent, 0);
  const [m] = mails; assert.equal(mails.length, 1);
  assert.deepEqual(m.to, ["ana@example.com"]); assert.equal(m.subject, "1 saved home has a lower price and 1 new home in your searches");
  assert.match(m.text, /Miami · up to \$480K: 1 new home\nhttps:\/\/itoured\.com\/\?q=Miami&priceMax=480000&sort=newest/);
  assert.doesNotMatch(m.text + m.html, /Secret Palm|470,?000|300,?000|undefined|null/);
  assert.match(m.html, /1 Test Rd, Miami/); assert.match(m.headers["List-Unsubscribe-Post"], /One-Click/);
  await nextDay("g_1"); assert.equal((await run()).sent, 0); // nothing new since
});
test("in Spanish for someone reading in Spanish", async () => {
  await A.setAlerts("g_1", true, "es"); await nextDay("g_1"); await put(idOf(10, 1), 460000); await run();
  const m = mails.at(-1); assert.equal(m.subject, "1 casa guardada bajó de precio"); assert.match(m.text, /Dejar de recibir alertas/); assert.match(m.text, /\?lang=es#\/saved/);
});
test("the link in the email: opening it changes nothing, the button (or the mail app's own) turns alerts off", async () => {
  const link = new URL(mails[0].headers["List-Unsubscribe"].slice(1, -1)), at = link.pathname + link.search, plain = (o) => api(new Request(`https://itoured.com${at}`, o));
  assert.match(await (await plain()).text(), /Yes, turn them off/); assert.equal(await A.alertsOn("g_1"), true);
  assert.equal((await api(new Request(`https://itoured.com${at.replace("g_1", "g_2")}`, { method: "POST" }))).status, 400);
  assert.match(await (await plain({ method: "POST", body: "List-Unsubscribe=One-Click" })).text(), /Alerts are off/);
  assert.deepEqual(await getJSON("alerts/g_1"), { on: false });
  const n = mails.length; await put(idOf(10, 1), 400000); assert.equal((await run()).people, 0); assert.equal(mails.length, n);
});
test("no more than the daily limit; other sites can't turn it on", async () => {
  process.env.ALERTS_DAILY_LIMIT = "2"; const n = mails.length, ids = ["g_5", "g_6", "g_7"];
  for (const id of ids) { await setJSON(`users/${id}`, { id, email: `${id}@example.com` }); await updateSaved(id, { add: [idOf(10, 2)] }); await A.setAlerts(id, true); }
  await run(); for (const id of ids) await nextDay(id);
  await put(idOf(10, 2), 440000); await run(); await run(); assert.equal(mails.length, n + 2);
  await setJSON("alerts/g_5", { ...(await getJSON("alerts/g_5")), sentOn: "2026-01-01" }); await setJSON("alerts/g_6", { ...(await getJSON("alerts/g_6")), sentOn: "2026-01-01" });
  await run(); assert.equal(mails.length, n + 3); assert.deepEqual(new Set(mails.slice(n).map((m) => m.to[0])).size, 3); // the third the next day
  assert.equal((await call("/api/alerts", { method: "POST", headers: { origin: "https://evil.test" }, body: "{\"on\":true}" })).status, 403);
  globalThis.fetch = real;
});
