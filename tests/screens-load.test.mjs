// Every page script can at least be read: some load only when a screen opens, so a slip in one shows nowhere else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
test("no page script has a syntax error", () => {
  const dir = new URL("../js/", import.meta.url).pathname;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) {
    const r = spawnSync(process.execPath, ["--experimental-default-type=module", "--check", dir + f], { encoding: "utf8" });
    assert.equal(r.status, 0, `${f}: ${r.stderr.slice(0, 300)}`);
  }
});
