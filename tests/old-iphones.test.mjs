// The page's own code must load on iPhones before iOS 16.4: they can't read a regular expression with a lookbehind, and one
// anywhere in a file stops the whole page from starting.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

test("no lookbehind in the browser code", () => {
  for (const f of readdirSync("js").filter((x) => x.endsWith(".js"))) assert.doesNotMatch(readFileSync(`js/${f}`, "utf8"), /\(\?<[=!]/, `js/${f}`);
});
