// Minimal reader for the first worksheet of an .xlsx file, enough for the Florida DOE school grades
// spreadsheet: unzips with the system `unzip` (as the DOR files do) and reads shared strings and
// cell values from the XML. No formulas, dates or styles: every cell comes back as text.

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

const decode = (s) => s
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, "&");

async function entry(path, name) {
  // Bounded in size and time, so a damaged or hostile file can't stall the daily job.
  const { stdout } = await run("unzip", ["-p", path, name], { maxBuffer: 64 * 1024 * 1024, timeout: 60000, encoding: "utf8" });
  return stdout;
}

/** Column letters ("A", "BC") to a zero-based index. */
export function colIndex(ref) {
  const letters = ref.match(/^[A-Z]+/)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Shared strings and sheet XML to rows (arrays of text, gaps filled with ""). */
export function parseSheet(sharedXml, sheetXml) {
  const shared = [];
  for (const si of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    shared.push(decode([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  }
  const rows = [];
  for (const row of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], inner = c[2] || "";
      const ref = attrs.match(/\br="([A-Z]+)\d+"/);
      if (!ref) continue;
      const type = (attrs.match(/\bt="(\w+)"/) || [])[1];
      let value = "";
      if (type === "inlineStr") value = decode([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""));
      else {
        const v = inner.match(/<v>([\s\S]*?)<\/v>/);
        if (v) value = type === "s" ? shared[Number(v[1])] ?? "" : decode(v[1]);
      }
      cells[colIndex(ref[1])] = value;
    }
    rows.push(Array.from(cells, (v) => (v ?? "").trim()));
  }
  return rows;
}

/** Rows of the workbook's first sheet. */
export async function readFirstSheet(path) {
  const shared = await entry(path, "xl/sharedStrings.xml").catch(() => "");
  const sheet = await entry(path, "xl/worksheets/sheet1.xml");
  return parseSheet(shared, sheet);
}
