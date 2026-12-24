// Run by Netlify before it publishes (netlify.toml "command"): makes the page's scripts and styles smaller, in place and
// under the same names, by dropping comments, spaces and long names. The files in the repository stay as written.
//   node scripts/build-site.mjs <folder>     the same on a copy, to test it: cp -r . /tmp/site && node scripts/build-site.mjs /tmp/site
// It must never stop a deploy: a file that can't be made smaller is published as it is.
// Error reports then name lines of the smaller file: node scripts/where.mjs js/app.js <line> gives the original ones.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Older iPhones too (iOS 13.4): newer syntax is written the long way. Lines are kept short so a line number still says where. */
export const optionsFor = (file) => (file.endsWith(".css")
  ? { loader: "css", minify: true, target: ["safari13", "chrome87", "firefox78"], legalComments: "none" }
  : { loader: "js", format: "esm", minify: true, target: "es2020", legalComments: "none", lineLimit: 240, charset: "utf8" });
export const filesOf = (root) => ["js", "css"].flatMap((d) => readdirSync(join(root, d)).filter((f) => /\.(js|css)$/.test(f)).map((f) => `${d}/${f}`));

export async function build(root, log = console.log) {
  const { transformSync } = await import("esbuild");
  let before = 0, after = 0;
  for (const f of filesOf(root)) {
    const path = join(root, f), src = readFileSync(path, "utf8");
    before += src.length; after += src.length;
    try {
      const { code } = transformSync(src, { ...optionsFor(f), sourcefile: f, logLevel: "silent" });
      if (!code.trim() || code.length >= src.length) continue;
      writeFileSync(path, code);
      after += code.length - src.length;
    } catch (e) { log(`build-site: ${f} published as it is (${String(e.message).slice(0, 200)})`); }
  }
  log(`build-site: scripts and styles ${Math.round(before / 1000)} KB -> ${Math.round(after / 1000)} KB`);
  return { before, after };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] || (process.env.NETLIFY ? "." : null);
  if (!root) console.log("build-site: only on Netlify, or give a folder that is a copy of the site.");
  else await build(root).catch((e) => console.log(`build-site: skipped, files published as they are (${String(e.message).slice(0, 200)})`));
}
