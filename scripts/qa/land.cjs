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
  const homes = [21780,43560,43559,232610,87120].map((sq,i) => ({
    ListingId: "test" + i, City: "Sample", StreetAddress: "Lot " + (10+i), PostalCode:"33001", County:"Okeechobee",
    Neighborhood:"Sample Estates", PropertyType: i === 0 ? "Land" : "Single Family", Latitude:27.55, Longitude:-80.82,
    ListPrice: 120000, BedroomsTotal: null, BathroomsTotalInteger: null, LivingArea:null, ListOfficeName:"Sample",
    "demo.StandardStatus":"Active","demo.LotSizeSquareFeet":sq, _flags:0,
  }));
  const calls = [];
  const parcel = { ParcelId:"TEST-01", LandUse:"Example only", Shape:[
    [[-80.821,27.5496],[-80.81945,27.5493],[-80.81908,27.5505],[-80.8201,27.5507],[-80.8208,27.5504],[-80.821,27.5496]] ] };
  const {parcelGeometry,measureWetlands} = await import(path.resolve("netlify/lib/land.mjs"));
  const g = parcelGeometry(parcel.Shape);
  const wetlands = measureWetlands(g,[{properties:{WETLAND_TYPE:"Freshwater Emergent Wetland"},geometry:{type:"Polygon",
    coordinates:[[[-80.821,27.5493],[-80.8204,27.5493],[-80.82045,27.55],[-80.8208,27.5502],[-80.821,27.5503],[-80.821,27.5493]]]}}]);
  const feed = { mode: "live", version: 1, lastSyncTimestamp: new Date().toISOString(), total: homes.length,
    fields: Object.keys(homes[0]), flags: [], rows: homes.map(Object.values) };
  await page.route("**/*", async route => {
    const { hostname, pathname: p } = new URL(route.request().url());
    if (hostname !== "localhost") return route.abort();
    if (p.startsWith("/api/")) {
      if (p.endsWith("/starter")) return route.fulfill({ status: 204 });
      const i = +p.slice(-1);
      if (p.includes("/idx/listing/")) return route.fulfill({ json: { ListingId:"test"+i, Source:"mls",
        ListPrice:120000, demo:{ StandardStatus:"Active",PublicRemarks:"Local demonstration only." }}});
      if (p.includes("/idx/parcel/")) return route.fulfill({ json:{ status:"matched", parcel:{...parcel,LotSqFt:homes[i]["demo.LotSizeSquareFeet"]} } });
      if (p.includes("/idx/land/")) {
        calls.push(i);
        if (i===4) return route.fulfill({status:503, json:{}});
        return route.fulfill({json:{parcelId:parcel.ParcelId, dimensions:g.dimensions, parcelSqft:g.sq, sampled:g.point,
          plat:{book:12,page:41}, zone:{source:"map",code:"RR",description:"Residential Rural"},wetlands }});
      }
      return route.fulfill({json:p.includes("/listings") ? feed : {reviews:[],user:null}});
    }
    const file = path.resolve("." + (p === "/" ? "/index.html" : p));
    if (!file.startsWith(process.cwd() + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
    return route.fulfill({ path: file });
  });
  for (const i of [3,0,1,2,4]) {
    await page.goto("http://localhost/" + (es ? "?lang=es" : "") + "#/home/test" + i);
    await page.locator("#keyfacts").waitFor();
    const section = page.locator("#landRecords");
    await page.locator("#remarks").getByText("Local demonstration only.").waitFor();
    await page.locator("#records").getByText("TEST-01",{exact:true}).waitFor();
    if (i !== 2) await section.locator(".land-panel").evaluate(el=>el.scrollIntoView({block:"center"}));
    if (i === 2) {
      assert.equal(await section.innerText(),"");
    } else if (i === 4) {
      await section.locator(".land-retry").waitFor();
      assert.equal(await section.locator(".land-wet").count(),0);
    } else {
      await section.locator(".land-spot").waitFor();
      const text = await section.innerText();
      assert.ok(text.includes("RR") && text.includes("41") && text.includes("acre"));
      assert.ok(text.includes(es ? "pies²" : "sq ft"));
      assert.equal(await section.locator("a").count(),3);
      assert.equal(await section.evaluate(el => el.scrollWidth > el.clientWidth + 1),false);
      if (i===3 && process.env.LAND_SCREEN_DIR) await section.screenshot({path:path.join(process.env.LAND_SCREEN_DIR,"land-"+width+".png")});
    }
  }
  assert.deepEqual(calls,[3,0,1,4]);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("ok", width, es ? "Spanish" : "English");
}
(async () => {
  const browser = await chromium.launch();
  try { for (const width of [390,1440,320]) await run(browser, width, width === 320); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
