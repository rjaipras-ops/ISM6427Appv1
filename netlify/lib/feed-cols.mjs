// The listings file by column instead of by row (/api/idx/listings-v3, about a quarter smaller than v2): all prices
// together, all ZIP codes together... which compresses better, plus a few columns written the short way:
//   id     listing IDs are a date and time: seconds since the one before, and the rest of the digits
//   photo  photo addresses hold an ID like that too: seconds after the listing's own
//   same   a value that equals another column's (original price = price) is sent as -1
//   given  a value that follows from another column (an office's phone, a ZIP's city) is sent the first time, then -1
//   min    times as minutes
// js/decode.js colsToRows turns it back into the same rows; anything unusual makes a column stay as it is.
const ID = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d{6})0{6}$/;
const parts = (s) => { const m = ID.exec(s); if (!m) return null; const t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000; return idText(t, +m[7]) === s ? [t, +m[7]] : null; };
const idText = (sec, micros) => `${new Date(sec * 1000).toISOString().slice(0, 19).replace(/\D/g, "")}${String(micros).padStart(6, "0")}000000`;
const PHOTO = /^(.*?)(\d{26})(.*)$/;
const MIN0 = 29e6; // minutes since 1970 are written from here (early 2025)

/** { cols, enc } for rows whose repeated texts were already replaced by numbers (idx-listings.mjs dictEncode). */
export function colsEncode(fields, rows) {
  const cols = fields.map((_, i) => rows.map((r) => r[i])), enc = {}, at = (f) => fields.indexOf(f);
  const plain = cols.map((c) => c);
  const ids = at("ListingId"), idParts = ids >= 0 ? plain[ids].map((v) => (typeof v === "string" ? parts(v) : null)) : [];
  const allIds = idParts.length > 0 && idParts.every(Boolean);
  if (allIds) {
    let last = 0;
    cols[ids] = { s: idParts.map(([t]) => { const d = t - last; last = t; return d; }), u: idParts.map((p) => p[1]) };
    enc[ids] = ["id"];
  }
  const ph = at("primaryPhotoUrl");
  if (allIds && ph >= 0) {
    const kinds = [], s = [], u = [], k = [];
    const ok = plain[ph].every((v, i) => {
      if (v == null) { k.push(-1); s.push(0); u.push(0); return true; }
      const m = typeof v === "string" && PHOTO.exec(v), p = m && parts(m[2]);
      if (!p) return false;
      const kind = `${m[1]}#${m[3]}`;
      let n = kinds.indexOf(kind);
      if (n < 0) n = kinds.push(kind) - 1;
      k.push(n); s.push(p[0] - idParts[i][0]); u.push(p[1]);
      return kinds.length <= 50 && !m[1].includes("#");
    });
    if (ok) { cols[ph] = { k, s, u }; enc[ph] = ["photo", ids, kinds]; }
  }
  const same = (f, g) => {
    const a = at(f), b = at(g);
    if (a < 0 || b < 0 || plain[a].includes(-1)) return;
    cols[a] = plain[a].map((v, i) => (v === plain[b][i] ? -1 : v)); enc[a] = ["same", b];
  };
  const given = (f, g) => {
    const a = at(f), b = at(g);
    if (a < 0 || b < 0 || plain[a].includes(-1)) return;
    const first = new Map();
    cols[a] = plain[a].map((v, i) => { const k = plain[b][i]; if (!first.has(k)) { first.set(k, v); return v; } return first.get(k) === v ? -1 : v; });
    enc[a] = ["given", b];
  };
  same("demo.OriginalListPrice", "ListPrice");
  given("ListOfficePhone", "ListOfficeName");
  given("City", "PostalCode");
  const mt = at("ModificationTimestamp");
  if (mt >= 0 && plain[mt].every((v) => v == null || (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v)))) {
    cols[mt] = plain[mt].map((v) => (v == null ? null : Math.floor(Date.parse(v) / 6e4) - MIN0)); enc[mt] = ["min", MIN0];
  }
  return { cols, enc };
}
