# MLS feed notes

- RESO Web API (replication endpoint). Token in Netlify `SPARK_API_BEARER_TOKEN` and the GitHub
  secret of the same name (daily record check). Never print it.
- Active listings statewide; property types Residential, Residential Income, Land, Farm
  (INDEX_SCHEMA 6). The search index is a compact subset; full records are fetched when a listing
  page opens and cached for one sync interval.
- `ParcelNumber` is in the feed (confirmed Nov 2026); listing pages use it for county record links.
- Sync: every 5 minutes (changes since last run), daily reconcile of active keys.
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
  Now netlify/functions/idx-geocheck-scheduled.mjs runs it every 5 minutes (farthest first, 4 at a time), saves results in the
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
- The held rental income filter (commit 7569754) also used schema 8: bring it back as 9.
