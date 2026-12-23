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

14. (Dec 21, 2026; updated Dec 23) Seller review opt-out (InternetConsumerCommentYN false: 21,909 of 56,856 active listings,
    39%, on Dec 23). BeachesMLS rule 20.2.8 (2026 rulebook): reviews and comments, or links to them, shown next to a listing
    "shall be disabled or discontinued for the seller's listings at the request of the seller", and a site may tell its
    customers that the feature was disabled at the seller's request. What the site does: such a home shows no reviews, ratings
    or counts anywhere on itoured.com (netlify/lib/visibility.mjs, one rule for every page), including under another listing of
    the same home, while under contract (Pending, Active Under Contract) and while temporarily off market (the listing agreement
    still stands). Reviews are still taken and kept, shown to nobody but their author and the admin, and shown once the MLS says
    the listing ended or the seller lifts the request. Owner's decision, Dec 23, 2026: keep collecting, and keep them hidden
    until the listing is removed or the request changes.
    Still a gray area, to ask BeachesMLS: (a) does the rule also turn off WRITING a review that is shown nowhere while the home
    is listed? (b) May such a review be published once the listing has ended, and what if the home is listed again without the
    request? (c) Is the field set by the seller on the listing input form, and what is its default?
15. (Dec 22, 2026) Open houses: the IDX feed's OpenHouse list (all "Public") is shown as day and time only, on the listing's
    card and page. Agents' open house remarks are not shown (they may hold gate codes or phone numbers). Any rule on how
    open houses must be displayed, or on showing the remarks?
16. (Dec 23, 2026) Hidden addresses (InternetAddressDisplayYN false; none among the active listings that day): the site
    leaves out the address, unit, parcel number and county records. May the map still show the exact point the MLS sends?
