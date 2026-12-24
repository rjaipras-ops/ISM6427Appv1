// Where an error on the live site is in the code: the live files are made smaller (scripts/build-site.mjs), so the line
// in an error report (Admin > Site health) is a line of the smaller file. This lists the original lines it holds.
//   node scripts/where.mjs js/app.js 812 [commit]      (the commit that was live; default: the files here)
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { SourceMap } from "node:module";
import { pathToFileURL } from "node:url";
import { transformSync } from "esbuild";
import { optionsFor } from "./build-site.mjs";

/** The original line numbers that ended up in `line` of the smaller file. */
export function originalLines(file, src, line) {
  const { code, map } = transformSync(src, { ...optionsFor(file), sourcefile: file, sourcemap: "external" });
  const sm = new SourceMap(JSON.parse(map)), text = code.split("\n")[line - 1] || "", out = new Set();
  for (let c = 0; c < text.length; c++) { const e = sm.findEntry(line - 1, c); if (e.generatedLine === line - 1 && e.originalLine != null) out.add(e.originalLine + 1); }
  return [...out].sort((a, b) => a - b);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, line, commit] = process.argv.slice(2);
  if (!file || !line) { console.log("node scripts/where.mjs js/app.js 812 [commit]"); process.exit(1); }
  const f = file.replace(/^\//, ""), src = commit ? execFileSync("git", ["show", `${commit}:${f}`], { encoding: "utf8", maxBuffer: 1e8 }) : readFileSync(f, "utf8");
  const lines = src.split("\n");
  for (const n of originalLines(f, src, Number(line))) console.log(`${f}:${n}  ${lines[n - 1].trim().slice(0, 160)}`);
}
