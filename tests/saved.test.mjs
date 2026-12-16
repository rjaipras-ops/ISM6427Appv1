import { test } from "node:test";
import assert from "node:assert/strict";
import { updateSaved, getSavedIds, MAX_SAVED } from "../netlify/lib/saved.mjs";

test("saved homes: add, remove, ignore bad ids, cap", async () => {
  const u = `t_${Date.now()}`;
  assert.deepEqual(await updateSaved(u, { add: ["A1", "B2", "A1", "../x", 5] }), ["A1", "B2"]);
  assert.deepEqual(await updateSaved(u, { remove: ["A1"], add: ["C3"] }), ["B2", "C3"]);
  assert.deepEqual(await getSavedIds(u), ["B2", "C3"]);
  const many = Array.from({ length: MAX_SAVED + 20 }, (_, i) => `L${i}`);
  const ids = await updateSaved(u, { add: many });
  assert.equal(ids.length, MAX_SAVED);
});

test("saved searches: newest first, no repeats, remove, reject odd text, cap", async () => {
  const { updateSavedSearches, getSavedSearches, MAX_SEARCHES } = await import("../netlify/lib/saved.mjs");
  const u = `s_${Date.now()}`;
  assert.deepEqual(await updateSavedSearches(u, { add: ["q=Boca+Raton", "types=Condo&payMax=2400", "<script>", "a b"] }), ["q=Boca+Raton", "types=Condo&payMax=2400"]);
  assert.deepEqual(await updateSavedSearches(u, { add: ["hideSenior=1"] }), ["hideSenior=1", "q=Boca+Raton", "types=Condo&payMax=2400"]);
  assert.deepEqual(await updateSavedSearches(u, { add: ["types=Condo&payMax=2400"] }), ["types=Condo&payMax=2400", "hideSenior=1", "q=Boca+Raton"]);
  assert.deepEqual(await updateSavedSearches(u, { remove: ["hideSenior=1"] }), ["types=Condo&payMax=2400", "q=Boca+Raton"]);
  assert.deepEqual(await getSavedSearches(u), ["types=Condo&payMax=2400", "q=Boca+Raton"]);
  const many = Array.from({ length: MAX_SEARCHES + 5 }, (_, i) => `priceMax=${i}`);
  assert.equal((await updateSavedSearches(u, { add: many })).length, MAX_SEARCHES);
});
