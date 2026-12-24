// What a listing's description (MLS public remarks) says about costs and facts the MLS fields leave out:
// a joining or membership fee due at purchase, lot rent or a land lease, a "single family" that the description
// calls a condo, an auction's opening bid and date. Used by the sync (netlify/lib/normalize.mjs: index flags) and the
// listing page. Nothing here changes the listing; it only says what the description mentions.

const sentences = (t) => String(t || "").replace(/\s+/g, " ").replace(/([.!?]) /g, "$1\n").split(/\n|\*{2,}|\s[-–•]\s/).map((s) => s.trim()).filter(Boolean);
const money = (s) => { const m = String(s).match(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s?(k|m)?\b/i); if (!m) return null; const n = Number(m[1].replace(/,/g, "")) * (/k/i.test(m[2] || "") ? 1e3 : /m/i.test(m[2] || "") ? 1e6 : 1); return Number.isFinite(n) && n > 0 ? n : null; };

// Fees paid once, at purchase, on top of the price: club joining / initiation / equity membership fees and
// association capital contributions.
const FEE = /\b(joining|initiation|initiations|equity|membership|entrance|capital improvement|capital reserve|working capital|transfer)\s+(fee|fees|deposit|contribution|assessment)s?\b|\bcapital contributions?\b|\bmandatory (club |golf |social )?membership\b|\bequity membership\b/i;
const NO_FEE = /\bno\s+(\w+\s+){0,2}(joining|initiation|equity|membership|entrance|capital contribution|transfer)\b|\b(joining|initiation|membership|entrance|transfer) fee (has been |is )?waived\b/i, OPTIONAL = /\bnon[- ]?mandatory\b/i;
/**
 * The parts of a sentence that say there is no such fee: "No membership fee, but a mandatory $10,000 capital contribution"
 * says so only up to the comma. "No joining, initiation or transfer fee" goes on: nothing new is said after the comma.
 */
function without(s) {
  const out = [], ends = [...s.matchAll(/[,;](?!\d{3}\b)|\b(?:but|however|although|though|yet|plus)\b|\band\b(?=[^,;]*\$)/gi)].map((m) => ({ at: m.index, word: m[0] }));
  let from = 0, no = false;
  for (const { at, word } of [...ends, { at: s.length, word: "" }]) {
    const part = s.slice(from, at);
    no = NO_FEE.test(part) || (no && !/\$|\b(?:mandatory|required?|is|are|due|must|will|applies)\b/i.test(part));
    if (no) out.push([from, at]);
    if (word && !/^[,;]$/.test(word)) no = false; // "but" starts over
    from = at + word.length;
  }
  return (i) => out.some(([a, b]) => i >= a && i < b);
}
// The ones that make the price a poor guide to the cost (club communities): left out of "below area".
const BIG_FEE = /\b(joining|initiation|equity|entrance)\s+(fee|fees|deposit)\b|\bmandatory (club |golf |social )?membership\b|\bequity membership\b/i;

// "$500 per month", "$12,000/yr", "$1,015 MONTHLY", "$1,250.00, paid quarterly": how many months one payment covers (null:
// nothing about a period follows). After a comma only words that are about the payment: "$650, annual taxes $2,000" isn't.
const EVERY = /^\s*(?:,\s*(?=(?:per|paid|payable|billed|due|charged)\b|(?:semi[- ]?annually|bi[- ]?annually|annually|yearly|quarterly|monthly)\s*(?:[.,;)]|$)))?(?:\/|\(?\s*(?:(?:paid|payable|billed|due|charged)\s+)?(?:(?:per|a|each|every)\s+)?)?\s*(semi[- ]?annual(?:ly)?|bi[- ]?annual(?:ly)?|annual(?:ly)?|year(?:ly)?|yr|annum|quarter(?:ly)?|qtr|mo(?:nth(?:ly)?|ntly)?|month(?:s)?)\b/i;
const months = (w) => (/^(?:semi|bi)/i.test(w) ? 6 : /^(?:annu|y)/i.test(w) ? 12 : /^q/i.test(w) ? 3 : 1);
const perHowMany = (after) => { const m = String(after).match(EVERY); return m ? { months: months(m[1]), length: m[0].length } : null; };
// An amount that is something else: the HOA fee, the price, a credit...
const OTHER_MONEY = /\b(?:hoa|h\.o\.a\.?|maintenance|dues|pric(?:e|ed)|asking|listed|reduced|tax(?:es)?|credit|rent|rents|rented|value[d]?|deposit)\b[^$]{0,24}$/i;
const feeKind = (w) => (/transfer/i.test(w) ? "transfer" : /capital/i.test(w) ? "capital" : "club"); // "joining", "initiation" and "equity" fees are the club's

/**
 * The fees due at purchase that the description mentions: [{ text, amount }] (text: the sentence). A fee said twice counts
 * once, different fees each count, one paid every month or year isn't due at purchase, and `amount` is null when it isn't
 * given or two different ones are.
 */
export function upfrontFees(text) {
  const found = [];
  for (const s of sentences(text)) {
    if (!FEE.test(s) || OPTIONAL.test(s)) continue;
    const none = without(s);
    const terms = [...s.matchAll(new RegExp(FEE.source, "gi"))].filter((m) => !none(m.index)).map((m) => ({ from: m.index, to: m.index + m[0].length, name: m[0].toLowerCase().replace(/^mandatory /, "").replace(/ (?:fee|deposit|contribution|assessment)s?$/, "") }));
    const sums = [...s.matchAll(/\$\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s?(?:k|m)?\b/gi)].filter((m) => !none(m.index)).map((m) => {
      const to = m.index + m[0].length, every = perHowMany(s.slice(to));
      return { from: m.index, to: to + (every?.length || 0), amount: money(m[0]), every, other: OTHER_MONEY.test(s.slice(0, m.index).split(/ and |;|, /i).pop()) };
    });
    // Each amount belongs to the fee it stands next to.
    const pairs = terms.flatMap((t) => sums.map((x) => ({ t, x, gap: x.from >= t.to ? s.slice(t.to, x.from) : s.slice(x.to, t.from) }))).sort((a, b) => a.gap.length - b.gap.length);
    for (const { t, x, gap } of pairs) {
      if (t.x || x.t || gap.length > 120) continue;
      if (x.every || x.other) { // an HOA fee or yearly dues: only this fee's when nothing else stands between them
        if (x.every && !/\b(?:and|plus|hoa|maintenance|dues)\b|[;,]/i.test(gap) && gap.split(/\s+/).length <= 5) { t.x = x; x.t = t; }
        continue;
      }
      t.x = x; x.t = t;
    }
    for (const t of terms) {
      if (t.x?.every) continue;
      if (/\b(?:annual|yearly|monthly|quarterly)(?: \w+)? $/i.test(s.slice(0, t.from))) continue;
      found.push({ text: s.slice(0, 260), amount: t.x?.amount ?? null, kind: feeKind(t.name), name: t.name });
    }
  }
  const out = [];
  for (const f of found) {
    const same = out.filter((x) => x.kind === f.kind);
    if (!f.amount) { if (!found.some((x) => x.kind === f.kind && x.amount) && !same.length) out.push(f); continue; } // the same fee described again
    if (same.some((x) => x.amount === f.amount)) continue;
    const again = same.find((x) => x.name === f.name); // one fee, two amounts (by membership type, or changed): not known which
    if (again) again.amount = null; else if (!same.some((x) => x.amount === null)) out.push(f);
  }
  return out.slice(0, 3).map(({ text: t, amount }) => ({ text: t, amount }));
}
/** A club joining / initiation / equity fee or mandatory membership (index flag demo.UpfrontFee). */
export const hasBigUpfrontFee = (text) => sentences(text).some((s) => !OPTIONAL.test(s) && [...s.matchAll(new RegExp(BIG_FEE.source, "gi"))].some((m) => !without(s)(m.index)));

// Lot rent: a manufactured home in a rented-lot park, or a home on leased land (land lease condos and houses).
const LOT = /\b(lot|space|site|park|land|ground)\s+(rent|rental|lease)s?\b|\bland[- ]lease\b|\bleased land\b/i;
const NO_LOT = /\bno\s+(monthly\s+)?(lot|space|land|ground)\s+(rent|lease)\b|\bnot a land[- ]?lease\b|\bno land[- ]lease\b|\b(you |buyer |owner )?owns? (the |your )?(land|lot)\b|\bland (is )?(included|owned)\b|\bresident[- ]owned\b|\bfee simple\b/i;
/** Lot rent or a land lease the description mentions: { amount (a month) or null, text } or null. */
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
    for (const m of s.matchAll(/\$\s?(\d{1,2},\d{3}|\d{3,5})(?:\.\d\d)?\b|\b(\d{1,2},\d{3})(?:\.\d\d)?\b/g)) {
      const dist = m.index < at ? at - (m.index + m[0].length) : m.index - at - 8;
      // A month's share of a yearly, half-yearly or quarterly rent: "$900 per quarter", "Annual land lease is $3,600".
      const before = s.slice(0, m.index).match(/\b(semi[- ]?annual|annual|yearly|quarterly|monthly)\b[^$.;]{0,40}$/i);
      const every = perHowMany(s.slice(m.index + m[0].length))?.months ?? (before ? months(before[1]) : 1);
      const v = Math.round(Number((m[1] || m[2]).replace(/,/g, "")) / every);
      if (dist < best && v >= (every > 1 ? 10 : 100) && v <= 5000) { best = dist; amount = v; }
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
