import { test } from "node:test";
import assert from "node:assert/strict";
import robots from "../netlify/functions/robots.mjs";

test("robots.txt: the live site allows crawling, the preview site blocks it", async () => {
  const live = await (await robots(new Request("https://itoured.com/robots.txt"), { deploy: { context: "production" } })).text();
  assert.match(live, /Allow: \/\n/);
  assert.match(live, /Sitemap: /);
  const local = await (await robots(new Request("http://localhost/robots.txt"))).text();
  assert.match(local, /Allow: \/\n/);
  for (const c of ["branch-deploy", "deploy-preview"]) {
    const prev = await (await robots(new Request("https://preview--x.netlify.app/robots.txt"), { deploy: { context: c } })).text();
    assert.equal(prev, "User-agent: *\nDisallow: /\n");
  }
});
