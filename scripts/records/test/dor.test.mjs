// The DOR portal sometimes fails a request. The daily job then has to fall back to the zip cached
// from an earlier run (the Actions cache keeps only the zips, not the unzipped CSVs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ensureCountyCsv, listRollFiles } from "../sources/dor.mjs";

const hasZip = (() => { try { execFileSync("zip", ["-v"], { stdio: "ignore" }); return true; } catch { return false; } })();

test("listRollFiles retries a failed request before giving up", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls < 3) throw new Error("socket hang up");
    return new Response(JSON.stringify({ value: [{ Name: "Broward 16 Final NAL 2026.zip" }] }), { status: 200 });
  });
  const files = await listRollFiles("NAL", "2026F", { waitMs: 1 });
  assert.equal(calls, 3);
  assert.equal(files[0].Name, "Broward 16 Final NAL 2026.zip");
});

test("listRollFiles throws after the last attempt", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("busy", { status: 503 }));
  await assert.rejects(listRollFiles("NAL", "2026F", { attempts: 2, waitMs: 1 }), /HTTP 503/);
});

test("ensureCountyCsv unzips the cached zip when the portal lists nothing and the CSV is gone", { skip: !hasZip && "zip not installed" }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "dor-"));
  // What the Actions cache restores: the zip and its meta file, but not the unzipped folder.
  const src = await mkdtemp(join(tmpdir(), "dor-src-"));
  await writeFile(join(src, "NAL16F202601.csv"), "CO_NO,PARCEL_ID\n16,123\n");
  const zip = join(dir, "NAL-16-2026F.zip");
  execFileSync("zip", ["-q", "-j", zip, join(src, "NAL16F202601.csv")]);
  const missingCsv = join(dir, "NAL-16-2026F", "NAL16F202601.csv");
  await writeFile(join(dir, "NAL-16-2026.meta.json"), JSON.stringify({ name: "Broward 16 Final NAL 2026.zip", roll: "2026F", timeLastModified: "2026-10-05T00:00:00Z", zip, csv: missingCsv }));

  t.mock.method(globalThis, "fetch", async () => new Response("not found", { status: 404 }));
  const csv = await ensureCountyCsv("Broward", "NAL", 2026, dir);
  assert.equal(csv, missingCsv);
  assert.match(await readFile(csv, "utf8"), /16,123/);
});

test("ensureCountyCsv says so when nothing is listed and nothing is cached", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "dor-"));
  t.mock.method(globalThis, "fetch", async () => new Response("not found", { status: 404 }));
  await assert.rejects(ensureCountyCsv("Broward", "NAL", 2026, dir), /none cached/);
});
