// The Dec 23 2026 audit, browser side: a review is never "posted" to the browser only, signing out takes everything of
// the account off the device, and accounts sharing a device never mix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sameHome } from "../js/homekey.js";
import { voiceWanted } from "../js/journal.js";

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
globalThis.location = { hostname: "itoured.com", search: "", hash: "" };
const json = (o, status = 200) => Response.json(o, { status });
// The server: its session cookie, and what it was asked.
const srv = { user: null, down: new Set(), calls: [], reviews: [], saved: {} };
globalThis.fetch = async (path, o = {}) => {
  const as = o.headers?.["X-iToured-User"], body = o.body && JSON.parse(o.body);
  srv.calls.push({ path, method: o.method || "GET", as, body });
  if (srv.down.has("all") || srv.down.has(path)) return new Response("bad", { status: 502 });
  const who = srv.user && (!as || as === srv.user.id) ? srv.user : null;
  if (path === "/api/auth/config") return json({ googleClientId: "g" });
  if (path === "/api/auth/me") return json({ user: srv.user });
  if (path === "/api/auth/logout") { srv.user = null; return json({ ok: true }); }
  if (path === "/api/auth/dev") { srv.user = { id: body.email, displayName: body.name }; return json({ user: srv.user }); }
  if (path === "/api/reviews" && !body) return json({ reviews: srv.reviews.filter((r) => r.status === "published" || r.userId === srv.user?.id), reviewsDisabled: srv.off || [] });
  if (!who) return json({ error: "Sign in first." }, 401);
  if (path === "/api/reviews") { const r = { ...body, id: `r${srv.reviews.length}`, userId: who.id, status: "published", createdAt: "2026-12-23" }; srv.reviews.push(r); return json({ review: r }, 201); }
  if (path === "/api/saved") { const s = (srv.saved[who.id] ||= { ids: [], searches: [] }); if (body) { s.ids = [...new Set([...s.ids, ...(body.add || [])])]; s.searches = [...new Set([...(body.addSearches || []), ...s.searches])]; } return json(s); }
  if (path === "/api/journal") return json({ tours: body.tours });
  return json({ error: "?" }, 404);
};
const old = { id: "x1", listingId: "L5", address: "5 Main St, Miami, FL 33101", title: "Quiet street, big yard", tour: { date: new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10), type: "open_house" }, ratings: { overall: 4 } };
kept.set("toured.user", JSON.stringify({ id: "made-up", displayName: "Demo" }));
kept.set("toured.reviews.sfl", JSON.stringify([old, { ...old, id: "s", sample: true }]));

const store = await import("../js/store.js");
const listing = { ListingId: "L1", UnparsedAddress: "1 Main St, Miami, FL 33101", PostalCode: "33101" };
const input = { certified: true, tourType: "open_house", tourDate: new Date(Date.now() - 864e5).toISOString().slice(0, 10), ratings: { overall: 4 }, title: "A good solid home here" };

test("the review service is down: no demo, no made-up account, nothing 'posted' to the browser", async () => {
  srv.down.add("all");
  await store.initBackend();
  assert.equal(store.isRemote(), true);
  assert.equal(store.getUser(), null);
  assert.equal(store.reviewsLoaded(), false);
  assert.equal(kept.has("toured.user"), false);
  await assert.rejects(store.addReview(input, { listing, user: { id: "a" } }), /wasn't posted/);
  assert.equal(store.getAllReviews().length, 0);
  srv.down.clear();
  assert.equal(await store.connect(), true); // it's back
  assert.equal(store.authConfig().googleClientId, "g");
});

test("reviews that were only ever kept in the browser are found, and gone once posted", () => {
  assert.deepEqual(store.strandedReviews().map((r) => r.id), ["x1"]);
  store.dropStranded("x1");
  assert.equal(store.strandedReviews().length, 0);
  assert.equal(kept.has("toured.reviews.sfl"), false);
});

test("signing out: saved homes and searches, the draft and unpublished reviews stay with the account", async () => {
  await store.signIn({ displayName: "Ana", email: "ana" });
  srv.reviews.push({ id: "p", listingId: "L2", userId: "ana", status: "pending", createdAt: "2026-12-22", ratings: { overall: 3 } });
  await store.reloadReviews();
  assert.equal(store.getAllReviews().length, 1);
  store.toggleSaved("L7"); store.setSearchSaved("q=secret", true); store.saveDraft({ home: listing, fields: { title: "secret" } });
  assert.equal(await store.signOut(), true);
  assert.deepEqual([...store.getSaved()], []); assert.deepEqual(store.getSavedSearches(), []);
  assert.equal([...kept.entries()].some(([k, v]) => /secret|L7/.test(k + v)), false);
  assert.equal(store.getAllReviews().length, 0);
  assert.deepEqual(srv.saved.ana, { ids: ["L7"], searches: ["q=secret"] }); // still theirs
  await store.signIn({ displayName: "Bob", email: "bob" });
  await store.syncSaved();
  assert.deepEqual(srv.saved.bob, { ids: [], searches: [] });
});

test("a sign-out the server never got: signed out here anyway, and finished when it answers", async () => {
  srv.down.add("/api/auth/logout");
  assert.equal(await store.signOut(), false);
  assert.equal(store.getUser(), null);
  assert.equal(srv.user.id, "bob"); // the cookie is still there
  await store.connect(); // a new visit asks again: still not signed in
  assert.equal(store.getUser(), null);
  srv.down.clear();
  await store.connect();
  assert.equal(srv.user, null);
  assert.equal(store.authReady(), true);
});

test("another account in another tab: nothing goes to it", async () => {
  await store.signIn({ displayName: "Ana", email: "ana" });
  srv.user = { id: "bob", displayName: "Bob" }; // signed in from the other tab
  store.toggleSaved("L9");
  await store.syncSaved();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(srv.saved.bob.ids, []);
  assert.equal(store.getUser().id, "bob"); // the page now shows who is really signed in
});

test("homes with reviews turned off get no rating on their card", async () => {
  srv.reviews = [{ id: "a", listingId: "L1", address: listing.UnparsedAddress, userId: "bob", status: "published", turnedOff: true, createdAt: "2026-12-22", ratings: { overall: 5 } },
    { id: "b", listingId: "L3", address: "3 Main St, Miami, FL 33101", userId: "c", status: "published", createdAt: "2026-12-22", ratings: { overall: 5 } }];
  srv.off = ["M3"];
  await store.reloadReviews();
  const l3 = { ListingId: "L3", MlsNumber: "M3", UnparsedAddress: "3 Main St, Miami, FL 33101", PostalCode: "33101" };
  assert.deepEqual(Object.keys(store.getReviewSummaries([listing, l3])), []);
  srv.off = [];
  await store.reloadReviews();
  assert.deepEqual(Object.keys(store.getReviewSummaries([listing, l3])), ["L3"]);
});

test("tour notes go into a review only for the same home, unit included", () => {
  const a = "100 Ocean Drive #4B, Miami Beach, FL 33139";
  for (const b of ["100 Ocean Dr Unit 4B, Miami Beach, FL 33139", "100 OCEAN DR, UNIT 4B, MIAMI BEACH 33139", "100 Ocean Dr 4b"]) assert.equal(sameHome(a, b), true, b);
  for (const b of ["100 Ocean Dr #5B, Miami Beach, FL 33139", "100 Ocean Dr, Miami Beach, FL 33139", "100 Ocean Dr #4B, Miami, FL 33101", "101 Ocean Dr #4B, Miami Beach, FL 33139", ""]) assert.equal(sameHome(a, b), false, b);
});

test("a voice note goes only to the account it was recorded on, and never brings back a removed home", async () => {
  const job = { who: "ana", at: 1000 };
  assert.equal(voiceWanted(job, "ana"), true);
  for (const other of ["bob", undefined]) assert.equal(voiceWanted(job, other), false);
  assert.equal(voiceWanted(job, "ana", 1500), false); // removed after the recording started
  assert.equal(voiceWanted(job, "ana", 500), true); // removed earlier, then added again
  const since = Date.now();
  store.putTour({ id: "T1", address: "a", note: "x" });
  assert.equal(store.tourGoneSince("T1", since), false);
  store.putTour({ id: "T1", gone: true });
  assert.equal(store.tourGoneSince("T1", since), true);
});
