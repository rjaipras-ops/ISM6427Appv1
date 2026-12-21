import { test } from "node:test";
import assert from "node:assert/strict";
import robots from "../netlify/functions/robots.mjs";

test("robots.txt: the live site allows crawling, the preview site blocks it", async () => {
  const live = await (await robots(new Request("https://itoured.com/robots.txt"), { deploy: { context: "production" } })).text();
  assert.match(live, /Allow: \/\n/);
  assert.match(live, /Sitemap: /);
  // SEO tool crawlers kept out; AI training crawlers kept off listing pages only; search and lookup bots allowed
  assert.match(live, /User-agent: MJ12bot\nUser-agent: AhrefsBot[\s\S]*?\nDisallow: \/\n/);
  assert.match(live, /User-agent: GPTBot[\s\S]*?Disallow: \/api\/\nDisallow: \/homes\/\n/);
  for (const b of ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Googlebot", "Bingbot"]) assert.doesNotMatch(live, new RegExp(`User-agent: ${b}\\b`));
  const local = await (await robots(new Request("http://localhost/robots.txt"))).text();
  assert.match(local, /Allow: \/\n/);
  for (const c of ["branch-deploy", "deploy-preview"]) {
    const prev = await (await robots(new Request("https://preview--x.netlify.app/robots.txt"), { deploy: { context: c } })).text();
    assert.equal(prev, "User-agent: *\nDisallow: /\n");
  }
});
