// "Assumable loan": a description-based filter (the MLS feed has no financing field), the search box's
// wording, and the AI's filter list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "assumable-"));
const F = await import("../js/filters.js");
const { parseSearch } = await import("../js/nlsearch.js");
const { sanitize } = await import("../netlify/lib/ai-search.mjs");

const home = (id) => ({ ListingId: id, ListPrice: 400000, PropertyType: "Residential", Latitude: 26.1, Longitude: -80.1, demo: { StandardStatus: "Active" } });

test("assumable filter: only homes whose description says so; none until the descriptions are checked", () => {
  const f = { ...F.defaults(), assumable: true };
  assert.equal(F.matches(home("a"), f), false); // not loaded yet
  F.setPhraseKeys("assumable", new Set(["a"]));
  assert.equal(F.matches(home("a"), f), true);
  assert.equal(F.matches(home("b"), f), false);
  assert.equal(F.matches(home("b"), F.defaults()), true);
  assert.deepEqual(F.chipsFor(f).map((c) => c.label), ["Description: assumable loan"]);
  assert.ok(F.PHRASE_FILTERS.assumable.yes.includes("assumable"));
  assert.ok(F.PHRASE_FILTERS.assumable.no.includes("not assumable"));
  assert.equal(F.fromQuery(F.toQuery(f)).assumable, true);
});

test("search box: assumable wording in English and Spanish, with no leftover keyword", () => {
  for (const t of ["homes with an assumable loan", "assumable FHA mortgage", "assumable 3.5% fha loan", "take over the seller's low rate mortgage",
    "I want to assume the loan", "VA assumable", "casa con hipoteca asumible", "préstamo asumible"]) {
    const { patch } = parseSearch(t, { cities: [], counties: [] });
    assert.equal(patch.assumable, true, t);
    assert.equal(patch.keyword, undefined, t);
  }
  assert.deepEqual(parseSearch("assumable loan 3 beds under 500k", { cities: [], counties: [] }).patch, { bedsMin: 3, priceMax: 500000, assumable: true });
  assert.equal(parseSearch("3 beds under 500k", { cities: [], counties: [] }).patch.assumable, undefined);
});

test("AI search keeps the assumable filter", () => {
  assert.equal(sanitize({ assumable: true }).patch.assumable, true);
});
