import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { landEligible, lotUnits } from "../js/lotsize.js";
import { landHTML } from "../js/land.js";
import { spans } from "../js/parcel-geometry.js";
import { platRef, measureWetlands, parcelGeometry } from "../netlify/lib/land.mjs";

const rect = (x,y,a,b) => [[x,y],[a,y],[a,b],[x,b],[x,y]].map(([i,j]) => [-80.82+i/10000,27.55+j/10000]);
const shape = [rect(0,0,10,10)];
const feature = (ring, WETLAND_TYPE="Freshwater Emergent Wetland") => ({
  properties: { WETLAND_TYPE }, geometry:{type:"Polygon",coordinates:[ring]}
});
const listing = {ListingId:"demo",County:"Okeechobee",PropertyType:"Land",Longitude:-80.8195,Latitude:27.5505,
  demo:{StandardStatus:"Active",LotSizeSquareFeet:21780}};

test("all visible vacant lots and only qualifying acreage elsewhere", () => {
  const house = sq => ({PropertyType:"Single Family", demo:{LotSizeSquareFeet:sq}, Parcel:{LotSqFt:50000}});
  assert.ok(landEligible(listing));
  assert.ok(landEligible({PropertyType:"Land"}));
  assert.ok(landEligible(house(43560)));
  assert.ok(!landEligible(house(43559)));
  assert.ok(landEligible(house(null)));
  assert.ok(!landEligible({...house(null),PropertyType:"Condo"}));
  assert.ok(!landEligible({...listing,AddressHidden:true}));
  assert.ok(!landEligible({...listing,NoPin:true}));
  assert.ok(!landEligible({PropertyType:"Single Family"}));
});
test("both units and the acre threshold survive rounding", () => {
  assert.equal(lotUnits(232610),"5.34 acres (232,610 sq ft)");
  assert.equal(lotUnits(43560),"1 acre (43,560 sq ft)");
  assert.equal(lotUnits(21780,true),"0.5 acres (21,780 pies²)");
  assert.match(lotUnits(43559),/^<1 /);
  assert.equal(lotUnits(null),"");
});
test("rotated dimensions, separate lots and unclosed boundaries", () => {
  assert.deepEqual(spans([[0,0],[240,180],[180,260],[-60,80],[0,0]]),[300,100]);
  assert.equal(parcelGeometry([...shape,rect(11,0,13,2)]).dimensions,null);
  assert.equal(parcelGeometry([shape[0].slice(0,-1)]),null);
});
test("clip wetlands, merge duplicate polygons, exclude holes and separate open water", () => {
  const g = parcelGeometry(shape), left = feature(rect(-2,-2,5,12));
  const result = measureWetlands(g,[left,left,feature(rect(12,0,15,10)),feature(rect(6,0,11,10),"Lake")]);
  assert.ok(Math.abs(result.sqft/g.sq - .5)<1e-6);
  assert.ok(Math.abs(result.waterSqft/g.sq - .4)<1e-6);
  const donut = parcelGeometry([...shape,rect(2,2,8,8)]);
  assert.equal(measureWetlands(donut,[feature(rect(3,3,7,7))]).sqft,0);
  assert.ok(Math.abs(donut.sq/g.sq - .64)<1e-6);
  assert.throws(()=>measureWetlands(g,[feature(shape[0],"Other")]));
  assert.throws(()=>measureWetlands(g,[feature([])]));
});
test("only explicit, complete plat book and page references", () => {
  assert.deepEqual(platRef("PB 4-16"),{book:4,page:16});
  assert.deepEqual(platRef("PLAT BOOK 14, PAGE 7"),{book:14,page:7});
  assert.equal(platRef("OR BOOK 14 PAGE 7"),null);
  assert.equal(platRef("PB 12-34".padStart(35,"A").replace("APB"," PB")),null);
});
test("missing layers are unknown and do not imply dry land or a zoning code", () => {
  const home = {...listing, Neighborhood:"<Sample>",Parcel:{LandUse:"TestUse",Shape:shape}};
  const html = landHTML(home,null);
  assert.match(html,/&lt;Sample&gt;/);
  assert.match(html,/Check local map/);
  assert.doesNotMatch(html,/None mapped|TestUse|<Sample>/);
  assert.equal(landHTML({...home,AddressHidden:true},null),"");
});
test("matched land endpoint shares reads, retries incomplete layers, and rechecks visibility",async t=>{
  const cache = mkdtempSync(join(tmpdir(),"land-"));
  const original = globalThis.fetch, old = process.env.IDX_CACHE_DIR;
  process.env.IDX_CACHE_DIR = cache;
  t.after(()=>{
    globalThis.fetch=original;
    if (old === undefined) delete process.env.IDX_CACHE_DIR;
    else process.env.IDX_CACHE_DIR=old;
    rmSync(cache,{recursive:true,force:true});
  });
  const {setJSON} = await import("../netlify/lib/store.mjs");
  const {MATCH_VERSION} = await import("../netlify/lib/detail.mjs");
  const {default:land} = await import("../netlify/functions/idx-land.mjs");
  const run = () => land(new Request("https://example.invalid/api/idx/land/demo"));
  const save = l=>setJSON("listing/demo",{fetchedAt:new Date().toISOString(),listing:l});
  const parcel = {ParcelId:"TEST-01",Shape:shape,Owner:"DO NOT SEND"};
  let calls=0, incomplete=true, hide=false;
  globalThis.fetch=async url=>{
    calls++;
    if (url.includes("Florida_Statewide_Cadastral"))
      return Response.json({features:[{attributes:{S_LEGAL:"PB 14-7 DO NOT SEND"}}]});
    if (url.includes("/Zoning/")) return Response.json({features:[{attributes:{Zoning:"RR",DESCRIPTION:"Residential Rural"}}]});
    if (!url.includes("wetlandsmapservice")) throw Error("Unexpected lookup");
    if (hide) await setJSON("hidden-homes",{demo:null});
    return Response.json({type:"FeatureCollection",features:[],exceededTransferLimit:incomplete});
  };
  await save(listing);
  assert.equal((await run()).status,404);
  await setJSON("parcel/demo",{v:MATCH_VERSION,status:"matched",parcel});
  await save({...listing,ParcelNumber:"MISMATCH-01"});
  assert.equal((await run()).status,404);
  assert.equal(calls,0);
  await save(listing);
  const partial=await (await run()).json();
  assert.equal(partial.wetlands,null);
  assert.ok(partial.retry);
  incomplete=false;
  const [a,b]=await Promise.all([run(),run()]);
  assert.equal(a.status,200);
  assert.equal(b.status,200);
  assert.match(a.headers.get("cache-control"),/no-store/);
  const data=await a.json();
  assert.equal(data.zone.code,"RR");
  assert.deepEqual(data.plat,{book:14,page:7});
  assert.equal(data.wetlands.sqft,0);
  assert.doesNotMatch(JSON.stringify(data),/DO NOT SEND/);
  assert.equal((await run()).status,200);
  assert.equal(calls,6);
  hide=true;
  await save({...listing,ModificationTimestamp:"new"});
  assert.equal((await run()).status,404);
  assert.equal((await run()).status,404);
});
