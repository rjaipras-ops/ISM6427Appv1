// Run from the project root with Playwright installed, like scripts/qa/smoke.cjs.
// node scripts/qa/photo-fan.cjs
// Only local files and stand-in responses. No live requests, including map tiles.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

async function check(browser, width, height, count, building, expected, zipSearch = false) {
  const phone = width <= 860;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: phone, isMobile: phone, serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  const homes = Array.from({ length: count }, (_, i) => ({
    ListingId: "test" + i, ListPrice: 350000 + 1000 * i, StreetAddress: "100 Long Sample Boulevard #" + (101 + i),
    City: "Miami", PostalCode: "33131", County: "Miami-Dade", PropertyType: "Condo",
    Latitude: 25.764 + (building ? 0 : .00020 * Math.sin(i)), Longitude: -80.192 + (building ? 0 : .00020 * Math.cos(i)),
    BedroomsTotal: 2, BathroomsTotalInteger: 2, LivingArea: 1000, ListOfficeName: "Sample Realty",
    primaryPhotoUrl: "/sample/0", photoCount: 3, "demo.StandardStatus": "Active", _flags: 0,
  }));
  // An unrelated home leaves the search bounds at zoom 16, redrawing the pins.
  if (!phone) homes.push({ ...homes[0], ListingId: "outside", Longitude: -80.180 });
  const feed = { mode: "live", version: 1, lastSyncTimestamp: new Date().toISOString(), total: homes.length,
    fields: Object.keys(homes[0]), flags: [], rows: homes.map(Object.values) };
  let requests = 0;
  await page.route("**/*", async (route) => {
    const { hostname, pathname: p } = new URL(route.request().url());
    if (hostname !== "localhost") return route.abort();
    if (p.startsWith("/sample/")) return route.fulfill({ contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><text y="60">${p}</text></svg>` });
    if (p.startsWith("/api/idx/listing/")) {
      requests++;
      const home = homes.find((h) => p.endsWith("/" + h.ListingId));
      if (!phone && requests === 1) return route.fulfill({ status: 429, json: {} });
      await new Promise((done) => setTimeout(done, 180));
      return route.fulfill({ json: { ...home, photos: [0, 1, 2].map((n) => ({ medium: "/sample/" + n })) } });
    }
    if (zipSearch && p.endsWith("/starter")) return route.fulfill({ status: 204 });
    if (p.startsWith("/api/")) return route.fulfill({ json: p.includes("/listings") || p.endsWith("/starter") ? feed :
      p.endsWith("/sync-status") ? { ...feed, activeListings: homes.length } : { reviews: [], summaries: {}, user: null } });
    const file = path.resolve("." + (p === "/" ? "/index.html" : p));
    if (!file.startsWith(process.cwd() + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.goto("http://localhost/" + (building ? "?lang=es" : zipSearch ? "?q=33131" : ""), { waitUntil: "domcontentloaded" });
  await page.locator("#cards .card").first().waitFor({ state: "attached" });
  await page.waitForFunction(() => window.__itMap);
  if (phone) await page.locator("#mobileMapBtn").click();
  await page.locator("#map").waitFor({ state: "visible" });
  await page.waitForFunction(() => window.__itMap.getSize().x > 0);
  const reset = page.locator("#resetMapView");
  await page.locator(building ? ".pin-stack" : ".pin-cluster").first().waitFor({ state: "attached" });
  await page.waitForFunction((z) => window.__itMap.getZoom() === z && !window.__itMap._animatingZoom, zipSearch ? 17 : 14);
  const view = () => page.evaluate(() => {
    const map = window.__itMap;
    return [map.getZoom(), map.getCenter().lat, map.getCenter().lng];
  });
  const original = await view();
  assert.ok(await reset.isHidden());
  assert.equal((await reset.textContent()).trim(), building ? "Vista inicial" : "Reset view");
  await page.evaluate(() => window.__itMap.setView([25.764, -80.192], 15, { animate: false }));
  if (!phone) await page.locator("#boundsToggle").check();
  await page.locator(building ? ".pin-stack" : ".pin-cluster").first().click();
  const cards = page.locator(".pf-home"), first = cards.first();
  await first.waitFor();
  assert.equal(await cards.count(), expected);
  assert.ok(await first.locator(".pf-address").evaluate((el) => {
    const street = el.firstElementChild, unit = el.querySelector(".pf-unit");
    return street.scrollWidth > street.clientWidth && street.clientWidth >= 40 &&
      unit?.scrollWidth === unit?.clientWidth && unit.textContent.startsWith("#") && el.scrollWidth <= el.clientWidth;
  }), "long street names should shorten before the unit number");
  assert.equal(requests, 0, "opening the fan should not fetch galleries");
  if (phone) {
    const box = await first.locator(".ph-track").boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, dx) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] :
      [{ x: box.x + box.width * .67 - dx, y: box.y + box.height * .48 }] });
    await touch("touchStart", 0);
    for (const dx of [8, 20, 40, 55]) await touch("touchMove", dx);
    await touch("touchEnd");
  } else {
    const refused = page.waitForResponse((r) => r.status() === 429);
    await first.locator(".next").click();
    await refused;
    await first.locator(".next").click();
  }
  await first.getByText("2 / 3", { exact: true }).waitFor();
  await first.locator(".ph-track").press("ArrowRight");
  await first.getByText("3 / 3", { exact: true }).waitFor();
  assert.equal(new URL(page.url()).hash, "");
  assert.equal(requests, phone ? 1 : 2);
  async function zoom(action) {
    const before = await cards.evaluateAll((els) => els.map((el) => el.dataset.id));
    const oldZoom = await page.evaluate(() => {
      const map = window.__itMap;
      window.zoomDone = false;
      map.once("zoomend", () => { window.zoomDone = true; });
      return map.getZoom();
    });
    await action();
    await page.waitForFunction((z) => window.zoomDone && window.__itMap.getZoom() !== z, oldZoom);
    await page.waitForTimeout(400); // include any delayed map tap and marker refresh
    assert.deepEqual(await cards.evaluateAll((els) => els.map((el) => el.dataset.id)), before, "zoom keeps this page of homes");
    assert.ok(await page.evaluate((data) => [...document.querySelectorAll("#photoFan line")].every((line, i) => {
      const home = data.find((h) => h.ListingId === document.querySelectorAll(".pf-home")[i].dataset.id);
      const point = window.__itMap.latLngToContainerPoint([home.Latitude, home.Longitude]);
      return Math.abs(point.x - line.getAttribute("x1")) <= 1 && Math.abs(point.y - line.getAttribute("y1")) <= 1;
    }), homes), "connectors follow the zoomed map");
    assert.equal(await page.locator("#photoFan line").count(), before.length);
  }
  await zoom(() => page.locator(".leaflet-control-zoom-in").click());
  if (!phone) assert.equal(await page.locator("#cards .card").count(), count);
  await zoom(() => page.locator(".leaflet-control-zoom-out").click());
  if (!phone) {
    assert.equal(await page.locator("#cards .card").count(), count + 1);
    const rect = await page.locator("#map").boundingBox();
    await page.mouse.move(rect.x + 90, rect.y + 110);
    await zoom(() => page.mouse.wheel(0, -100));
    await zoom(() => page.mouse.dblclick(rect.x + 90, rect.y + 110));
  } else if (building) {
    const rect = await page.locator("#map").boundingBox();
    const cdp = await page.context().newCDPSession(page);
    // Two fingers on the exposed map between the rows.
    const pinch = (type, radius) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: radius ?
      [-radius, radius].map((dx, id) => ({ id, x: rect.x + rect.width / 2 + dx, y: rect.y + rect.height / 2 })) : [] });
    await zoom(async () => {
      await pinch("touchStart", 48);
      for (const radius of [58, 72, 96]) await pinch("touchMove", radius);
      await pinch("touchEnd");
    });
  }
  assert.equal(await first.locator(".photo-count").textContent(), "3 / 3");
  assert.equal(requests, phone ? 1 : 2, "zoom does not reload galleries");
  const ids = new Set();
  for (;;) {
    const pageIds = await cards.evaluateAll((els) => els.map((el) => el.dataset.id));
    for (const id of pageIds) { assert.ok(!ids.has(id)); ids.add(id); }
    const collisions = await page.evaluate(() => {
      const rect = document.querySelector("#map").getBoundingClientRect();
      const boxes = [...document.querySelectorAll(".pf-home,.pf-pages,#fanBar,#mapFull,#resetMapView,#mobileMapBtn,.leaflet-control-zoom,.leaflet-control-attribution,.asst-bubble")]
        .map((el) => el.getBoundingClientRect()).filter((b) => b.width && b.height);
      return boxes.some((a, i) => a.left < rect.left || a.right > rect.right || a.top < rect.top || a.bottom > rect.bottom ||
        boxes.slice(i + 1).some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
    });
    assert.equal(collisions, false);
    const next = page.locator('.pf-pages [data-page="1"]:enabled');
    if (!await next.count()) break;
    await next.click();
    if (ids.size === expected) await zoom(() => page.locator(".leaflet-control-zoom-in").click());
  }
  assert.equal(ids.size, count);
  if (building) await page.locator("#map").click({ position: { x: 20, y: 130 } });
  else await page.keyboard.press("Escape");
  await first.waitFor({ state: "detached" });
  assert.equal(await cards.count(), 0);
  // Search-as-I-move may show zero homes at the new zoom. Reset still uses
  // the original search area, and does not turn that filter off.
  for (const zoom of [18, 5]) {
    await page.evaluate((z) => window.__itMap.setView([27.1, -80.4], z, { animate: false }), zoom);
    if (!phone && zoom === 18) await page.waitForFunction(() => !document.querySelector("#cards .card"));
    await reset.click();
    await reset.waitFor({ state: "hidden" });
    const restored = await view();
    assert.equal(restored[0], original[0]);
    assert.ok(Math.abs(restored[1] - original[1]) < .0001 && Math.abs(restored[2] - original[2]) < .0001);
    assert.equal(await page.locator("#boundsToggle").isChecked(), !phone);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log("ok", width, height, count, "homes");
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
  try {
    await check(browser, 1440, 940, 6, false, 6);
    await check(browser, 390, 844, 19, true, 4);
    await check(browser, 320, 568, 3, false, 2);
    await check(browser, 390, 844, 3, false, 3, true);
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
