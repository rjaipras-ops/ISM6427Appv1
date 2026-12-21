// Compact, column-based format for the search index, so ~30k listings stay small
// enough to send to the browser (and under Netlify's 6 MB response limit).
// The response carries the field names and flag names; js/store.js rebuilds
// ordinary listing objects from them.

export const INDEX_FIELDS = [
  "ListingId", "MlsNumber", "ListPrice", "StreetAddress", "City", "PostalCode", "County", "Neighborhood",
  "Latitude", "Longitude", "BedroomsTotal", "BathroomsTotalInteger", "LivingArea", "PropertyType",
  "ListOfficeName", "ListOfficePhone", "primaryPhotoUrl", "photoCount", "ModificationTimestamp",
  "demo.StandardStatus", "demo.OriginalListPrice", "demo.DaysOnMarket", "demo.YearBuilt", "demo.LotSizeSquareFeet",
  "demo.AssociationFee", "demo.GarageSpaces", "demo.StoriesTotal", "demo.View", "demo.ArchitecturalStyle",
  "demo.Units", // added with schema 7
  "demo.UnitFloor", // added with schema 9
  "demo.LotRent", // added with schema 11: monthly lot rent / land lease from the description
];

// Boolean fields packed into one integer per listing.
export const INDEX_FLAGS = [
  "AddressHidden", "demo.PriceReduced", "demo.NewConstructionYN", "demo.PoolPrivateYN", "demo.WaterfrontYN",
  "demo.FireplaceYN", "demo.CentralAir", "demo.SeniorCommunityYN", "demo.VirtualTour",
  // Added later: append only. Bumping INDEX_SCHEMA re-pulls every listing so these fill in.
  "demo.GatedCommunity", "demo.ImpactWindows", "demo.BoatDock", "demo.OceanAccess", "demo.GolfCommunity",
  "demo.Foreclosure", "demo.ShortSale", "demo.CBS", "demo.ShortTermRental",
  "demo.SolarPanels", "demo.EVCharging",
  "demo.Auction", // added with schema 8
  "demo.CornerUnit", // added with schema 9
  "demo.HoaMissing", "NoPin", // added with schema 9 (before it went live)
  "CommentsOff", // added with schema 10: seller said no to reviews and comments
  "demo.UpfrontFee", "demo.LotRentMissing", "demo.TypeConflict", // added with schema 11 (from the description)
];
export const INDEX_SCHEMA = 11; // 11: joining fee, lot rent and type conflict from the description (js/remarks.js)
// (The held rental income filter, commit 7569754, used 8: if it comes back, it needs 12.)
// 10: seller's review opt-out (InternetConsumerCommentYN)
// 9: condo unit floor and corner units (floor filters)
// 8: auctions get their own flag (they were counted as foreclosures)
// 7: multi-family beds/baths from the per-unit fields; unknown beds/baths are null
// 6: adds Residential Income, Land and Farm listings
// // 5: statewide (all Florida counties) // 4: also builds the description search shards

const get = (o, path) => path.split(".").reduce((v, k) => (v == null ? v : v[k]), o);

export function toRow(listing) {
  const row = INDEX_FIELDS.map((f) => {
    const v = get(listing, f);
    return v === undefined ? null : v;
  });
  let flags = 0;
  INDEX_FLAGS.forEach((f, i) => { if (get(listing, f)) flags |= 1 << i; });
  row.push(flags);
  return row;
}
