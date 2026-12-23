// Spark / Flexmls WebAPI client (server-side only).
// Supports the RESO Web API (…/Reso/OData/Property) and the Spark REST API (…/v1/listings).
// Credentials come from the environment and are only ever sent to the Spark API.

import { idxConfig, ACTIVE } from "./config.mjs";

// Fields the app uses. Anything else stays in the MLS.
export const RESO_SELECT = [
  "ListingKey", "ListingId", "StandardStatus", "MlsStatus", "ListPrice", "OriginalListPrice",
  "UnparsedAddress", "StreetNumber", "StreetName", "UnitNumber", "City", "StateOrProvince", "PostalCode", "CountyOrParish",
  "SubdivisionName", "Latitude", "Longitude",
  "PropertyType", "PropertySubType", "BedroomsTotal", "BathroomsTotalInteger", "BathroomsFull", "BathroomsHalf",
  "LivingArea", "LotSizeAcres", "YearBuilt", "StoriesTotal", "GarageSpaces",
  "AssociationFee", "AssociationFeeFrequency", "AssociationYN", "Financial_sp_Information_co_Estimated_sp_Monthly_sp_Assoc_sp_Recurring_sp_Fee3", "TaxAnnualAmount", "PoolPrivateYN", "WaterfrontYN", "View",
  "FireplaceYN", "Cooling", "NewConstructionYN", "SeniorCommunityYN", "ArchitecturalStyle",
  "PublicRemarks", "DaysOnMarket", "OnMarketDate", "ListingContractDate",
  "ListOfficeName", "ListOfficePhone", "ListOfficeEmail", "ListAgentFullName",
  "VirtualTourURLUnbranded", "ModificationTimestamp", "PhotosChangeTimestamp", "PhotosCount",
  "InternetEntireListingDisplayYN", "InternetAddressDisplayYN",
  // Seller's choice on consumer comments and reviews (false on about a third of listings; confirmed with
  // .github/workflows/feed-fields.yml, Dec 2026). false: no tour reviews or ratings shown with the listing.
  "InternetConsumerCommentYN",
  // Feature filters (field names confirmed against the BeachesMLS feed; "_sp_" fields are local).
  "ConstructionMaterials", "SecurityFeatures", "WaterfrontFeatures", "LotFeatures", "SpecialListingConditions",
  "General_sp_Property_sp_Information_co_Senior_sp_Community_sp_YN",
  "General_sp_Property_sp_Information_co_Gated_sp_Community_sp_YN",
  "Leasing_sp_Permitted_sp_Details_co_Leasing_sp_Permitted_sp_Details",
  "Other_sp_Leasing_sp_Restrictions_co_Other_sp_Leasing_sp_Restrictions",
  "Storm_sp_Protection_co_Impact_sp_Glass",
  "Storm_sp_Protection_sp_Details_co_Storm_sp_Protection_sp_Details",
  "Boat_sp_and_sp_Dock_sp_Information_co_Dock",
  "Boat_sp_and_sp_Dock_sp_Features_co_Boat_sp_and_sp_Dock_sp_Features",
  "ParkingFeatures", "Electric", "GreenEnergyEfficient", "Power_sp_Production_co_Annual_sp_Status",
  // County parcel / folio number: listing pages link to the county records with it.
  // (Confirmed in the BeachesMLS feed by the daily record check, Nov 2026.)
  "ParcelNumber",
  // Multi-family: the feed leaves BedroomsTotal/Bathrooms empty and gives beds and baths per unit
  // (field names and fill rates confirmed with .github/workflows/feed-fields.yml, Dec 2026).
  "NumberOfUnitsTotal",
  "Unit_sp_1_sp_Details_co_Beds_sp_Total", "Unit_sp_2_sp_Details_co_Beds_sp_Total2", "Unit_sp_3_sp_Details_co_Beds_sp_Total3", "Unit_sp_4_sp_Details_co_Beds_sp_Total4",
  "Unit_sp_1_sp_Details_co_Baths_sp_Full", "Unit_sp_2_sp_Details_co_Baths_sp_Full2", "Unit_sp_3_sp_Details_co_Baths_sp_Full3", "Unit_sp_4_sp_Details_co_Baths_sp_Full4",
  "Unit_sp_1_sp_Details_co_Baths_sp_Half", "Unit_sp_2_sp_Details_co_Baths_sp_Half2", "Unit_sp_3_sp_Details_co_Baths_sp_Half3", "Unit_sp_4_sp_Details_co_Baths_sp_Half4",
  // Condo unit floor and unit description ("Corner/End Unit", "High Rise"...): floor filters. Confirmed with
  // .github/workflows/feed-fields.yml (Dec 20, 2026): floor on 50 of 50 sampled condos, description on 30.
  "General_sp_Property_sp_Information_co_Unit_sp_Floor_sp__pound_2", "Unit_sp_Description_co_Unit_sp_Description",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// `deadline` (ms timestamp): never wait past it, so a slow response can't push a scheduled
// function over Netlify's 30-second limit (which would lose the whole run's progress).
export async function sparkGet(url, { attempts = 4, deadline } = {}) {
  const cfg = idxConfig();
  if (cfg.mock) throw new Error("sparkGet called in mock mode");
  const left = () => (deadline ? deadline - Date.now() : 25000);
  for (let attempt = 1; ; attempt++) {
    if (left() < 1500) throw new Error("Out of time for this run (will continue next run)");
    let res;
    try {
      res = await fetch(url, {
        signal: AbortSignal.timeout(Math.min(25000, left())),
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          "X-SparkApi-User-Agent": cfg.userAgent,
          Accept: "application/json",
        },
      });
    } catch (e) {
      if (attempt >= attempts || left() < 1000 * 2 ** attempt + 3000) throw e;
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    if (res.ok) return res.json();
    // Rate limited or temporary server trouble: back off and retry.
    if ((res.status === 429 || res.status >= 500) && attempt < attempts) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
      if (left() < wait + 3000) throw new Error(`Spark API ${res.status} (will retry next run)`);
      await sleep(wait);
      continue;
    }
    const body = await res.text().catch(() => "");
    // Never echo the token; the body is the API's own error message.
    throw new Error(`Spark API ${res.status}: ${body.slice(0, 300)}`);
  }
}

// Query strings with spaces encoded as %20 (not "+"): not every OData server treats "+" as a space.
const qs = (params) => Object.entries(params)
  .map(([k, v]) => `${k.startsWith("$") ? k : encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");

const odataQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sparkQuote = (s) => `'${String(s).replace(/'/g, "\\'")}'`;

function resoAreaFilter(cfg) {
  const counties = cfg.counties.map((c) => `CountyOrParish eq ${odataQuote(c)}`).join(" or ");
  const types = cfg.propertyTypes.map((t) => `PropertyType eq ${odataQuote(t)}`).join(" or ");
  const state = cfg.state ? `StateOrProvince eq ${odataQuote(cfg.state)}` : "";
  return [state, counties && `(${counties})`, types && `(${types})`].filter(Boolean).join(" and ");
}

function sparkAreaFilter(cfg) {
  const counties = cfg.counties.map((c) => `CountyOrParish Eq ${sparkQuote(c)}`).join(" Or ");
  const types = cfg.propertyTypes.map((t) => `PropertyType Eq ${sparkQuote(t)}`).join(" Or ");
  const state = cfg.state ? `StateOrProvince Eq ${sparkQuote(cfg.state)}` : "";
  return [state, counties && `(${counties})`, types && `(${types})`].filter(Boolean).join(" And ");
}

/**
 * Builds the first-page URL for a query.
 *  kind "active": every active listing (initial sync), with photos.
 *  kind "changed": anything modified or re-photographed since `since` (any status, so
 *                  listings that went off-market show up and can be purged), with photos.
 *  kind "keys":    keys of every active listing (nightly reconcile), no photos.
 */
export { qs };

export function firstPageUrl(kind, { since } = {}) {
  const cfg = idxConfig();
  if (cfg.flavor === "reso") {
    const area = resoAreaFilter(cfg);
    let filter;
    if (kind === "changed") filter = `(ModificationTimestamp gt ${since} or PhotosChangeTimestamp gt ${since})${area ? ` and ${area}` : ""}`;
    else filter = `StandardStatus eq ${odataQuote(ACTIVE)}${area ? ` and ${area}` : ""}`;
    const p = { $filter: filter, $top: String(cfg.pageSize) };
    if (kind === "keys") p.$select = "ListingKey";
    else {
      p.$select = RESO_SELECT.join(",");
      // Bulk sync only needs the cover photo; the full gallery is fetched when a listing is opened.
      // (Expanding every photo makes each page ~35x larger and the initial load far slower.)
      p.$expand = "Media($select=MediaURL,Order,MediaCategory,PreferredPhotoYN;$orderby=Order;$top=1)";
    }
    return `${cfg.baseUrl}/Property?${qs(p)}`;
  }
  // Spark REST API
  const area = sparkAreaFilter(cfg);
  let filter;
  if (kind === "changed") filter = `(ModificationTimestamp Gt ${since} Or PhotosChangeTimestamp Gt ${since})${area ? ` And ${area}` : ""}`;
  else filter = `StandardStatus Eq ${sparkQuote(ACTIVE)}${area ? ` And ${area}` : ""}`;
  const p = { _filter: filter, _limit: String(Math.min(cfg.pageSize, 25)), _pagination: "1", _page: "1" };
  if (kind === "keys") p._select = "ListingKey";
  else p._expand = "PrimaryPhoto,Photos";
  return `${cfg.baseUrl}/listings?${qs(p)}`;
}

/**
 * What the MLS says now about a few listings (50 at most: the feed refuses over 75 conditions), whatever their status:
 * Map(key -> { status, mls, off, hidden }), without the ones it doesn't know. Throws when the answer can't be read.
 */
export async function fetchStatuses(keys, { deadline } = {}) {
  const cfg = idxConfig(), out = new Map();
  let records;
  const fields = ["ListingKey", "StandardStatus", "MlsStatus", "InternetConsumerCommentYN", "InternetAddressDisplayYN"];
  if (cfg.mock) {
    const { mockRecords } = await import("./mock.mjs");
    records = cfg.sampleData ? mockRecords().filter((r) => keys.includes(String(r.ListingKey))) : [];
  } else if (cfg.flavor === "reso") {
    ({ records } = await fetchPage(`${cfg.baseUrl}/Property?${qs({ $filter: keys.map((k) => `ListingKey eq ${odataQuote(k)}`).join(" or "), $top: String(keys.length), $select: fields.join(",") })}`, { deadline }));
  } else ({ records } = await fetchPage(`${cfg.baseUrl}/listings?${qs({ _filter: keys.map((k) => `ListingKey Eq ${sparkQuote(k)}`).join(" Or "), _limit: "50", _select: fields.join(",") })}`, { deadline }));
  for (const r of records) out.set(String(r.ListingKey), { status: r.StandardStatus || "", mls: r.MlsStatus || "", off: r.InternetConsumerCommentYN === false, hidden: r.InternetAddressDisplayYN === false });
  return out;
}

/** Fetches one page; returns { records, next } where next is the following page URL or null. */
export async function fetchPage(url, { deadline } = {}) {
  const cfg = idxConfig();
  const json = await sparkGet(url, { deadline });
  if (cfg.flavor === "reso") {
    if (!Array.isArray(json?.value)) throw new Error("The MLS answer had no list of listings"); // never read as "there are none"
    const next = json["@odata.nextLink"] || null;
    if (next && next === url) throw new Error("The MLS sent the same page twice");
    return { records: json.value, next };
  }
  const d = json.D || json.d || {};
  if (!Array.isArray(d.Results)) throw new Error("The MLS answer had no list of listings");
  const records = d.Results.map((r) => ({ ...(r.StandardFields || {}), ListingKey: r.StandardFields?.ListingKey || r.Id }));
  const pg = d.Pagination;
  let next = null;
  if (pg && pg.CurrentPage < pg.TotalPages) next = url.replace(/([?&]_page=)\d+/, `$1${pg.CurrentPage + 1}`);
  return { records, next };
}
