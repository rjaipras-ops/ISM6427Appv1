// The AI search's lookups (lib/search-tools.mjs), the description safety net, and the second look that can
// call them (lib/reasoner.mjs reasonWithTools), for Groq and Gemini. Made-up listings and a stand-in AI server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Stand-in for Gemini and Groq: answers from a queue of raw response bodies, records every request.
const queue = [], seen = [];
const mock = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    seen.push({ url: req.url, body: JSON.parse(body) });
    const [status, out] = queue.shift() || [500, {}];
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out));
  });
});
const groqText = (obj) => ({ choices: [{ message: { content: JSON.stringify(obj) } }] });
const groqCalls = (...calls) => ({ choices: [{ message: { content: "", tool_calls: calls.map(([name, args], i) => ({ id: `c${i}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) } }] });
const geminiText = (obj) => ({ candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: JSON.stringify(obj) }] } }] });

let T, R, AI;
const home = (id, over = {}) => ({
  ListingId: id, MlsNumber: id, ListPrice: 400000, StreetAddress: `${id} Main St`, City: "Boca Raton", PostalCode: "33431", County: "Palm Beach",
  Neighborhood: "", Latitude: 26.35, Longitude: -80.1, BedroomsTotal: 3, BathroomsTotalInteger: 2, LivingArea: 1500, PropertyType: "Single Family",
  demo: { StandardStatus: "Active", DaysOnMarket: 5, YearBuilt: 1990, AssociationFee: 0 }, ...over,
});
before(async () => {
  await new Promise((r) => mock.listen(0, r));
  const base = `http://127.0.0.1:${mock.address().port}`;
  Object.assign(process.env, { GEMINI_API_BASE: base, GROQ_API_BASE: base, GEMINI_API_KEY: "g", IDX_CACHE_DIR: mkdtempSync(join(tmpdir(), "search-tools-")) });
  delete process.env.GROQ_API_KEY;
  const S = await import("../netlify/lib/store.mjs");
  const { toRow } = await import("../netlify/lib/index-format.mjs");
  const { RemarksWriter } = await import("../netlify/lib/remarks.mjs");
  const homes = [
    home("A1", { demo: { StandardStatus: "Active", DaysOnMarket: 5 } }),
    home("A2", { City: "Miami", County: "Miami-Dade", PropertyType: "Condo" }),
    home("A3", { ListPrice: 900000 }),
    home("A4", { City: "Delray Beach" }),
  ];
  await S.setJSON("index", Object.fromEntries(homes.map((h) => [h.ListingId, toRow(h)])));
  await S.setState({ ...(await S.getState()), version: 3, mode: "live" });
  const w = new RemarksWriter();
  await w.set("A1", "Seller financing available! Assumable FHA loan at 3.5%.");
  await w.set("A2", "Owner financing considered. Boat lift and summer kitchen.");
  await w.set("A3", "Loan is not assumable. Brand new roof.");
  await w.set("A4", "Turnkey home with a summer kitchen.");
  await w.flush();
  T = await import("../netlify/lib/search-tools.mjs");
  R = await import("../netlify/lib/reasoner.mjs");
  AI = await import("../netlify/lib/ai-search.mjs");
});
after(() => mock.close());

test("count_descriptions: listings whose description uses each phrase", async () => {
  const r = await T.countDescriptions(["seller financing", "owner financing", "lease option", "x"]);
  assert.deepEqual(r.byPhrase, { "seller financing": 1, "owner financing": 1, "lease option": 0 });
  assert.equal(r.total, 2);
});

test("count_homes: the site's own filter rules on the server's listings", async () => {
  assert.equal((await T.countHomes({})).count, 4);
  assert.equal((await T.countHomes({ q: "Boca Raton" })).count, 2); // A1, A3
  assert.equal((await T.countHomes({ priceMax: 500000, types: ["Single Family"] })).count, 2); // A1, A4
  assert.equal((await T.countHomes({ keyword: "summer kitchen" })).count, 2);
  assert.equal((await T.countHomes({ assumable: true })).count, 1); // A3 says "not assumable"
  const s = await T.countHomes({ q: "Boca Raton", schoolGrade: "A", parkMax: 800 });
  assert.equal(s.count, 2);
  assert.deepEqual(s.notCounted, ["schoolGrade", "parkMax"]);
});

test("safety net: a wish the AI gave up on is looked up in the descriptions", async () => {
  const r = await T.descriptionSafetyNet({ patch: { q: "Boca Raton" }, unsupported: ["homes with a summer kitchen"], ideas: [] });
  assert.deepEqual(r.patch, { q: "Boca Raton", softQ: "summer kitchen", softLabel: "homes with a summer kitchen" });
  assert.equal(r.net, true);
  // Nothing mentions it, a "no X" wish, a beach or a fair-housing topic: unchanged.
  for (const w of ["wine cellar", "no carpet", "near the beach", "safe neighborhood"]) {
    const x = { patch: {}, unsupported: [w], ideas: [] };
    assert.equal(await T.descriptionSafetyNet(x), x, w);
  }
  // The AI's own phrases win.
  const own = { patch: { softQ: "office|den", softLabel: "home office" }, unsupported: ["summer kitchen"] };
  assert.equal(await T.descriptionSafetyNet(own), own);
});

test("Groq second look: looks up the descriptions, then answers with phrases that listings use", async () => {
  process.env.GROQ_API_KEY = "q";
  seen.length = 0;
  queue.push([200, geminiText({ unsupported: [{ wish: "seller financing", needs: "financing terms" }] })]); // fast model gives up
  queue.push([200, groqCalls(["count_descriptions", { phrases: ["seller financing", "owner financing", "owner will hold"] }], ["count_homes", { filters_json: "{\"q\":\"Boca Raton\"}" }])]);
  queue.push([200, groqText({ phrases: ["seller financing", "owner financing"], phrasesFor: "seller financing", unsupported: [{ wish: "seller financing", needs: "financing terms" }] })]);
  const r = await AI.aiSearch("homes with seller financing", "1.2.3.4");
  assert.equal(r.ok, true);
  assert.equal(r.second, true);
  assert.deepEqual(r.patch, { softQ: "seller financing|owner financing", softLabel: "seller financing" });
  assert.equal(seen.length, 3);
  const first = seen[1].body, second = seen[2].body;
  assert.deepEqual(first.tools.map((t) => t.function.name), ["count_descriptions", "count_homes"]);
  assert.match(first.messages[0].content, /LOOKUPS/);
  // The lookups' answers went back to the model.
  const toolMsgs = second.messages.filter((m) => m.role === "tool").map((m) => JSON.parse(m.content));
  assert.deepEqual(toolMsgs[0].byPhrase, { "seller financing": 1, "owner financing": 1, "owner will hold": 0 });
  assert.equal(toolMsgs[1].count, 2);
  const status = await R.reasonerStatus();
  assert.equal(status.last.ok, true);
  assert.equal(status.last.lookups, 2);
  delete process.env.GROQ_API_KEY;
});

test("Gemini second look: function calls, thought signatures passed back, then the answer", async () => {
  seen.length = 0;
  queue.push([200, geminiText({ types: ["Single Family"], unsupported: ["boat lift"] })]);
  queue.push([200, { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [
    { functionCall: { name: "count_descriptions", args: { phrases: ["boat lift"] } }, thoughtSignature: "sig-1" }] } }] }]);
  queue.push([200, geminiText({ keyword: "lift", phrases: ["boat lift"], phrasesFor: "boat lift" })]);
  const r = await AI.aiSearch("home with a boat lift", "1.2.3.5");
  assert.equal(r.second, true);
  assert.deepEqual(r.patch, { keyword: "lift", softQ: "boat lift", softLabel: "boat lift" });
  const g1 = seen[1].body, g2 = seen[2].body;
  assert.match(seen[1].url, /gemini-3\.8-flash/);
  assert.equal(g1.tools[0].functionDeclarations[0].parameters.type, "OBJECT");
  assert.equal(g1.tools[0].functionDeclarations[0].parameters.properties.phrases.items.type, "STRING");
  assert.equal(g1.generationConfig.responseMimeType, undefined); // not allowed with function calling
  assert.equal(g2.contents[1].parts[0].thoughtSignature, "sig-1");
  assert.deepEqual(g2.contents[2].parts[0].functionResponse.response.result.byPhrase, { "boat lift": 1 });
});

test("if the lookups fail, the plain second look still answers", async () => {
  seen.length = 0;
  queue.push([200, geminiText({ unsupported: ["summer kitchen"] })]);
  for (let i = 0; i < 3; i++) queue.push([400, { error: { message: "tools not supported" } }]); // each Gemini model refuses tools
  queue.push([200, geminiText({ phrases: ["summer kitchen", "outdoor kitchen"], phrasesFor: "summer kitchen" })]); // plain call
  const r = await AI.aiSearch("summer kitchen", "1.2.3.6");
  assert.equal(r.second, true);
  assert.deepEqual(r.patch, { softQ: "summer kitchen|outdoor kitchen", softLabel: "summer kitchen" });
  assert.equal(seen.at(-1).body.tools, undefined);
});

test("no second look possible: the safety net still finds homes whose description mentions the wish", async () => {
  process.env.REASONER_DAILY_LIMIT = "1"; // already used today by the tests above
  seen.length = 0;
  queue.push([200, geminiText({ q: "Boca Raton", unsupported: [{ wish: "seller financing", needs: "financing terms" }] })]);
  const r = await AI.aiSearch("seller financing in Boca Raton", "1.2.3.7");
  assert.equal(seen.length, 1);
  assert.deepEqual(r.patch, { q: "Boca Raton", softQ: "seller financing", softLabel: "seller financing" });
  assert.equal(r.net, true);
  delete process.env.REASONER_DAILY_LIMIT;
});

test("code checks: no 55+ filter from the buyer's own age, no home type nobody asked for", async () => {
  const g = AI.guardPatch;
  assert.deepEqual(g({ seniorOnly: true, types: ["Condo"] }, "I'm 70 and retired, looking for a condo"), { types: ["Condo"] });
  assert.deepEqual(g({ seniorOnly: true }, "55+ community in Boynton Beach"), { seniorOnly: true });
  assert.deepEqual(g({ seniorOnly: true }, "retirement community with a pool"), { seniorOnly: true });
  assert.deepEqual(g({ seniorOnly: true }, "comunidad de jubilados"), { seniorOnly: true });
  assert.deepEqual(g({ seniorOnly: true }, "my parents are seniors"), {});
  assert.deepEqual(g({ types: ["Single Family"], waterfront: true }, "waterfront home with a boat dock"), { waterfront: true });
  assert.deepEqual(g({ types: ["Single Family"] }, "house with a summer kitchen"), { types: ["Single Family"] });
  assert.deepEqual(g({ types: ["Multi-Family"] }, "investment property for a 1031 exchange"), { types: ["Multi-Family"] });
  assert.deepEqual(g({ types: ["Land"] }, "5 acres in Loxahatchee"), { types: ["Land"] });
  assert.deepEqual(g({ types: ["Single Family"] }, "casa con piscina"), { types: ["Single Family"] });
  // Chat: the type came from an earlier message or the filters already on.
  assert.deepEqual(g({ types: ["Condo"], pool: true }, ["condos in Miami", "add a pool"]), { types: ["Condo"], pool: true });
  assert.deepEqual(g({ types: ["Condo"], pool: true }, ["add a pool"], { types: ["Condo"] }), { types: ["Condo"], pool: true });
});

test("AI search applies the code checks to the model's answer", async () => {
  seen.length = 0;
  queue.push([200, geminiText({ types: ["Condo"], seniorOnly: true })]);
  const r = await AI.aiSearch("I'm 70 and retired, looking for a condo", "1.2.3.8");
  assert.deepEqual(r.patch, { types: ["Condo"] });
});

test("code checks: a keyword for something the buyer wants to avoid is dropped", async () => {
  const g = AI.guardPatch;
  assert.deepEqual(g({ keyword: "carpet" }, "no carpet"), {});
  assert.deepEqual(g({ keyword: "carpet", pool: true }, "pool home without any carpet"), { pool: true });
  assert.deepEqual(g({ softQ: "carpet|carpeting", softLabel: "carpet" }, "I don't want carpet, no carpeting please"), {});
  assert.deepEqual(g({ keyword: "renovated" }, "renovated home, no HOA"), { keyword: "renovated" });
  assert.deepEqual(g({ keyword: "alfombra" }, "casa sin alfombra"), {});
});

test("every filter the AI can send is one the page knows (otherwise the page reloads for an update)", async () => {
  const F = await import("../js/filters.js");
  const known = new Set(Object.keys(F.defaults()));
  const all = { q: "Miami", counties: ["Broward"], types: ["Condo"], stories: "single", viewKind: "ocean", commuteQ: "Downtown Miami", commuteMin: 30,
    commuteMode: "drive", schoolGrade: "A", schoolLevel: "high", sort: "priceAsc", keyword: "dock", phrases: ["boat lift"], phrasesFor: "boat lift" };
  for (const k of ["priceMin", "priceMax", "payMax", "bedsMin", "bathsMin", "sqftMin", "sqftMax", "lotMin", "lotMax", "yearMin", "yearMax", "hoaMax", "garageMin", "domMax", "cutMin", "parkMax"]) all[k] = k === "parkMax" ? 800 : k.startsWith("year") ? 2000 : k === "cutMin" ? 5 : 3;
  const src = (await import("node:fs")).readFileSync(new URL("../netlify/lib/ai-search.mjs", import.meta.url), "utf8");
  const bools = JSON.parse(src.match(/const BOOLS = (\[[\s\S]*?\]);/)[1].replace(/\s+/g, " "));
  for (const b of bools) all[b] = true;
  const { patch } = AI.sanitize(all);
  assert.ok(Object.keys(patch).length > 40);
  assert.deepEqual(Object.keys(patch).filter((k) => !known.has(k)), []);
});
