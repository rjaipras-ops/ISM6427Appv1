// Approximate monthly cost of owning a home, used by the listing calculator and the
// "Max monthly payment" filter so both agree.
//
// South Florida assumptions (approximate, for comparison only):
//  - Property tax: the listing's figure when shown on the detail page; otherwise ~1.9% of price a
//    year, which is closer to what a new (non-homestead) buyer pays after the reassessment.
//  - Homeowners/wind insurance: ~1.4% of price a year, ~1.1% with impact windows.
//  - Flood insurance: only added when the listing says it's in a flood zone other than X.
export const PAY_DEFAULTS = { down: 20, rate: 6.4, years: 30 };
const TAX_RATE = 0.019;

/**
 * The HOA fee can't be right as a monthly figure (a yearly fee, the price or a parcel number typed in its place).
 * Both must be far out of line, because either alone happens on real homes: some older beach condos cost about 20%
 * of their price a year, and big luxury condos have big fees. In the Dec 2026 feed only luxury homes really pay over $6 a sq ft a
 * month. Without a usable size: a year of fees above the price. Mobile homes: that's lot rent, often above the
 * price in a year, so only the size test applies.
 */
export function hoaOdd(l) {
  const fee = Number(l?.demo?.AssociationFee) || 0, price = Number(l?.ListPrice) || 0;
  if (!fee || !price) return false;
  const yearly = (fee * 12) / price, size = Number(l.LivingArea) || 0;
  if (size > 300) return yearly > 0.15 && fee / size > 6;
  return l.PropertyType !== "Mobile/Manufactured" && yearly > 1;
}
/** The monthly HOA cost isn't known: not given, or the figure given can't be right. */
export const hoaUnknown = (l) => Boolean(l?.demo?.HoaMissing) || hoaOdd(l);

export function monthlyCost(l, opts = {}) {
  const { down, rate, years: y } = { ...PAY_DEFAULTS, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v != null)) };
  const years = y > 0 ? y : PAY_DEFAULTS.years; // (a loan of 0 years has no monthly payment)
  const d = l.demo || {};
  const price = Number(l.ListPrice) || 0;
  const loan = price * (1 - down / 100);
  const r = rate / 100 / 12, n = years * 12;
  const pi = loan <= 0 ? 0 : r ? (loan * r) / (1 - (1 + r) ** -n) : loan / n;
  const tax = (opts.useListingTax && d.TaxAnnualAmount ? d.TaxAnnualAmount : price * TAX_RATE) / 12;
  const ins = (price * (d.ImpactWindows ? 0.011 : 0.014)) / 12;
  const flood = d.FloodZone && d.FloodZone !== "X" ? (price * 0.003) / 12 : 0;
  const hoa = hoaOdd(l) ? 0 : Number(d.AssociationFee) || 0; // an impossible fee is left out (the page says so)
  const lot = Number(d.LotRent) || 0; // lot rent / land lease the description gives (js/remarks.js)
  return { pi, tax, ins, flood, hoa, lot, total: pi + tax + ins + flood + hoa + lot };
}

/** "450k", "$1.2M", "450,000" → 450000; "" → null. */
export function parseMoney(v) {
  const s = String(v ?? "").trim().toLowerCase().replace(/[$,\s]/g, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === "m" ? 1e6 : m[2] === "k" ? 1e3 : 1);
  return Number.isFinite(n) ? Math.round(n) : null;
}
