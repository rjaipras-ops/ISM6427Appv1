# Likely search and chat requests (study, Dec 6 2026)

How buyers are likely to ask the chat assistant and the search box for homes, tested against the real
listing index (57,175 listings) with the phrase search, and a sample through the live AI search.
The test set and harness live in the session scratchpad; the cases that matter are in
`tests/search-prompts.test.mjs` and `tests/schools-filter.test.mjs`.

## Groups of requests (most likely first)

1. Basics: place + price + beds/baths + type ("3 bed house in Pembroke Pines under 500k"). Worked.
2. Monthly budget ("payment under $2,500") and HOA ("HOA under 400 a month"). Phrase search misread
   both (as a $2.5M price, and as a payment). Fixed.
3. Condo rules: pets, 55+, renting it out, special assessments, FHA approval, first floor, washer/dryer.
   - 55+ only: was impossible (the site could only hide 55+). Added `seniorOnly`.
   - Pets: AI searched the word "pets" (also matches "no pets"). Added `petsOk` from description phrases.
   - Renting out: AI used short-term rentals. Added `rentalsOk` (description says rentals allowed).
   - Special assessments, FHA approval: no MLS field. "no special assessment" used to become a keyword that
     found listings WITH one; now reported as something the site can't filter. FHA stays a keyword.
4. Storms and flooding: "not in a flood zone" returned ZERO homes: the MLS feed has no flood zone.
   Fixed with FEMA's flood map per listing (daily job, Miami-Dade, Broward, Palm Beach).
5. Water and beach: "ocean view" matched any view (22k); added `viewKind` (ocean, water, golf, city).
   "Near/walk to the beach": no distance data yet (the beach-location source didn't load); next round.
   The AI must never use "beach" as a keyword (city names contain "Beach").
6. Commute ("within 30 minutes of downtown Miami"): the commute tool existed but the AI and phrase
   search couldn't set it. Added commuteQ/commuteMin/commuteMode.
7. Schools ("next to an A school"): added the school filter (district zones + DOE grades).
8. Neighborhoods: "Kendall", "Little Havana", "Westchester" find few homes, because 8,223 Miami-Dade
   listings say only "Miami". Next round: Census place (CDP) boundaries per listing.
9. Deals: foreclosures worked; short sales had a flag but no filter. Added `shortSale`.
10. Spanish: the AI handles it; the phrase search (fallback) is English only.

## Reliability

About 1 in 6 live AI calls failed during a quick burst of requests (Gemini free-tier rate limit). Both the AI search and the chat now
try the next model on 429/5xx (each model has its own free quota) before giving up.

## Next round (not built)

- Distance to the beach (needs a beach-location source).
- Neighborhood / unincorporated community names (Census CDP boundaries).
- Annual leasing rules and pet rules from MLS fields, if BeachesMLS exposes them (would replace the
  description phrases; needs a field probe).
- Real usage: compare this list with the typed searches on the admin page's Search insights tab.
