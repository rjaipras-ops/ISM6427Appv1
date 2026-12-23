// What a listing's description (MLS public remarks) says about costs and facts the MLS fields leave out:
// a joining or membership fee due at purchase, lot rent or a land lease, a "single family" that the description
// calls a condo, an auction's opening bid and date. Used by the sync (netlify/lib/normalize.mjs: index flags) and the
// listing page. Nothing here changes the listing; it only says what the description mentions.

const sentences = (t) => String(t || "").replace(/\s+/g, " ").replace(/([.!?]) /g, "$1\n").split(/\n|\*{2,}|\s[-–•]\s/).map((s) => s.trim()).filter(Boolean);
const money = (s) => { const m = String(s).match(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s?(k|m)?\b/i); if (!m) return null; const n = Number(m[1].replace(/,/g, "")) * (/k/i.test(m[2] || "") ? 1e3 : /m/i.test(m[2] || "") ? 1e6 : 1); return Number.isFinite(n) && n > 0 ? n : null; };

// Fees paid once, at purchase, on top of the price: club joining / initiation / equity membership fees and
// association capital contributions.
const FEE = /\b(joining|initiation|initiations|equity|membership|entrance|capital improvement|capital reserve|working capital|transfer)\s+(fee|fees|deposit|contribution|assessment)s?\b|\bcapital contributions?\b|\bmandatory (club |golf |social )?membership\b|\bequity membership\b/i;
const NO_FEE = /\bno\s+(\w+\s+){0,2}(joining|initiation|equity|membership|entrance|capital contribution|transfer)\b|\b(joining|initiation|membership|entrance) fee (has been |is )?waived\b|\bnon[- ]?mandatory\b/i;
// The ones that make the price a poor guide to the cost (club communities): left out of "below area".
const BIG_FEE = /\b(joining|initiation|equity|entrance)\s+(fee|fees|deposit)\b|\bmandatory (club |golf |social )?membership\b|\bequity membership\b/i;

/** Sentences of the description that mention a fee due at purchase: [{ text, amount }]. */
export function upfrontFees(text) {
  // Sentences that give an amount first ("$125,000 Joining Fee due at closing").
  const hits = sentences(text).filter((s) => FEE.test(s) && !NO_FEE.test(s)).map((s) => ({ text: s.slice(0, 260), amount: money(s) }));
  // When one gives an amount, the others are usually the same fee described again ("mandatory membership community").
  const priced = hits.filter((h) => h.amount);
  return priced.length ? priced.slice(0, 2) : hits.slice(0, 1);
}
/** A club joining / initiation / equity fee or mandatory membership (index flag demo.UpfrontFee). */
export const hasBigUpfrontFee = (text) => sentences(text).some((s) => BIG_FEE.test(s) && !NO_FEE.test(s));

// Lot rent: a manufactured home in a rented-lot park, or a home on leased land (land lease condos and houses).
const LOT = /\b(lot|space|site|park|land|ground)\s+(rent|rental|lease)s?\b|\bland[- ]lease\b|\bleased land\b/i;
const NO_LOT = /\bno\s+(monthly\s+)?(lot|space|land|ground)\s+(rent|lease)\b|\bnot a land[- ]?lease\b|\bno land[- ]lease\b|\b(you |buyer |owner )?owns? (the |your )?(land|lot)\b|\bland (is )?(included|owned)\b|\bresident[- ]owned\b|\bfee simple\b/i;
/** Lot rent or a land lease the description mentions: { amount|null, text } or null. */
export function lotRent(text) {
  const t = String(text || "");
  if (!LOT.test(t) || NO_LOT.test(t)) return null;
  const s = sentences(t).find((x) => LOT.test(x)) || "";
  // "Lot rent is $650/mo", "LOT RENTAL $1,015 MONTHLY", "$1250 monthly land lease", "Lot lease 1,010.97": the money
  // amount nearest the words, within 40 characters. A credit ("3 months lot rent") gives no amount; a bare year doesn't count.
  let amount = null;
  const at = s.search(LOT);
  if (!/\bcredit|\bmonths? (of )?(free )?(lot|land|space)/i.test(s)) {
    let best = 41;
    for (const m of s.matchAll(/\$\s?(\d{1,2},\d{3}|\d{3,4})(?:\.\d\d)?\b|\b(\d{1,2},\d{3})(?:\.\d\d)?\b/g)) {
      const dist = m.index < at ? at - (m.index + m[0].length) : m.index - at - 8;
      const v = Number((m[1] || m[2]).replace(/,/g, ""));
      if (dist < best && v >= 100 && v <= 5000) { best = dist; amount = v; }
    }
  }
  return { amount, text: s.slice(0, 260) };
}

// The MLS home type says "Single Family" but the description calls the home a condo (index flag demo.TypeConflict).
const CONDO = /\bcondo(minium)?s?\b/i;
const NOT_CONDO = /\b(no|not a|not an|instead of a|unlike a|better than a|beats? a|alternative to a)\s+(\w+\s+)?condo|\bcondo[- ](alternative|style|like|feel|living without)\b|\bno condo\b|\bcondo (hotel|complex|building|tower)s? (nearby|next door|across)\b/i;
export const describedAsCondo = (text) => CONDO.test(String(text || "")) && !NOT_CONDO.test(String(text || ""));

/** The description gives the price as an opening bid (auctions). */
export const openingBid = (text) => /\b(suggested |minimum |starting )?opening bid\b|\bbidding (starts|opens) at\b|\bstarting bid\b/i.test(String(text || ""));

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/**
 * The auction date the description gives ("Saturday Dec 5 at 11am", "December 5, 2026", "12/5/2026"), as a
 * Date, or null. Without a year, the one that puts it within about a year after the listing date.
 */
export function auctionDate(text, listedISO, now = new Date()) {
  const t = String(text || "");
  const at = t.search(/auction/i);
  if (at < 0) return null;
  const part = t.slice(Math.max(0, at - 80), at + 220);
  let mo, day, yr;
  const m1 = part.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s*(20\d\d))?/i);
  const m2 = part.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d\d|\d\d))?\b/);
  if (m1) { mo = MONTHS.indexOf(m1[1].slice(0, 3).toLowerCase()); day = Number(m1[2]); yr = m1[3] ? Number(m1[3]) : null; }
  else if (m2) { mo = Number(m2[1]) - 1; day = Number(m2[2]); yr = m2[3] ? Number(m2[3].length === 2 ? `20${m2[3]}` : m2[3]) : null; }
  else return null;
  if (!(mo >= 0 && mo < 12 && day >= 1 && day <= 31)) return null;
  const listed = Date.parse(listedISO || "") || now.getTime();
  if (!yr) {
    const y0 = new Date(listed).getUTCFullYear();
    yr = Date.UTC(y0, mo, day) >= listed - 30 * 864e5 ? y0 : y0 + 1;
  }
  return new Date(Date.UTC(yr, mo, day, 23, 59));
}
