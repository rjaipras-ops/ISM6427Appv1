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
