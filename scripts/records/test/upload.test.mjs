import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// The site's upload function, with local file storage instead of Netlify Blobs.
const dir = mkdtempSync(join(tmpdir(), "records-"));
process.env.IDX_CACHE_DIR = dir;
process.env.RECORDS_UPLOAD_SECRET = "test-secret-0123456789abcdefghij";
const { default: upload } = await import("../../../netlify/functions/records-upload.mjs");

const report = { date: "2026-11-24", runAt: "2026-11-24T10:42:00Z", taxYear: 2026, counties: { "Palm Beach": { listings: 1 } }, items: [{ id: "K1", flags: [], private: { score: 0 } }] };
const post = (body, headers = {}) => upload(new Request("https://itoured.com/api/records/upload", {
  method: "POST", body, headers: { Authorization: `Bearer ${process.env.RECORDS_UPLOAD_SECRET}`, ...headers },
}));

test("upload: gzip sent as base64 text (how the daily job sends it) is stored", async () => {
  const res = await post(gzipSync(JSON.stringify(report)).toString("base64"), { "Content-Type": "text/plain", "X-Body-Encoding": "gzip-base64" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, date: "2026-11-24", items: 1, schools: [], flood: 0, places: 0, lastSale: 0 });
  assert.equal(JSON.parse(readFileSync(join(dir, "records/report/2026-11-24.json"), "utf8")).items[0].id, "K1");
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "records/dates.json"), "utf8")), ["2026-11-24"]);
});

test("upload: plain JSON is accepted; wrong secret and bad bodies are refused", async () => {
  assert.equal((await post(JSON.stringify(report), { "Content-Type": "application/json" })).status, 200);
  const bad = await upload(new Request("https://itoured.com/api/records/upload", { method: "POST", body: "{}", headers: { Authorization: "Bearer wrong-secret-0123456789abcdef" } }));
  assert.equal(bad.status, 403);
  assert.equal((await post("not json")).status, 400);
  assert.equal((await post(JSON.stringify({ date: "x" }))).status, 400);
});

test("upload: school zones travel with the report, are stored per county and served by /api/schools", async () => {
  const schools = {
    date: "2026-11-24", gradesYear: 2026, gradesSource: "Florida DOE", gradesUrl: "https://www.fldoe.org/file/18534/SchoolGrades26.xlsx",
    counties: {
      "Palm Beach": {
        source: "PBC zones",
        schools: [["50-2141", "Acreage Pines Elementary School", "elementary", "A"], ["50-1771", "Pahokee Middle", "middle", "C"], ["50-0001", "X", "high", "Z"]],
        zones: [[0, 1, 2, ["K1", "K2"]], [0, -1, -1, ["K3"]]],
      },
    },
  };
  const res = await post(JSON.stringify({ ...report, schools }), { "Content-Type": "application/json" });
  assert.deepEqual((await res.json()).schools, ["Palm Beach"]);
  // The private report itself doesn't keep the school data.
  assert.equal(JSON.parse(readFileSync(join(dir, "records/report/2026-11-24.json"), "utf8")).schools, undefined);
  const { default: api } = await import("../../../netlify/functions/schools.mjs");
  const all = await (await api(new Request("https://itoured.com/api/schools"))).json();
  assert.deepEqual(all.grades, { K1: "AC-", K2: "AC-", K3: "A--" }); // "Z" isn't a grade
  const one = await (await api(new Request("https://itoured.com/api/schools?id=K1"))).json();
  assert.deepEqual(one.schools.map((x) => [x.level, x.grade]), [["elementary", "A"], ["middle", "C"], ["high", null]]);
  assert.equal(one.gradesYear, 2026);
  const none = await (await api(new Request("https://itoured.com/api/schools?id=NOPE"))).json();
  assert.deepEqual(none.schools, []);
});

test("upload: FEMA flood zones are stored (never wiped by an empty upload) and served by /api/flood", async () => {
  const flood = { date: "2026-11-24", source: "FEMA NFHL", zones: { K1: "AE", K2: "X", K3: "X0.2", K4: "", BAD: "<b>" } };
  const res = await post(JSON.stringify({ ...report, flood }), { "Content-Type": "application/json" });
  assert.equal((await res.json()).flood, 4);
  const { default: api } = await import("../../../netlify/functions/flood.mjs");
  const all = await (await api(new Request("https://itoured.com/api/flood?all=1"))).json();
  assert.deepEqual(all.zones, { K1: "AE", K2: "X", K3: "X0.2", K4: "" });
  const one = await (await api(new Request("https://itoured.com/api/flood?id=K1"))).json();
  assert.deepEqual([one.known, one.zone, one.risk], [true, "AE", "high"]);
  const none = await (await api(new Request("https://itoured.com/api/flood?id=K4"))).json();
  assert.deepEqual([none.known, none.zone], [true, null]);
  assert.equal((await (await api(new Request("https://itoured.com/api/flood?id=NOPE"))).json()).known, false);
  // An upload with no zones (FEMA down) keeps what's there.
  await post(JSON.stringify({ ...report, flood: { date: "2026-11-25", zones: {} } }), { "Content-Type": "application/json" });
  assert.equal(JSON.parse(readFileSync(join(dir, "flood/zones.json"), "utf8")).zones.K1, "AE");
});

test("upload: parks and busy roads travel with the report and are served by /api/places", async () => {
  const places = { date: "2026-11-24", sources: { parks: "OpenStreetMap", roads: "FDOT AADT" }, busyAadt: 10000,
    parkNames: ["Sugar Sand Park"], near: { K1: [442, 0, 332, 32000], K2: [null, null, null, null], BAD: [1, 5, null, null] } };
  const res = await post(JSON.stringify({ ...report, places }), { "Content-Type": "application/json" });
  assert.equal((await res.json()).places, 2);
  const { default: api } = await import("../../../netlify/functions/places.mjs");
  const all = await (await api(new Request("https://itoured.com/api/places?all=1"))).json();
  assert.deepEqual(all.near, { K1: [442, 332], K2: [null, null] });
  const one = await (await api(new Request("https://itoured.com/api/places?id=K1"))).json();
  assert.deepEqual([one.known, one.park, one.road], [true, { name: "Sugar Sand Park", meters: 442 }, { carsPerDay: 32000, meters: 332 }]);
  assert.equal((await (await api(new Request("https://itoured.com/api/places?id=NOPE"))).json()).known, false);
});
