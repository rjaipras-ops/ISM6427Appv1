// Turns a Spark REST or RESO Web API listing into the shape the front end uses.
//
// IDs: the app routes and keys reviews by `ListingId`. For MLS listings that is set
// to the MLS ListingKey (stable, URL-safe); the human MLS number is `MlsNumber`.
//
// The `demo` object name is kept for compatibility with js/filters.js, which reads
// filterable details from it. For MLS listings it holds real MLS values (Source: "mls").
import { addressOf } from "../../js/place.js";
import { hasBigUpfrontFee, lotRent, describedAsCondo } from "../../js/remarks.js";
import { streetLine, homeParts, homeKey } from "../../js/homekey.js";

const PHOTO_SIZES_LARGE = ["Uri1600", "Uri1280", "Uri2048", "Uri1024", "UriLarge"];
const PHOTO_SIZES_MEDIUM = ["Uri800", "Uri640", "Uri1024"];
const PHOTO_SIZES_THUMB = ["Uri300", "UriThumb", "Uri640"];

const first = (o, keys) => keys.map((k) => o?.[k]).find((v) => typeof v === "string" && v);

function isPhoto(m) {
  if (m.MediaCategory && !/photo|image/i.test(m.MediaCategory)) return false;
  const url = m.MediaURL || first(m, PHOTO_SIZES_LARGE) || "";
  return !/\.(pdf|mp4|mov|docx?)($|\?)/i.test(url);
}

/** Normalizes RESO `Media` or Spark `Photos` into [{ url, medium, thumb, caption, order }]. */
export function normalizePhotos(rec) {
  const raw = Array.isArray(rec.Media) ? rec.Media : Array.isArray(rec.Photos) ? rec.Photos : [];
  const photos = raw.filter(isPhoto).map((m, i) => {
    const url = first(m, PHOTO_SIZES_LARGE) || m.MediaURL;
    return {
      url,
      medium: first(m, PHOTO_SIZES_MEDIUM) || m.MediaURL || url,
      thumb: first(m, PHOTO_SIZES_THUMB) || m.MediaURL || url,
      caption: m.Caption || m.ShortDescription || m.LongDescription || "",
      order: Number.isFinite(Number(m.Order)) ? Number(m.Order) : m.Primary ? -1 : i,
      primary: !!m.Primary,
    };
  }).filter((p) => p.url);
  photos.sort((a, b) => (b.primary - a.primary) || (a.order - b.order));
  return photos;
}

const SUBTYPE = [
  [/condo/i, "Condo"],
  [/town/i, "Townhouse"],
  [/villa/i, "Townhouse"],
  [/duplex|triplex|quadruplex|multi/i, "Multi-Family"],
  [/manufactured|mobile/i, "Mobile/Manufactured"],
  [/land|lot|acreage|farm|ranch|agricultur|grove|pasture/i, "Land"],
  [/income|apartment|plex\b|units?\b/i, "Multi-Family"],
  [/single|detached|residential/i, "Single Family"],
];
const mapType = (sub, type) => (SUBTYPE.find(([re]) => re.test(sub || "")) || SUBTYPE.find(([re]) => re.test(type || "")) || [null, "Other"])[1];

const yes = (v) => v === true || v === 1 || /^(y|yes|true)$/i.test(String(v ?? "").trim());
const list = (v) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "");
const monthlyFee = (fee, freq) => {
  const f = Number(fee);
  if (!Number.isFinite(f) || f <= 0) return 0;
  // ("Semi-Annually" has "annual" in it: the longer words first.)
  const w = String(freq || "").toLowerCase(), months = /one[- ]?time|once/.test(w) ? 0 : /(?:semi|bi)[- ]?(?:annual|year)/.test(w) ? 6 : /annual|year/.test(w) ? 12 : /quarter/.test(w) ? 3
    : /bi[- ]?month/.test(w) ? 2 : /semi[- ]?month/.test(w) ? 0.5 : /bi[- ]?week/.test(w) ? 12 / 26 : /week/.test(w) ? 12 / 52 : /dai|day/.test(w) ? 12 / 365 : /semi/.test(w) ? 6 : 1;
  return months ? Math.round(f / months) : 0; // (paid once: not a monthly fee)
};
const daysSince = (iso) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5)) : null);
const titleCase = (s) => String(s || "").toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

/** "16750 NW 14TH AVENUE" -> "16750 NW 14th Avenue": directions and US stay capitals. */
export const capDirections = (s) => String(s || "").replace(/\b(?:Nw|Ne|Sw|Se|Us)\b/g, (m) => m.toUpperCase());
const streetCase = (s) => capDirections(titleCase(s)).replace(/#[\w-]+$/, (u) => u.toUpperCase());

// MLS coordinates are typed in by listing agents and are sometimes wrong (a dropped minus sign
// puts a Florida home in India; swapped lat/long puts it in the ocean). Repair the obvious
// mistakes, and reject anything still outside Florida (Keys to the Panhandle).
const SOFLA = { minLat: 24.3, maxLat: 31.1, minLng: -87.7, maxLng: -79.7 };
const inSoFla = (lat, lng) => lat >= SOFLA.minLat && lat <= SOFLA.maxLat && lng >= SOFLA.minLng && lng <= SOFLA.maxLng;
export function fixCoords(lat, lng) {
  lat = Number(lat); lng = Number(lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  for (const [a, b] of [[lat, lng], [lat, -lng], [-lat, lng], [-lat, -lng], [lng, lat], [lng, -lat], [-lng, lat], [-lng, -lat]]) {
    if (inSoFla(a, b)) return [a, b];
  }
  return null;
}

// Solar and EV charging have no dedicated BeachesMLS checkbox, so combine the structured fields that
// can mention them with the listing description. Pool "solar heat" is a pool heater, not panels.
const SOLAR_TEXT = /\bsolar\s+(panels?|system|array|power|energy|electric|roof)\b|photovoltaic|\bpv\s+(system|panels?|array)\b|(owned|leased|paid[- ]off)\s+solar|tesla\s+(solar|powerwall)|solar\s+(is\s+)?(owned|paid)/i;
const EV_TEXT = /\bev\s*(charg\w*|ready|outlet|plug)|electric\s+(vehicle|car)\s+charg\w*|\bcar\s+charg(er|ing)\b|tesla\s+(wall\s*)?(charger|connector)|level\s*2\s+charg\w*/i;

const num = (v) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * Bedrooms and bathrooms. Unknown is null, not 0, so a search for 2+ beds doesn't silently skip the
 * home. Multi-family listings carry them per unit (Unit 1-4 details): the totals are the sums.
 * Returns { beds, baths, units }.
 */
export function bedsBaths(rec, type) {
  const unitList = [1, 2, 3, 4].map((i) => {
    const s = i === 1 ? "" : String(i);
    return {
      beds: num(rec[`Unit_sp_${i}_sp_Details_co_Beds_sp_Total${s}`]),
      full: num(rec[`Unit_sp_${i}_sp_Details_co_Baths_sp_Full${s}`]),
      half: num(rec[`Unit_sp_${i}_sp_Details_co_Baths_sp_Half${s}`]),
    };
  }).filter((u) => u.beds != null || u.full != null);
  let beds = num(rec.BedroomsTotal);
  let baths = num(rec.BathroomsTotalInteger) || ((num(rec.BathroomsFull) || 0) + (num(rec.BathroomsHalf) ? 1 : 0)) || null;
  if (!beds && unitList.length) beds = unitList.reduce((a, u) => a + (u.beds || 0), 0) || null;
  if (!baths && unitList.length) {
    const full = unitList.reduce((a, u) => a + (u.full || 0), 0), half = unitList.reduce((a, u) => a + (u.half || 0), 0);
    baths = full + Math.ceil(half / 2) || null;
  }
  // A multi-family building with "0" bedrooms means the count is missing (a studio condo can be 0).
  if (type === "Multi-Family" && !beds) beds = null;
  if (type === "Land") return { beds: null, baths: null, units: null };
  const units = num(rec.NumberOfUnitsTotal) || (unitList.length > 1 ? unitList.length : null);
  return { beds, baths, units: type === "Multi-Family" ? units : null };
}

/**
 * Condo unit floor from the MLS "Unit Floor #" (typed by the listing agent). A number above the building's
 * stories (when that's 2 or more), or above 100, is an entry mistake (often the unit number) and is left out.
 */
// The HOA fee per month: the listing's fee, or else the "Estimated Monthly Assoc Recurring Fee" BeachesMLS field.
export function hoaFee(rec) {
  const est = Number(rec.Financial_sp_Information_co_Estimated_sp_Monthly_sp_Assoc_sp_Recurring_sp_Fee3);
  return monthlyFee(rec.AssociationFee, rec.AssociationFeeFrequency) || (est > 0 && est < 20000 ? Math.round(est) : null);
}

export function unitFloor(rec, type) {
  if (type !== "Condo") return null;
  const n = num(rec.General_sp_Property_sp_Information_co_Unit_sp_Floor_sp__pound_2);
  if (!Number.isInteger(n) || n < 1 || n > 100) return null;
  const stories = Number(rec.StoriesTotal) || 0;
  return stories >= 2 && n > stories ? null : n;
}

const UNIT_TYPES = new Set(["Condo", "Townhouse", "Multi-Family", "Mobile/Manufactured"]);
/** The street address with its unit, wherever the MLS put it: after the street, after a comma, or in its own field. */
export function streetOf(rec, type = mapType(rec.PropertySubType, rec.PropertyType)) {
  const line = streetLine(rec.UnparsedAddress || [rec.StreetNumber, rec.StreetName].filter(Boolean).join(" "));
  const unit = String(rec.UnitNumber ?? "").replace(/^\s*(?:#|(?:unit|apt|apartment|ste|suite)\b\.?)\s*/i, "").trim();
  if (!UNIT_TYPES.has(type) || !/[a-z0-9]/i.test(unit) || /^(?:0+|n\/?a|none|no|sfh?)$/i.test(unit) || unit.length > 12) return line;
  const has = homeParts(line), bare = unit.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^0+(?=\d)/, "");
  const said = `${has?.street || ""} ${has?.unit || ""}`.trim().split(" ");
  // "100 Ocean Dr Bldg 2" with unit 4B (or "2-4B"): the building and the unit are both needed.
  if (has?.bldg && bare !== has.unit) return `${line} #${unit.replace(new RegExp(`^${has.unit}\\s*[-/ ]\\s*(?=\\w)`, "i"), "")}`;
  if (!has || has.unit || bare === has.num || said.at(-1) === bare || said.slice(-2).join("") === bare) return line;
  return `${line} #${unit}`;
}
/** The home a feed record is about (js/homekey.js), also when its address may not be shown. For the server only. */
export const recordHomeKey = (rec) => homeKey(`${streetOf(rec)}, ${rec.City || ""}, FL ${rec.PostalCode || ""}`, rec.PostalCode);

/** Full listing (for the detail view). Returns null if the listing may not be displayed. */
export function normalizeListing(rec, { syncedAt } = {}) {
  if (rec.InternetEntireListingDisplayYN === false) return null; // seller opted out of internet display
  const coords = fixCoords(rec.Latitude, rec.Longitude);
  if (!coords) return null; // missing or impossible location: can't map it
  const [lat, lng] = coords;

  const showAddress = rec.InternetAddressDisplayYN !== false;
  const type = mapType(rec.PropertySubType, rec.PropertyType);
  const street = streetOf(rec, type);
  const city = titleCase(rec.City);
  const county = String(rec.CountyOrParish || "").replace(/\s+county$/i, "");
  const where = addressOf({ City: city, County: county }, { street: false, state: rec.StateOrProvince || "FL", zip: false }); // no city given: its county
  const photos = normalizePhotos(rec);
  const price = Number(rec.ListPrice) || 0;
  const living = Number(rec.LivingArea) || 0;
  const original = Number(rec.OriginalListPrice) || price;
  const listed = rec.OnMarketDate || rec.ListingContractDate || null;
  const lot = Number(rec.LotSizeSquareFeet) || (Number(rec.LotSizeAcres) ? Math.round(Number(rec.LotSizeAcres) * 43560) : 0);
  const cooling = list(rec.Cooling);
  const leasing = list(rec.Leasing_sp_Permitted_sp_Details_co_Leasing_sp_Permitted_sp_Details);
  const leaseLimits = list(rec.Other_sp_Leasing_sp_Restrictions_co_Other_sp_Leasing_sp_Restrictions);
  const bb = bedsBaths(rec, type);

  return {
    ListingId: String(rec.ListingKey),
    ListingKey: String(rec.ListingKey),
    MlsNumber: rec.ListingId ? String(rec.ListingId) : null,
    Source: "mls",
    ListPrice: price,
    UnparsedAddress: showAddress ? `${streetCase(street)}, ${where} ${rec.PostalCode || ""}`.trim() : `Address withheld, ${where}`,
    StreetAddress: showAddress ? streetCase(street) : "Address withheld",
    AddressHidden: !showAddress,
    // The seller said no to consumer comments and reviews on this listing (IDX rule): no tour reviews shown.
    CommentsOff: rec.InternetConsumerCommentYN === false,
    UnitNumber: rec.UnitNumber || null,
    ParcelNumber: rec.ParcelNumber ? String(rec.ParcelNumber).trim() : null,
    City: city,
    StateOrProvince: rec.StateOrProvince || "FL",
    PostalCode: rec.PostalCode ? String(rec.PostalCode).slice(0, 5) : "",
    County: county,
    Neighborhood: titleCase(rec.SubdivisionName) || city,
    BedroomsTotal: bb.beds,
    BathroomsTotalInteger: bb.baths,
    LivingArea: living,
    PropertyType: type,
    Latitude: lat,
    Longitude: lng,
    ListOfficeName: rec.ListOfficeName || "",
    ListOfficePhone: rec.ListOfficePhone || "",
    ListOfficeEmail: rec.ListOfficeEmail || "",
    PricePerSqFt: living ? Math.round(price / living) : 0,
    ModificationTimestamp: rec.ModificationTimestamp || null,
    PhotosChangeTimestamp: rec.PhotosChangeTimestamp || null,
    SyncedAt: syncedAt || new Date().toISOString(),
    VirtualTourURL: rec.VirtualTourURLUnbranded || null,
    primaryPhotoUrl: photos[0]?.medium || null,
    photoCount: Math.max(Number(rec.PhotosCount) || 0, photos.length),
    photos,
    demo: {
      StandardStatus: rec.StandardStatus || "Active",
      OriginalListPrice: original,
      PriceReduced: original > price,
      ListingContractDate: listed ? String(listed).slice(0, 10) : null,
      DaysOnMarket: Number.isFinite(Number(rec.DaysOnMarket)) ? Number(rec.DaysOnMarket) : daysSince(listed),
      YearBuilt: Number(rec.YearBuilt) || null,
      NewConstructionYN: yes(rec.NewConstructionYN),
      StoriesTotal: Number(rec.StoriesTotal) || null,
      LotSizeSquareFeet: lot || null,
      AssociationFee: hoaFee(rec),
      // Condos always have an association; a townhouse or house whose listing says it has one. No fee given → unknown.
      HoaMissing: !hoaFee(rec) && (type === "Condo" || yes(rec.AssociationYN)),
      ArchitecturalStyle: list(rec.ArchitecturalStyle) || null,
      TaxAnnualAmount: Number(rec.TaxAnnualAmount) || null,
      PoolPrivateYN: yes(rec.PoolPrivateYN),
      WaterfrontYN: yes(rec.WaterfrontYN),
      View: list(rec.View) || null,
      FireplaceYN: yes(rec.FireplaceYN),
      CentralAir: /central/i.test(cooling),
      GarageSpaces: Number(rec.GarageSpaces) || 0,
      Units: bb.units,
      // Condos: floor of the unit, and corner / end unit (MLS unit description). See unitFloor.
      UnitFloor: unitFloor(rec, type),
      CornerUnit: /corner|end unit/i.test(list(rec.Unit_sp_Description_co_Unit_sp_Description)),
      UnitDescription: list(rec.Unit_sp_Description_co_Unit_sp_Description) || null,
      Basement: false,
      SeniorCommunityYN: yes(rec.SeniorCommunityYN) || yes(rec.General_sp_Property_sp_Information_co_Senior_sp_Community_sp_YN),
      // MLS "special listing conditions". An auction is its own type of sale; a bank-owned home sold at
      // auction has both.
      Foreclosure: /reo|real estate owned|foreclos|bank owned/i.test(list(rec.SpecialListingConditions)),
      Auction: /auction/i.test(list(rec.SpecialListingConditions)),
      ShortSale: /short sale/i.test(list(rec.SpecialListingConditions)),
      VirtualTour: !!rec.VirtualTourURLUnbranded,
      GatedCommunity: yes(rec.General_sp_Property_sp_Information_co_Gated_sp_Community_sp_YN) || /gated|security gate|guard/i.test(list(rec.SecurityFeatures)),
      SolarPanels: !!list(rec.Power_sp_Production_co_Annual_sp_Status) || SOLAR_TEXT.test(`${list(rec.GreenEnergyEfficient)} ${list(rec.Electric)} ${rec.PublicRemarks || ""}`),
      EVCharging: EV_TEXT.test(`${list(rec.ParkingFeatures)} ${list(rec.Electric)} ${list(rec.GreenEnergyEfficient)} ${rec.PublicRemarks || ""}`),
      ImpactWindows: /complete|partial/i.test(list(rec.Storm_sp_Protection_co_Impact_sp_Glass)) || /impact/i.test(list(rec.Storm_sp_Protection_sp_Details_co_Storm_sp_Protection_sp_Details)),
      BoatDock: /^(yes|available)/i.test(list(rec.Boat_sp_and_sp_Dock_sp_Information_co_Dock)) || /dock/i.test(list(rec.Boat_sp_and_sp_Dock_sp_Features_co_Boat_sp_and_sp_Dock_sp_Features)),
      OceanAccess: /ocean access|ocean front|no fixed bridge|intracoastal/i.test(list(rec.WaterfrontFeatures)),
      GolfCommunity: /golf/i.test(`${list(rec.View)} ${list(rec.LotFeatures)}`),
      // Concrete block / CBS construction (Florida buyers and insurers look for it).
      CBS: /\bcbs\b|block|concrete/i.test(list(rec.ConstructionMaterials)),
      // Structure (listing page)
      Construction: list(rec.ConstructionMaterials) || null,
      Roof: list(rec.Roof) || null,
      Foundation: list(rec.FoundationDetails) || null,
      Windows: list(rec.WindowFeatures) || null,
      StormProtection: [list(rec.Storm_sp_Protection_co_Impact_sp_Glass) && `Impact glass: ${list(rec.Storm_sp_Protection_co_Impact_sp_Glass)}`,
        list(rec.Storm_sp_Protection_sp_Details_co_Storm_sp_Protection_sp_Details)].filter(Boolean).join("; ") || null,
      // Short-term rentals allowed (and not separately prohibited).
      // From the description (js/remarks.js; index schema 11): a club joining / initiation fee or mandatory membership,
      // lot rent or a land lease (the amount, when given), and a "single family" unit the description calls a condo.
      UpfrontFee: hasBigUpfrontFee(rec.PublicRemarks),
      ...(() => { const lr = lotRent(rec.PublicRemarks); return { LotRent: lr?.amount ?? null, LotRentMissing: !!lr && !lr.amount }; })(),
      TypeConflict: type === "Single Family" && !!rec.UnitNumber && describedAsCondo(rec.PublicRemarks),
      ShortTermRental: /short term rentals? allowed/i.test(leasing) && !/short term rentals? prohibited|leasing prohibited$/i.test(leaseLimits),
      FloodZone: null,
      PublicRemarks: rec.PublicRemarks || "",
      // Other MLS details the keyword search looks through but the listing page doesn't list, so the page can
      // say where a keyword was found (listing page only; not in the search index).
      MoreDetails: Object.fromEntries([
        ["Subdivision", rec.SubdivisionName], ["Waterfront features", list(rec.WaterfrontFeatures)],
        ["Boat & dock features", list(rec.Boat_sp_and_sp_Dock_sp_Features_co_Boat_sp_and_sp_Dock_sp_Features)],
        ["Lot features", list(rec.LotFeatures)], ["Parking", list(rec.ParkingFeatures)], ["Security", list(rec.SecurityFeatures)],
      ].filter(([, v]) => v && String(v).trim())),
    },
  };
}

/** Compact version for the map/search index: no remarks, no photo list. */
export function toIndexEntry(listing) {
  const { photos, demo, ...rest } = listing;
  const { PublicRemarks, MoreDetails, ...d } = demo;
  return { ...rest, demo: d };
}
