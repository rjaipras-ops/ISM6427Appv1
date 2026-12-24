// Every page script can at least be read: some load only when a screen opens, so a slip in one shows nowhere else.
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
test("no page script has a syntax error", () => {
  const dir = fileURLToPath(new URL("../js/", import.meta.url));
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) {
    const r = spawnSync(process.execPath, ["--input-type=module", "--check", "-"], { encoding: "utf8", input: readFileSync(dir + f, "utf8") });
    assert.equal(r.status, 0, `${f}: ${r.stderr.slice(0, 300)}`);
  }
});
