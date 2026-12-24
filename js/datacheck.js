// Questionable listing data: facts in the MLS listing that look wrong or are missing (agents type them in).
// The listing page shows them under "Check with the listing agent"; Admin > Site health counts them.
// Each rule says only what the listing shows; nothing in the listing is changed.

import { auctionDate } from "./remarks.js";
import { hoaOdd } from "./payment.js";
import { garageOdd } from "./filters.js";

const YEAR = new Date().getFullYear();
const stories = (n) => `${n} stor${n > 1 ? "ies" : "y"}`;

export const DATA_CHECKS = [
  { key: "nopin", label: "Map location doesn't match the address",
    test: (l) => !!l.NoPin,
    note: "The map location in this listing doesn't match its address, so this home isn't on the map, and its flood zone, schools and nearby places aren't shown." },
  { key: "hoa", label: "HOA fee not given",
    test: (l) => !!l.demo?.HoaMissing,
    note: (l) => `${l.PropertyType === "Condo" ? "Condos have an association, but this listing" : "This listing says there's an association but"} doesn't give the HOA fee. The monthly cost estimate leaves it out.` },
  { key: "hoaHigh", label: "HOA fee looks wrong",
    test: hoaOdd,
    note: (l) => `The listing gives an HOA fee of $${Number(l.demo.AssociationFee).toLocaleString("en-US")} a month, which looks too high for this home (maybe a yearly fee, or a typo). The monthly cost estimate leaves it out.` },
  { key: "garage", label: "Garage spaces look wrong",
    test: garageOdd,
    note: (l) => `The listing gives ${Number(l.demo.GarageSpaces).toLocaleString("en-US")} garage spaces, which looks like the whole building's (or a typo). This home isn't used in garage searches.` },
  { key: "lot", label: "Lot size unclear",
    test: (l) => l.demo?.LotSizeListedAcres != null && !l.demo?.LotSizeSquareFeet,
    note: "The lot size in the listing doesn't fit the price (likely an entry error)." },
  { key: "baths", label: "Bedrooms but 0 bathrooms",
    test: (l) => l.PropertyType !== "Land" && l.BedroomsTotal > 0 && l.BathroomsTotalInteger === 0,
    note: "The listing gives bedrooms but 0 bathrooms." },
  { key: "sqft", label: "Living area too small for the bedrooms",
    test: (l) => l.PropertyType !== "Land" && l.LivingArea > 0 && l.LivingArea < Math.max(200, 100 * (l.BedroomsTotal || 0)),
    note: (l) => `The listing gives ${Number(l.LivingArea).toLocaleString("en-US")} sqft of living area${l.BedroomsTotal ? ` for ${l.BedroomsTotal} bedroom${l.BedroomsTotal > 1 ? "s" : ""}` : ""}, which looks too small.` },
  { key: "year", label: "Year built in the future or too early",
    // Buildings still going up (pre-construction condos) are often listed with a year a few years out.
    test: (l) => { const y = l.demo?.YearBuilt; return !!y && (y > YEAR + 6 || y < 1850); },
    note: (l) => `The listing says it was built in ${l.demo.YearBuilt}.` },
  { key: "floor", label: "Unit floor above the building's stories",
    test: (l) => l.PropertyType === "Condo" && l.demo?.UnitFloor > 0 && l.demo?.StoriesTotal > 0 && l.demo.UnitFloor > l.demo.StoriesTotal,
    note: (l) => `The listing puts the unit on floor ${l.demo.UnitFloor} of a building with ${stories(l.demo.StoriesTotal)}, so one of them is wrong. This home isn't used in floor searches.` },
  { key: "type", label: "Single family, but the description says condo",
    test: (l) => !!l.demo?.TypeConflict,
    note: "The MLS lists this as a single-family home, but its description calls it a condo. It may show up in the wrong home type search." },
  // Needs the description, so it shows on the listing page (Admin counts only homes whose details were opened).
  { key: "auctionDate", label: "Auction date has passed",
    test: (l) => { if (!l.demo?.Auction || !l.demo?.PublicRemarks) return false; const d = auctionDate(l.demo.PublicRemarks, l.demo.ListingContractDate); return !!d && d.getTime() < Date.now(); },
    note: (l) => `The description gives an auction date of ${auctionDate(l.demo.PublicRemarks, l.demo.ListingContractDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}, which has passed, but the home is still listed. Ask whether it sold or the auction moved.` },
];

/** The checks a listing fails: [{ key, label, note }]. */
export function dataIssues(l) {
  if (!l) return [];
  return DATA_CHECKS.filter((c) => { try { return c.test(l); } catch { return false; } })
    .map((c) => ({ key: c.key, label: c.label, note: typeof c.note === "function" ? c.note(l) : c.note }));
}

/** Counts per check over many listings (Admin > Site health): [{ key, label, n }]. */
export function dataIssueCounts(listings) {
  return DATA_CHECKS.map((c) => ({ key: c.key, label: c.label, n: listings.reduce((s, l) => { try { return s + (c.test(l) ? 1 : 0); } catch { return s; } }, 0) }));
}
