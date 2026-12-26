// Run from the project root with Playwright. Everything, including API responses, stays local.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

async function run(browser, width, es) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 861, hasTouch: width < 861, serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  const homes = ["Condo", "Condo", "Townhouse", "Single Family", "Condo"].map((type, i) => ({
    ListingId: "test" + i, City: "Sample", StreetAddress: i + " Test Street", PostalCode: "33001", County: "Broward",
    PropertyType: type, Latitude: 26 + i * 0.05, Longitude: -80.2, ListPrice: [350000,358000,410000,500000,520000][i],
    BedroomsTotal: 2, BathroomsTotalInteger: 2, LivingArea: 1200, ListOfficeName: "Sample", photoCount: 0,
    "demo.UnitFloor": [2,5,null,null,5][i], "demo.StoriesTotal": [6,6,1,1,2][i],
    "demo.AssociationFee": i === 4 ? 301 : 0, "demo.StandardStatus": "Active", _flags: 0,
  }));
  const feed = { mode: "live", version: 1, lastSyncTimestamp: new Date().toISOString(), total: homes.length,
    fields: Object.keys(homes[0]), flags: [], rows: homes.map(Object.values) };
  let outage = true, release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route("**/*", async route => {
    const { hostname, pathname: p } = new URL(route.request().url());
    if (hostname !== "localhost") return route.abort();
    if (p.startsWith("/api/")) {
      if (p.endsWith("/starter")) return route.fulfill({ status: 204 });
      if (p.endsWith("/commute")) await wait;
      if (outage && p.endsWith("/lastsale")) return route.fulfill({ status: 503, json: {} });
      const api = {
        "/api/flood": { zones: { test0: "X", test1: "AE" } },
        "/api/lastsale": { sales: { test0: "2021-01", test2: "2023-06" } },
        "/api/idx/search": { keys: ["test1"] },
        "/api/features": { commute: true },
        "/api/commute": { place: { label: "Sample", lat: 26, lng: -80.2 }, rings: [[[-81,25],[-80,25],[-80,26.1],[-81,26.1]]] },
      };
      return route.fulfill({ json: p.includes("/listings") ? feed : api[p] || { reviews: [], user: null } });
    }
    const file = path.resolve("." + (p === "/" ? "/index.html" : p));
    if (!file.startsWith(process.cwd() + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
    return route.fulfill({ path: file });
  });
  const field = k => page.locator('#moreForm [name="' + k + '"]');
  const set = async (k,v) => { await field(k).fill(v); await field(k).press("Tab"); };
  const move = (k, side, v) => page.locator('#moreForm [data-rng="' + k + '"] .rng-' + side).evaluate((el,v) => {
    el.value = v;
    for (const type of ["input","change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
  }, v);
  const ids = async expected => page.waitForFunction(expected =>
    [...document.querySelectorAll("#cards .card")].map(a => a.dataset.id.slice(4)).sort().join("") === expected, expected);
  const param = k => new URL(page.url()).searchParams.get(k);
  const reset = () => page.locator("#drawerReset").click();
  await page.goto("http://localhost/" + (es ? "?lang=es" : ""));
  await ids("01234");
  await page.locator("#moreBtn").click();
  await set("floorMax","3"); await ids("0");
  await reset(); await set("priceMin","310k"); await move("price","hi",20);
  assert.equal(param("priceMin"), "310000");
  await set("priceMax","460k"); await move("price","lo",13);
  assert.equal(param("priceMax"), "460000");
  await reset(); await set("lotMin","12000"); await move("lot","hi",12);
  assert.equal(param("lotMin"), "12000");
  await reset(); await set("hoaMin","301"); await ids("4");
  if (process.env.FILTER_SCREEN_DIR) {
    const section = field("hoaMin").locator("xpath=ancestor::fieldset");
    await section.evaluate(el => el.scrollIntoView({ block: "center" }));
    await section.screenshot({ path: path.join(process.env.FILTER_SCREEN_DIR, "hoa-" + width + ".png") });
  }
  await reset(); await set("payRate","6.4"); await set("payMax","2800"); await ids("0");
  await field("noFloodZone").check(); await field("noFloodZone").uncheck(); await ids("0");
  await reset(); await field("pool").check(); await field("noPool").check(); assert.equal(param("pool"), null);
  await field("hideSenior").check(); await field("seniorOnly").check(); assert.equal(param("hideSenior"), null);
  await reset(); await set("soldFrom","2024");
  await page.locator("#retryFilters").waitFor({ state: "attached" });
  await page.waitForFunction(() => !document.querySelector("#retryFilters").hidden);
  outage = false;
  await set("soldTo","2020"); await ids("02"); assert.equal(param("soldFrom"), "2020");
  await page.reload(); await ids("02");
  for (const [q, expected] of es ? [["sin condominios","23"],["préstamos asumibles","1"],["HOA más de $300","4"]] :
    [["no condo","23"],["assumable loans","1"],["HOA over $300","4"]]) {
    await page.locator("#q").fill(q); await page.locator("#q").press("Enter"); await ids(expected);
  }
  await page.locator("#commuteDd").waitFor({ state: "visible" });
  const request = page.waitForRequest(r => new URL(r.url()).pathname === "/api/commute");
  await page.evaluate(() => { document.querySelector("#commuteQ").value = "Sample"; document.querySelector("#commuteForm").requestSubmit(); });
  await request;
  await page.evaluate(() => document.querySelector("#resetBtn").click());
  const done = page.waitForResponse(r => new URL(r.url()).pathname === "/api/commute");
  release(); await (await done).finished();
  await page.waitForTimeout(200);
  assert.equal(param("commuteQ"), null); await ids("01234");
  assert.deepEqual(errors, []);
  await page.close();
  console.log("ok", width, es ? "Spanish" : "English");
}
(async () => {
  const browser = await chromium.launch();
  try { for (const width of [390,1440,320]) await run(browser, width, width === 320); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
