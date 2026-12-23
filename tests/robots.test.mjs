import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const rules = read("robots.txt").replace(/^#.*\n/gm, "");

test("robots.txt is a plain file (no server code that can fail)", () => {
  assert.equal(existsSync(new URL("../netlify/functions/robots.mjs", import.meta.url)), false);
  assert.match(rules, /^User-agent: \*\nAllow: \/\nDisallow: \/api\/\nAllow: \/api\/idx\/starter\$\n/);
  assert.match(rules, /\nSitemap: https:\/\/itoured\.com\/sitemap\.xml\n/);
});

test("robots.txt: who is kept out of what", () => {
  assert.match(rules, /User-agent: MJ12bot\nUser-agent: AhrefsBot[\s\S]*?\nDisallow: \/\n/);
  assert.match(rules, /User-agent: GPTBot[\s\S]*?Disallow: \/api\/\nDisallow: \/homes\/\n/);
  for (const b of ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Googlebot", "Bingbot"]) assert.doesNotMatch(rules, new RegExp(`User-agent: ${b}\\b`));
});

test("the preview site gets a robots.txt that keeps every crawler out", () => {
  assert.match(read("scripts/preview.sh"), /User-agent: \*\\nDisallow: \/\\n/);
});
