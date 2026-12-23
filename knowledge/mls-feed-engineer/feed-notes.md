# MLS feed notes

- RESO Web API (replication endpoint). Token in Netlify `SPARK_API_BEARER_TOKEN` and the GitHub
  secret of the same name (daily record check). Never print it.
- Active listings statewide; property types Residential, Residential Income, Land, Farm
  (INDEX_SCHEMA 6). The search index is a compact subset; full records are fetched when a listing
  page opens and cached for one sync interval.
- `ParcelNumber` is in the feed (confirmed Nov 2026); listing pages use it for county record links.
- Sync: scheduled every 5 minutes, works every 15 (IDX_SYNC_INTERVAL_MINUTES; changes since last run), daily reconcile of active keys.
- Rate limit: two full pulls of ~45,000 listings within 20 minutes got HTTP 429 (Nov 24, 2026).
  The daily record check now selects ~30 fields, waits 3 s between pages and honors Retry-After.
- Optional structure fields (Roof, FoundationDetails, WindowFeatures) are requested with a
  fallback if the feed rejects them (HTTP 400).
- County names come without " County" (Palm Beach, Broward, Miami-Dade).

## Wrong map points (Dec 18, 2026)
- Agents type the MLS latitude/longitude; fixCoords (normalize.mjs) only repairs swapped or negated values inside Florida.
- On Dec 18, 2026, 416 of 57,120 listings sat unusually far from their ZIP's other listings (more than 8 km, and more than
  4x the ZIP's typical distance). Checked against the county parcel with the listing's MLS parcel number: 195 were
  on their parcel (the ZIP was mistyped), 40 were wrong, and 181 couldn't be checked (no parcel in the state layer).
- Dec 18 lesson: the first version ran in the sync's spare time and never ran live (delta runs use the whole budget).
  Now netlify/functions/idx-geocheck-scheduled.mjs runs it every hour (every 5 minutes until Dec 20, 2026: each run reads the 20 MB index, too much compute) (farthest first, 4 at a time), saves results in the
  "geo-checks" blob keyed by the MLS point, and leaves wrong-point listings off the site. If the agent fixes the point,
  the listing comes back on the next sync. Listings that couldn't be checked are retried after 30 days.
- The parcel layer is fast by parcel ID (about 1 s) but address LIKE queries take ~55 s and fail: don't use them.

## Listings download format (Dec 19, 2026)
- The site loads /api/idx/listings-v2: text columns with few distinct values (city, ZIP, county, home type, office
  name and phone, status, view, style) are sent once in `dicts` and rows hold their position; brotli quality 5.
  4.2 MB on the wire for 57k homes instead of 5.4 MB. js/store.js decodeIndex reads both formats.
- /api/idx/listings (old format, gzip) stays for older open pages and scripts/records/sources/listings.mjs.
- Return visits use the copy saved in Cache Storage ("itoured-feed", under 6 hours old); localStorage
  "itoured.feedAt" tells index.html to skip its early download. sw.js must not delete that cache.

## Auctions (Dec 19, 2026)
- demo.Auction (index flag, schema 8) from SpecialListingConditions /auction/. Foreclosure no longer counts auctions
  and now also matches "Real Estate Owned". Before the change 34 of the 71 live descriptions that mention "auction"
  were flagged Foreclosure (107 foreclosure-flagged in all).
- The held rental income filter (commit 7569754) also used schema 8: bring it back as 10 (9 is the floor filters).

## Unit floor (Dec 20, 2026)
- Feed field check (.github/workflows/feed-fields.yml, condo, 50 active condos; `values` input totals pick-list values):
  `General_sp_Property_sp_Information_co_Unit_sp_Floor_sp__pound_2` (Unit Floor #) on 50 of 50; floors 1 to 40, plus one
  "1211" (the unit number typed in). `Unit_sp_Description_co_Unit_sp_Description` on 30 (Corner/End Unit 9, Interior
  Hallway 8, High Rise 8, Exterior Catwalk 4, Studio 3, Garden Apartment 2). EntryLevel / EntryLocation on about 20
  (mixed values). No CommonWalls field ("no units above / below") in the feed.
- normalize.mjs unitFloor(): condos only; 1 to 100, and not above StoriesTotal when that is 2 or more. demo.UnitFloor (index
  column) and demo.CornerUnit (index flag), schema 9. Top floor = UnitFloor equals StoriesTotal (js/filters.js floorInfo).
- AssociationFee is on all 50 sampled condos (41 monthly, 9 quarterly); about 1.3% of all condos have none (326 of 25,098
  on Dec 17). `Financial_sp_Information_co_Estimated_sp_Monthly_sp_Assoc_sp_Recurring_sp_Fee3` is on 36 of 50 (not used yet).

## HOA not given and wrong map points kept (Dec 20, 2026)
- AssociationYN is in the feed (true on 50 of 50 sampled condos). normalize.mjs hoaFee(): AssociationFee per month, else
  `Financial_sp_Information_co_Estimated_sp_Monthly_sp_Assoc_sp_Recurring_sp_Fee3`. demo.HoaMissing (index flag): no fee,
  and a condo or AssociationYN true. Both fields are in RESO_SELECT; they fill in with the schema 9 re-pull.
- Wrong-map-point listings are no longer removed: the sync sets the NoPin index flag and detail.mjs returns listing.NoPin.
  The browser keeps them off the map and out of location filters (js/filters.js); a place search finds them.
- Open houses (Dec 22, 2026): `/OpenHouse` works with our key: about 700 records on 400 listings, one page of 1,000,
  3 seconds. Times are UTC (`OpenHouseStartTime`, `OpenHouseEndTime`); there is no OpenHouseDate. A few dates are typing
  mistakes (years away), so netlify/lib/openhouses.mjs keeps 90 days, 12 hours at most, starting 7 am to 8 pm local.
- About 460 active listings have `City` null; the county is usually filled ("Other" on some). The site shows the county.

## Asking about single listings (Dec 23, 2026, checked on the live feed)
- A filter may hold at most 75 conditions ("ListingKey eq … or …"), else HTTP 400. The site asks about 49 plus one control.
- Answered with their status: Active, Closed, Pending, Active Under Contract, Coming Soon. None came back for Withdrawn, Expired
  or Hold; Canceled timed out. A key that the feed no longer has is simply missing from the answer.
- The check: Actions > Feed field check, kind "statuses" (counts only).
