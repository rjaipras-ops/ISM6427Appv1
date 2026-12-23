// The second audit (Dec 23 2026), browser side: people sharing a device never get each other's things, a change made
// while an earlier one is on its way is sent too, and two devices never overwrite each other's notes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.IDX_CACHE_DIR = mkdtempSync(join(tmpdir(), "audit2a-"));
const { saveTours, getTours } = await import("../netlify/lib/journal.mjs");
const { updateSaved, getSavedIds, updateSavedSearches, getSavedSearches } = await import("../netlify/lib/saved.mjs");

/* ---------- one browser: its storage, which every page (tab, new visit) shares ---------- */
const kept = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: (k) => { kept.delete(k); } },
  { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: (_, k) => (kept.has(k) ? { value: kept.get(k), enumerable: true, configurable: true } : undefined) });
Object.defineProperty(globalThis, "location", { value: { hostname: "itoured.com", search: "", hash: "" }, configurable: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/* ---------- the server: the real saving code behind a session cookie ---------- */
const srv = { user: null, down: false, slow: 0, posts: 0, reviews: [] };
globalThis.fetch = async (path, o = {}) => {
  const as = o.headers?.["X-iToured-User"], body = o.body && JSON.parse(o.body), json = (x, status = 200) => Response.json(x, { status });
  if (srv.down) throw new TypeError("offline");
  const who = srv.user && (!as || as === srv.user.id) ? srv.user : null;
  if (path === "/api/auth/config") return json({ googleClientId: "g" });
  if (path === "/api/auth/me") return json({ user: srv.user });
  if (path === "/api/auth/logout") { srv.user = null; return json({ ok: true }); }
  if (path === "/api/auth/dev") { srv.user = { id: body.email, displayName: body.name }; return json({ user: srv.user }); }
  if (path === "/api/reviews" && !body) return json({ reviews: [], reviewsDisabled: [] });
  if (!who) return json({ error: "Sign in first." }, 401);
  if (path === "/api/reviews") { srv.reviews.push({ ...body, userId: who.id }); return json({ review: { ...body, id: "r", userId: who.id, status: "published", createdAt: "2026-12-23" } }, 201); }
  if (path === "/api/saved") return json({ ids: body ? await updateSaved(who.id, body) : await getSavedIds(who.id), searches: body ? await updateSavedSearches(who.id, { add: body.addSearches, remove: body.removeSearches }) : await getSavedSearches(who.id) });
  if (path === "/api/journal") { srv.posts++; const t = await saveTours(who.id, body.tours); await wait(srv.slow); return json({ tours: t }); }
  return json({ error: "?" }, 404);
};
let n = 0;
/** A new page load in this browser. */
const visit = async () => { const s = await import(`../js/store.js?visit=${++n}`); await s.initBackend(); return s; };
const signIn = async (s, id) => { await s.signIn({ displayName: id, email: id }); await s.syncSaved(); await s.syncTours(); };
const clean = () => { kept.clear(); srv.user = null; srv.down = false; srv.slow = 0; srv.posts = 0; srv.reviews = []; };
const home = { ListingId: "L1", UnparsedAddress: "1 Main St, Miami, FL 33101", PostalCode: "33101" };
const title = (d) => d?.fields.title;
const input = { certified: true, tourType: "open_house", tourDate: new Date(Date.now() - 864e5).toISOString().slice(0, 10), ratings: { overall: 4 }, title: "A good solid home here" };

test("a session that ran out, then somebody else: nothing crosses over, and it's all back for the first person", async () => {
  clean();
  let s = await visit();
  await signIn(s, "ana1");
  s.toggleSaved("ANA-HOME"); s.setSearchSaved("q=ana", true); s.saveDraft({ home, fields: { title: "ana draft" } }); s.putTour({ id: "T1", address: "a", note: "ana note" });
  await s.syncSaved(); await s.syncTours();
  srv.user = null; // ran out between visits
  s = await visit();
  assert.deepEqual([[...s.getSaved()], s.getSavedSearches(), s.getDraft(), s.getTours()], [[], [], null, []]);
  await signIn(s, "bob1");
  assert.deepEqual([[...s.getSaved()], s.getSavedSearches(), s.getDraft(), s.getTours()], [[], [], null, []]);
  assert.deepEqual([await getSavedIds("bob1"), await getSavedSearches("bob1"), await getTours("bob1")], [[], [], []]);
  srv.user = null; s = await visit(); await signIn(s, "ana1");
  assert.deepEqual([[...s.getSaved()], s.getSavedSearches(), title(s.getDraft()), s.getTours()[0].note], [["ANA-HOME"], ["q=ana"], "ana draft", "ana note"]);
});

test("what someone did before signing in still joins their account, once", async () => {
  clean();
  let s = await visit();
  s.toggleSaved("G1"); s.setSearchSaved("q=guest", true); s.saveDraft({ home, fields: { title: "guest draft" } }); s.putTour({ id: "T2", address: "a", note: "guest note" });
  s = await visit(); // the browser was closed and opened again
  assert.deepEqual([...s.getSaved()], ["G1"]);
  await signIn(s, "cat1");
  assert.deepEqual([await getSavedIds("cat1"), await getSavedSearches("cat1"), title(s.getDraft()), (await getTours("cat1"))[0].note], [["G1"], ["q=guest"], "guest draft", "guest note"]);
  srv.user = null; s = await visit(); await signIn(s, "dan1");
  assert.deepEqual([await getSavedIds("dan1"), s.getDraft(), await getTours("dan1")], [[], null, []]);
});

test("another account signs in from another tab: this tab follows, and sends nothing to it", async () => {
  clean();
  const a = await visit(); await signIn(a, "ana2"); a.toggleSaved("A1"); await a.syncSaved();
  const b = await visit(); await b.signOut(); await signIn(b, "bob2"); b.toggleSaved("B1"); await b.syncSaved();
  assert.equal(a.getUser().id, "ana2"); // (this tab hasn't noticed)
  a.toggleSaved("A2"); a.putTour({ id: "T3", address: "a", note: "ana only" }); await a.syncTours(); await wait(30);
  assert.equal(a.getUser().id, "bob2");
  assert.deepEqual([...a.getSaved()], ["B1"]);
  assert.deepEqual([await getSavedIds("bob2"), await getTours("bob2")], [["B1"], []]);
  await b.signOut(); const c = await visit(); await signIn(c, "ana2"); // what hadn't been sent is still there for Ana
  assert.deepEqual((await getSavedIds("ana2")).sort(), ["A1", "A2"]);
  assert.equal((await getTours("ana2"))[0].note, "ana only");
});

test("a review goes up only under the account it was written on", async () => {
  clean();
  const s = await visit(); await signIn(s, "ana3");
  const ana = s.getUser();
  srv.user = null; // ran out while writing
  await assert.rejects(s.addReview(input, { listing: home, user: ana }), /no longer signed in/);
  await wait(10);
  await signIn(s, "bob3");
  await assert.rejects(s.addReview(input, { listing: home, user: ana }), /different account/);
  await assert.rejects(s.updateReview("r1", input, { listing: home, user: ana }), /different account/);
  assert.equal(srv.reviews.length, 0);
  await s.addReview(input, { listing: home, user: s.getUser() });
  assert.equal(srv.reviews[0].userId, "bob3");
});

test("notes: a window opened by one account saves to that account only", async () => {
  clean();
  const s = await visit(); await signIn(s, "ana4");
  const who = s.accountId();
  await s.signOut(); await signIn(s, "bob4");
  s.putTour({ id: "T4", address: "a", note: "ana private" }, who); // (the editor that was still open)
  await s.syncTours();
  assert.deepEqual([s.getTours(), await getTours("bob4")], [[], []]);
  await s.signOut(); await signIn(s, "ana4");
  assert.equal((await getTours("ana4"))[0].note, "ana private");
});

test("things saved before accounts were kept apart", async () => {
  const old = () => { clean(); kept.set("toured.saved", '["OLD"]'); kept.set("toured.savedSearches", '["q=old"]'); };
  old(); let s = await visit(); // nobody was ever signed in here: a guest's
  assert.deepEqual([...s.getSaved()], ["OLD"]);
  old(); srv.user = { id: "eve5" }; s = await visit(); await s.syncSaved(); // signed in
  assert.deepEqual(await getSavedIds("eve5"), ["OLD"]);
  old(); kept.set("toured.tours.ana5", '{"rows":[],"unsent":[]}'); s = await visit(); // Ana's session ran out
  assert.deepEqual([...s.getSaved()], []);
  await signIn(s, "bob5");
  assert.deepEqual(await getSavedIds("bob5"), []);
  await s.signOut(); await signIn(s, "ana5");
  assert.deepEqual([[...s.getSaved()], s.getSavedSearches()], [["OLD"], ["q=old"]]);
});

test("a home taken off on one device doesn't come back from another; offline changes arrive later", async () => {
  clean();
  let s = await visit(); await signIn(s, "fay1"); s.toggleSaved("H1"); s.toggleSaved("H2"); await s.syncSaved();
  await updateSaved("fay1", { remove: ["H1"] }); // on their phone
  s = await visit(); await s.syncSaved();
  assert.deepEqual([[...s.getSaved()], await getSavedIds("fay1")], [["H2"], ["H2"]]);
  srv.down = true; s.toggleSaved("H2"); s.toggleSaved("H3"); await s.syncSaved(); // offline
  assert.deepEqual(await getSavedIds("fay1"), ["H2"]);
  s = await visit(); // reopened, still offline: their own list, not a guest's
  assert.deepEqual([...s.getSaved()], ["H3"]);
  srv.down = false; await s.connect(); await s.syncSaved();
  assert.deepEqual(await getSavedIds("fay1"), ["H3"]);
});

/* ---------- finding 7 ---------- */
test("a note changed while the last change is on its way is sent too, and its state is told truthfully", async () => {
  clean();
  const s = await visit();
  assert.equal(s.toursKept(), "device");
  await signIn(s, "gus1"); srv.slow = 40;
  s.putTour({ id: "T1", address: "a", note: "first" });
  const one = s.syncTours(); await wait(10);
  s.putTour({ id: "T1", address: "a", note: "first, and the roof is old" });
  const two = s.syncTours();
  assert.equal(s.toursKept(), "waiting");
  assert.deepEqual(await Promise.all([one, two]), [true, true]);
  assert.equal((await getTours("gus1"))[0].note, "first, and the roof is old");
  assert.equal(s.toursKept(), "account");
  srv.down = true; s.putTour({ id: "T1", address: "a", note: "written offline" });
  assert.equal(await s.syncTours(), false);
  assert.deepEqual([s.toursKept(), s.toursWaiting()], ["waiting", 1]);
  srv.down = false; const next = await visit(); await next.syncTours(); // the page was closed; next visit
  assert.equal((await getTours("gus1"))[0].note, "written offline");
  // The page closes with a request already on its way.
  next.putTour({ id: "T1", address: "a", note: "A" }); next.syncTours(); await wait(5);
  next.putTour({ id: "T1", address: "a", note: "last words" }); await next.syncTours({ leaving: true });
  assert.equal((await getTours("gus1"))[0].note, "last words");
});

test("two devices change the same note: both texts are kept, the newest answers win", async () => {
  clean();
  const phone = await visit(); await signIn(phone, "hal1");
  phone.putTour({ id: "T1", address: "a", note: "Nice kitchen.", rating: 3 }); await phone.syncTours();
  const theirs = new Map(kept); kept.clear(); srv.user = null; // (their laptop: a browser of its own)
  const laptop = await visit(); await signIn(laptop, "hal1");
  srv.down = true; laptop.putTour({ ...laptop.getTour("T1"), note: "Nice kitchen. Loud street." }); srv.down = false;
  const laptopKept = new Map(kept); kept.clear(); for (const [k, v] of theirs) kept.set(k, v);
  await wait(5);
  phone.putTour({ ...phone.getTour("T1"), note: "Nice kitchen. Old roof.", rating: 4 }); await phone.syncTours();
  kept.clear(); for (const [k, v] of laptopKept) kept.set(k, v);
  await laptop.syncTours();
  const t = (await getTours("hal1"))[0];
  assert.match(t.note, /Old roof/); assert.match(t.note, /Loud street/); assert.equal(t.rating, 4);
  assert.equal(laptop.getTour("T1").note, t.note);
  laptop.putTour({ ...laptop.getTour("T1"), note: "Only this now." }); await laptop.syncTours(); // seen both: an ordinary change
  assert.equal((await getTours("hal1"))[0].note, "Only this now.");
});
