// The sign-in secret when Netlify's storage doesn't answer (found Dec 24, 2026): the failed read was remembered, so on that
// server everyone looked signed out until it was replaced, and the page believed it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BlobsServer } from "@netlify/blobs/server";

delete process.env.SESSION_SECRET;
const real = globalThis.fetch, server = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), "blobs-")), token: "t", port: 0 });
const { port } = await server.start(), url = `http://localhost:${port}`;
let down = false;
globalThis.fetch = async (u, o) => (down ? new Response("no", { status: 403 }) : real(u, o));
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, siteID: "site", token: "t", primaryRegion: "us-east-2" })).toString("base64");
after(async () => { globalThis.fetch = real; await server.stop(); });
const A = await import("../netlify/lib/auth.mjs");
const me = (await import("../netlify/functions/auth-me.mjs")).default;
const req = (cookie) => new Request("https://itoured.com/api/auth/me", { headers: cookie ? { cookie } : {} });

test("one failed read of the storage is an error to try again, and forgotten once the storage answers", async () => {
  down = true;
  await assert.rejects(me(req("toured_session=a.b"))); // the page asks again
  assert.deepEqual(await (await me(req())).json(), { user: null }); // a visitor needs no storage at all
  down = false;
  const cookie = (await A.sessionCookie(req(), { id: "g_1", displayName: "Ana B.", email: "a@b.c" })).split(";")[0];
  assert.equal((await A.sessionUser(req(cookie)))?.id, "g_1");
  assert.equal(await A.sessionUser(req("toured_session=a.b")), null); // a made-up one is nobody
});
