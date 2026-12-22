# Open questions for BeachesMLS (owner asks)

1. May IDX listing pages show public-record values (county value, living area, sales) beside
   listing data, in neutral wording?
2. Does a listing broker's opt-out of automated valuations cover a public-record comparison or a
   tax estimate? (Also the SEFMLS rule on value estimates.)
3. May the last sale date and price from county records appear on active listings?
4. May IDX data be used for internal quality checks and reports that are never displayed?
5. May IDX data be used to train internal models, and may results be shown?
6. May listing descriptions be shown machine-translated on the Spanish site?
7. Is the brokerage name alone at the top (agent name and license in the footer) enough for 20.2.5?
8. May aggregate market statistics from the IDX feed (counts, median list price, price cuts by city) be published?
9. The chat assistant shows up to 3 matching listings inside the chat (price, beds/baths, address,
   "Courtesy of <office> · BeachesMLS", photo thumbnail) with a link to the full listing. Is that
   enough attribution for a listing shown in a chat window, or must the BMLS logo appear there too?
10. May IDX search results be filtered by non-MLS public school data (district attendance zones,
    Florida DOE grades), and may listing pages show it with its source named? Is specific wording
    required for school information (e.g. "verify school assignment")?
11. May the daily job use the feed's latitude/longitude to derive public data shown on the site
    (assigned schools)? Related to question 4.

## Rent and yield (Dec 10, 2026, owner asked for "expected rent or ROI")
A filter on the rent the listing itself reports (income properties: units' actual rents, gross income)
and the gross yield computed from it was built and tested, then held back by the owner pending
research (commit 7569754; restore with `git revert` of the commit that removed it). Questions:
1. May an IDX site show a gross yield computed from listing-reported rent and price?
2. An estimated rent for every home (e.g. HUD Small Area Fair Market Rents): an automated estimate next to
   listings, which the SEFMLS rule and NAR's broker opt-out may restrict. Not built.

## Where the listing brokerage may sit on a listing page (owner question, Dec 16, 2026)

The owner asked whether "Listing courtesy of <office>" can move from under the price to the bottom of the page.
The NAR model IDX rule, which MLS rules follow, says the listing firm and its email or phone must be shown "in a
reasonably prominent location and in a readily visible color and typeface not smaller than the median used in the
display of listing data". The bottom of a long page, below the disclaimers, is unlikely to count as reasonably
prominent, so it was not moved. Option offered instead (not built): keep one plain line near the price
("Listing courtesy of <office> · phone", normal text size) and move the boxed BeachesMLS logo, MLS number and
update times down to the source section at the bottom, which already shows them. Confirm with BeachesMLS.
Update, same day: the owner asked to match Zillow. Zillow's page for a BeachesMLS listing shows "Listed by: agent,
phone, brokerage · Source: BeachesMLS, MLS # · logo · Listing updated" right under the description, before
Facts & features. iToured now does the same: the full box (logo, firm, phone and email, MLS #, update times) sits
right under "About this home", which moved up to follow Key facts, in the same text size as the description. On
phones the description is cut to 7 lines with "Show more", as on Zillow. Still worth confirming with BeachesMLS.
Update, later the same day (owner's order): Key facts, Construction, Tour reviews, Public records, then the full
listing brokerage box as its own block, then "About this home", Flood, Places, Schools, Features. The box stays the
same size and style (15px, same as the description) and sits just above the description; on an iPhone it is about
2,300-3,000 px down the page (live site: about 690), depending on how long the public records section is. Still
worth confirming the placement with BeachesMLS.

12. (Dec 17, 2026) May fields from the IDX feed (home type, ZIP) be kept on user-written reviews after the listing
    goes off-market, and used for reviewer badges that are not shown on listing pages? For now they are sent only to
    the review's own author, never in the public review data.

13. (Dec 18, 2026) Some MLS map points are far from the home (a Fort Lauderdale townhouse was placed in the ocean
    off Cape Canaveral, 242 km away). When the county parcel with the listing's own MLS parcel number is in the
    listing's ZIP area and the MLS point is more than 2 km from it, the listing is now left off the site
    (netlify/lib/geocheck.mjs; about 40 of 57,000 listings on Dec 18). May an IDX site instead place the pin
    (and look up flood zone, schools and places) at the county parcel, which changes the MLS latitude/longitude?
    Related: placing every home from its address with the U.S. Census geocoder, also not built.

14. (Dec 21, 2026) Seller review opt-out (InternetConsumerCommentYN false on 17 of 50 sampled active condos). The rule
    (NAR model IDX rules, from the 2008 DOJ settlement) covers an IDX site that lets third parties write comments or
    reviews about particular listings, or links to them, "in immediate conjunction with the listing". Built (pending
    deploy): those listings show no reviews or ratings anywhere on itoured.com and take no new ones; "Look up a home"
    also hides them while the home is listed. Questions for BeachesMLS: (a) May tour reviews of an opted-out home be
    shown on a separate page keyed by address that shows no MLS data and is not linked from or shown next to the
    listing (like the /reviews/<home> pages used after a home leaves the market)? (b) May "Look up a home" (public
    records only) show them? (c) Is the field set by the seller on the listing input form, and what is its default? (d) May reviews of an
    opted-out home be collected while it is listed (shown nowhere) and published only after it leaves the market? The
    rule's wording turns off the feature that "allows third-parties to write" reviews, not only their display.
15. (Dec 22, 2026) Open houses: the IDX feed's OpenHouse list (all "Public") is shown as day and time only, on the listing's
    card and page. Agents' open house remarks are not shown (they may hold gate codes or phone numbers). Any rule on how
    open houses must be displayed, or on showing the remarks?
