// Less to download: Spanish only for Spanish visitors, scripts made smaller when Netlify builds the site, and one request
// instead of three for a home's flood zone, parks, roads and schools.
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const tmp = (n) => mkdtempSync(join(tmpdir(), n));
process.env.IDX_CACHE_DIR = tmp("facts-");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { build, filesOf } = await import("../scripts/build-site.mjs");
const { originalLines } = await import("../scripts/where.mjs");

test("the smaller files are the same names, valid, smaller, and a broken file is left alone without stopping", async () => {
  const root = tmp("site-");
  for (const d of ["js", "css"]) cpSync(fileURLToPath(new URL(`../${d}`, import.meta.url)), join(root, d), { recursive: true });
  writeFileSync(join(root, "js/broken.js"), "export const x = {;\n");
  const files = filesOf(root), said = [];
  const { before, after } = await build(root, (t) => said.push(t));
  assert.ok(after < before * 0.8, `${before} -> ${after}`);
  assert.deepEqual(filesOf(root), files);
  assert.equal(readFileSync(join(root, "js/broken.js"), "utf8"), "export const x = {;\n");
  assert.equal(said.filter((t) => t.includes("published as it is")).length, 1);
  // Every name another file asks for is still there.
  const F = await import(pathToFileURL(join(root, "js/filters.js")).href), G = await import("../js/filters.js");
  assert.deepEqual(Object.keys(F).sort(), Object.keys(G).sort());
  const f = { ...F.defaults(), q: "Miami", priceMax: 5e5 }; assert.equal(F.toQuery(f), G.toQuery(f));
  // Nothing older iPhones can't read (tests/old-iphones.test.mjs checks the files as written).
  for (const x of files.filter((n) => n.endsWith(".js") && !n.includes("broken"))) assert.doesNotMatch(readFileSync(join(root, x), "utf8"), /\|\|=|\?\?=|&&=|\(\?<[=!]/, x);
});
test("a line of a smaller file leads back to the original line", () => {
  const src = "// note\nconst longName = (value) => {\n\n  return value.missing.thing;\n};\nexport default longName;\n";
  assert.ok(originalLines("js/x.js", src, 1).includes(4));
});
test("Netlify runs the build step, and it can't fail a deploy", () => {
  assert.match(read("netlify.toml"), /command = "node scripts\/build-site\.mjs"/);
  assert.match(read("scripts/build-site.mjs"), /\.catch\(\(e\) => console\.log/);
});

test("English visitors never download the Spanish dictionary; index.html loads it before the app, by the same choice", async () => {
  const html = read("index.html");
  assert.ok(html.indexOf("/js/i18n-es.js") > 0 && html.indexOf("/js/i18n-es.js") < html.indexOf('<script type="module" src="js/app.js">'));
  assert.doesNotMatch(html, /modulepreload" href="js\/i18n-es/);
  for (const f of readdirSync(new URL("../js", import.meta.url)).filter((f) => f !== "i18n-es.js")) assert.doesNotMatch(read(`js/${f}`), /(from|import\()\s*["']\.\/i18n-es/, f);
  const code = html.match(/<script>(try \{ \(function \(\) \{\n    var q = \(\/\[\?&\]lang=[\s\S]*?)<\/script>\n  <script type="module" src="js\/app/)[1];
  const runs = (search, saved) => { let out = ""; new Function("location", "localStorage", "document", code)({ search }, { getItem: () => saved }, { write: (t) => { out += t; } }); return out.includes("i18n-es"); };
  assert.deepEqual([runs("", null), runs("", "en"), runs("", "es"), runs("?lang=es", null), runs("?q=Miami&lang=es", "en"), runs("?lang=en", "es"), runs("?slang=es", null)], [false, false, true, true, true, false, false]);
  const I = await import("../js/i18n.js");
  assert.equal(I.translate("Saved homes"), null); // not loaded: English stays
  const { ES, PATTERNS } = await import("../js/i18n-es.js");
  assert.ok(Object.keys(ES).length > 500 && PATTERNS.length > 80);
  assert.equal(I.translate("3 homes"), "3 casas");
});

test("a home's flood zone, parks, roads and schools come in one answer, the same as one by one", async () => {
  const { setJSON } = await import("../netlify/lib/store.mjs");
  await setJSON("flood/zones", { date: "2026-12-23", source: "FEMA", zones: { K1: "AE" } });
  await setJSON("places/near", { date: "2026-12-23", sources: {}, busyAadt: 10000, near: { K1: [100, 0, 300, 25000] }, parkNames: ["Bill Baggs"] });
  await setJSON("schools/county/Broward", { date: "2026-12-23", gradesYear: 2026, source: "x", schools: [["Oak Elementary", "elementary", "A"]], zones: [] });
  const home = (await import("../netlify/functions/home-facts.mjs")).default;
  const one = async (f, q) => (await (await import(`../netlify/functions/${f}.mjs`)).default(new Request(`https://x.test/api/${f}?id=${q}`))).json();
  for (const id of ["K1", "NOPE"]) {
    const r = await home(new Request(`https://x.test/api/home/${id}`)), j = await r.json();
    assert.deepEqual(j, { flood: await one("flood", id), places: await one("places", id), schools: await one("schools", id) });
    assert.match(r.headers.get("Netlify-CDN-Cache-Control"), /s-maxage=3600/);
  }
  assert.equal((await home(new Request("https://x.test/api/home/a%20b"))).status, 400);
  assert.doesNotMatch(read("js/store.js"), /api\/(flood|places|schools)\?id=/);
});
