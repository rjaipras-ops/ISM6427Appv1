# Working on itoured.com

## Saving and deploying (Netlify credits)

Every push to the production branch normally starts a Netlify deploy, and each deploy costs
15 credits. To keep that under the owner's control:

- **Save every change to GitHub right away**, on both `claude/admiring-hypatia-xexmgo`
  (production) and `main`, with `[skip netlify]` in the commit message. That stores the work
  without deploying.
- **Deploy only in batches the owner asks for.** A batch is about 10 site changes unless the
  owner says otherwise. When they say "push a batch" (or "publish"), push a normal commit
  without `[skip netlify]` (an empty commit is fine if nothing new is pending); every change
  saved since the last deploy goes live together.
- **Show the owner screenshots of site changes before they are published** (phone and desktop
  where layout is involved).
- Changes that only touch `scripts/records/` (the daily record check, run by GitHub Actions)
  never need a Netlify deploy.

Keep a running list of saved-but-undeployed site changes, so the owner knows what the next
batch contains.

## Free preview site (try changes before paying for a deploy)

Netlify branch deploys cost 0 credits (only production deploys cost 15). The `preview` branch is built as a
branch deploy at `https://preview--<netlify site name>.netlify.app`, for the owner to try saved changes on their
own phone before a batch goes live.
- After saving a site change, run `bash scripts/preview.sh`. It pushes the saved files to `preview` as one commit
  without `[skip netlify]` (force-push; `preview` holds nothing else). Production and `main` are untouched.
- Send the owner the preview link with the phone video or screenshots.
- The preview uses the live site's data (listings, reviews, accounts and tour request emails are the real
  ones), so anything done there is real. Crawlers are told to stay out (robots.txt says Disallow on branch
  deploys). Google sign-in only works where the owner has added the preview address to the Google client's
  allowed origins.
- Setting needed once, in Netlify (project "toured", so the link is https://preview--toured.netlify.app): Project
  configuration → Developer settings → Continuous deployment → Branches and deploy contexts → Configure → Branch
  deploys: "Let me add individual branches" → `preview` → Save. (Netlify renamed "Site configuration → Build & deploy".)
  Turned on Dec 17, 2026. The preview is behind Netlify's visitor protection for non-production deploys: it asks
  for a Netlify login (the owner's account) before showing the page, and outsiders get a 401, so Claude can't load
  it from here; Claude checks changes locally and sends screenshots, the owner checks the preview on the phone.

## Pending for the next deploy

1. Listings sync runs every minute instead of every 5 (netlify/functions/idx-sync-scheduled.mjs), so a full re-pull after
   new index fields takes about 70 minutes instead of 6 hours (new listings and changes wait during one). Same work per
   re-pull; the extra runs with nothing due only read the sync state (estimate: about 15 credits a month). Site health
   says "Refreshing every listing since …" during a re-pull instead of "Not updated for N hours".
2. "See 25,840 homes": the Filters button shows how many homes match and changes with every filter, also while a slider
   moves (counted in the browser, no requests; "No homes match" at zero; Spanish). The same button is at the bottom of
   the Status, County, Price, Beds & baths, Home type and Seller signals menus, which now fit the screen on phones
   (Seller signals ran under the tab bar and off the right edge; the chat button hides while a menu is open). The list's
   count has commas.

3. Admin > Visits says what each problem was: the error message, how many seconds the homes took (first or return visit), or
   the filters on when a search found nothing (never typed text), each with the browser type, and a link to Site health.
   "Left before homes showed" no longer counts visits that opened on a home page, Look up or Saved (the old, wrong count
   is hidden and starts again). Privacy page updated ("Visit steps").

4. Phones, map group open: the big button at the bottom is now "☰ List 5 homes" (it was "Full list", which got tapped by
   mistake); "Return to full list" is a small white button at the top right, away from "✕ Close group". Both stay while the
   map shows only the group. The green bar above a group's list says "Return to full list" too. Computers keep "List N
   homes" next to "Close group".

5. Open map groups show each home's price (a building: its lowest price and "+8"), also zoomed out, where they used to be
   dots; on phones tapping one opens a small card at the bottom of the map (photo, price, facts, address, "Courtesy of")
   that swipes through the group ("3 of 29") with that home's price in orange, instead of the card that covered the group.
   Back from a home returns to the same group and card. Phones fan out up to 12 pins (bigger groups zoom in; computers 20
   and the same pop-up card as before). Short phones: the filter chips are one sliding row while the map is open.
6. The Map button, chat button and map card sit above the "Add to home screen" pop-up whatever its height (on narrow phones
   it covered the Map button).

7. Links with a search in them (ad links, shared searches) show their homes and exact count from a small answer
   (/api/idx/starter with the filters, js/filters.js rules on the server) instead of waiting for the full 4 MB file, which now
   loads after the first homes. Test server, iPhone 13, 4G: Boca Raton condos 9.3 s → 1.2 s, slow 4G 28 s → 2.7 s; home page and
   listing links unchanged (about 1.2 s). Searches that need page-only data (school zones, commute, below area...) still wait.
8. Ad parameters (utm_*, gclid, rdt_cid, ad_device, ad_loc...) stay in the address while filters change; shared links drop them.
   Tour request emails carry the ad link. Admin > Visits has "What visitors did, by ad" (new steps: created an account, review
   published; Look up and started a review are in the table).
9. Google Ads tag on every page (owner's brief, Dec 22): js/adtags.js, js/adevents.js (tag AW-11400407398 and the labels: public
   values), js/adtags-page.js for the city, review and information pages. Tells Google "Posted a tour review" (the one it bids on),
   "Started a tour review" and "Tour request sent", once per visit, only after the action worked; edits and failed sends aren't
   told. Uses gtm.js with no "config" (Google's current snippet), loaded after the page is up. No home, search or contact details:
   Google's script ignores page_title and reads document.title (a home's address), so hideTitle() answers "iToured". Off with Global
   Privacy Control, for admin devices, previews, European time zones and "Turn off ad measurement" on the privacy page. Enhanced
   conversions stay OFF. No Google Analytics. Reddit's pixel stays off unless REDDIT_PIXEL_ID is set in Netlify. Checked with
   Google's real script on the test server (recording requests blocked). Privacy page wording approved by
   the owner on Dec 22; the batch is on hold until they say to push it. After the deploy: live check, then tell the owner the campaign can be unpaused.
9b. Look up never waits for county records: a home for sale is matched in the browser, any other address is confirmed in under a
   second (/api/property/lookup?quick=1), "Write a review" shows at once and the records fill in below, or say they aren't available.
   Reviews written by address only have the key "A-<address>" and meet the house's other reviews by address. Suggestions of homes for
   sale while typing. The page no longer waits for the 4 MB listings file. An unfinished review is kept 7 days in the browser.
   Visitors from an ad see "Which home did you tour?" / "Find the home" / "Write a review" and no "Add to home screen" pop-up until
   they've posted a review.
10. The "Add to home screen" pop-up waits for interest: a save, two homes opened (one on a return visit), and only back on the
   list with nothing open (it was on every phone visit, the owner's Dec 17 choice; changed on their Dec 22 request).
11. Fixes: an error shown after posting a review (or no photos) when the listing's details hadn't loaded yet; the results heading
   no longer squeezed into four lines on computers.

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield; must now use index schema 12, since 11 is the description costs),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 22 2026: costs read from the description (club joining fee in Cash needed to buy, lot rent in the
monthly cost; index schema 11 re-pull: it restarted the unfinished schema 10 one and takes about 6 hours at one run every
5 minutes, about 800 listings a run; the "about 20 minutes" estimated for earlier re-pulls was wrong), auction badge, opening bid note and passed auction date, floor
and single-family/condo data checks, "Below area" without non-comparable homes, Recommended order newest first, the "No
tour reviews yet" message, the pitch line above results, "certified" wording, one h1 on listing pages, Admin AI lines on
Florida days, and the Site health error log fixes (early downloads, Netlify's monitor script, non-error values) plus
print layout.
Before that, Dec 21 2026, third: the seller's review opt-out (MLS InternetConsumerCommentYN false: no tour reviews or
ratings shown; reviews still taken and held until the listing leaves the market; index schema 10 re-pull, about 20
minutes), "Tour reviews nearby" only on those listings, the AI search first reading falling through slow or failing
Gemini models (Admin shows how many worked today), the logo font cut to its 7 letters (3 KB), and /api/auth/config and
GET /api/search/ai kept 5 minutes at the edge. Run the AI test set after it.
Before that, Dec 21 2026, second: lot size slider to 100 acres with min/max boxes, slider number bubbles (Price button
and chart follow the thumb), smoother map zoom (quarter steps, wider tile ring), iPhone SE Filters fixes and Spanish, the
Last sold filter (/api/lastsale; dates gathered by the daily record check, first fill 2–3 days), Broward sale history fixed
(BCPA's new JSON service), and the search box / AI search / chat reading last sold and the other missing filters (year
built and lot ranges, size ranges, tour rating, active only, days listed, down payment and rate, sorts, Spanish words).
Run the AI test set after it (4 new cases).
Before that, Dec 21 2026: robots.txt keeps SEO tool crawlers out (MJ12bot, about half the day's compute) and AI
training crawlers off /homes/; the map no longer zooms out when a search, area filter or house number is added (stays
put when matching homes are on screen, ignores far strays); address search titles (Homes matching "…"); Look up adds
", FL" when no city or ZIP; "Look up this home" on the Buy search's no-match message. Check Observability (Crawler)
on Dec 22 to confirm MJ12bot stopped.
Before that, Dec 20 2026, fifth: search box keeps spaces while typing (smoke test types an address slowly), listings file
at most hourly per open page or return visit, wrong-map-point check hourly instead of every 5 minutes. The bot opening a
/homes/ page every 4 to 6 seconds is MJ12bot (Majestic SEO), from France: robots.txt fix pending.
Before that, Dec 20 2026, fourth: faster first load (/api/idx/starter sends the first ~120 homes and the linked
listing while the full file loads behind; the saved copy is written 3 s after loading). Live after deploy (iPhone 13, CPU 4x, 4G): first homes 3.4-4.2 s
(was 9-9.5), return visits 2.2-2.4 s (was 4.9), listing from a link 2.4 s (was 7.5-8.1); live smoke passed.
Before that, Dec 20 2026, third: the tour request fix (Netlify registers the "contact" form; backup to Admin > Leads
when Netlify Forms fails; the daily site check posts a test form), floor filters (index schema 9 re-pull, about 20
minutes), smarter address search, HOA not given, wrong-map-point listings viewable without a pin, and the
questionable data check ("Check with the listing agent", Admin > Site health). Run the AI test set after it.
Before that, Dec 20 2026, second: map groups only where pins overlap when zoomed in (grouping distance 50 px at zoom
12 and below, 36 at 13, 24 at 14, 18 from 15 in), and the phone fix for "☰ List N homes" (it showed every home).
Before that, Dec 20 2026: the map keeps its view when filters change, map groups "☰ List N homes" with "← Full list"
and a "Full list" floating button while a group is open (Spanish Map / List), and Admin > Visits (anonymous visit steps,
where visits end and what was open, problems, load speed, how visits started; privacy page "Visit steps").
Before that, Dec 19 2026, second: listing page "Your search" highlights with a Highlight switch (MoreDetails in listing
details for "Keyword found in …"), Must / Optional features in Filters, and the search box, AI search and chat reading
"nice to have" as Optional, plus the pre-deploy fixes (bonus room wording, re-ticked feature is a Must, faster Optional
ranking, no wrong keyword line while loading). Run the AI test set after it (3 new "nice to have" cases).
Before that, Dec 19 2026: the wrong-map-point check now runs on its own schedule (the ocean pin goes), faster loading (smaller listings file, saved copy for return visits), saved searches list no longer covers the filters on phones, Type of sale filter (foreclosures, short sales, auctions only, hide auctions; index schema 8 re-pull), and Report a problem (footer, listing page and chat; Admin > Site health).
Before that, Dec 18 2026: reviewer levels and badges (Scout / Contributor / Top Reviewer, First review, My reviews
profile card, Admin "Check these reviewers"), the iToured video (YouTube Short yFdFtbVP8zY) on About, How it works and My
reviews, listings with wrong MLS map points left off the site (netlify/lib/geocheck.mjs; the ocean pin off Cape
Canaveral), wider toasts on phones and Spanish fixes.
Before that, Dec 17 2026, second: Recent searches row on the search page, Minimum photos filter, and the "Add to home
screen" pop-up on every phone visit unless the app is installed ("I already have it" on iPhones, open-in-Safari/Chrome
steps inside Instagram and Facebook, Spanish).
Before that, Dec 17 2026: saved searches and filter sets (Save search ★, Saved tab, synced to the account), recent
searches fix (always listed when the box is tapped, saved the moment search is pressed), robots.txt keeps crawlers off
the preview site, listing page reordered (Key facts, Construction, Tour reviews, Public records, listing brokerage box,
About this home with Show more on phones, Flood, Places, Schools, Features; two per row on phones), no repeated CBS or
impact windows in Features, "View on iToured map", and a fix for a random map error on listing pages (the lot outline
zoom animation could end after the page redrew).
Before that, Dec 16 2026, third: building pins grouped by real distance (3 m), recent searches in the search box,
dropdowns above the map's zoom buttons, fan lines that never cross.
Before that, Dec 16 2026, second: map groups fan out at the same zoom with dots on each home's real spot, a
"✕ Close group" button, "homes at this spot" wording when addresses differ, and the phone fix for building cards.
Earlier Dec 16: map shows one pin per building with a list of its homes, so no pin hides under another.
Before that, Dec 15: the reload fix, the browser error log with Admin > Site health, and itoured.com/team, the temporary
agent team demo (noindex, not linked). The team pages and chat close by themselves at the end of Dec 18, 2026, Florida
time (netlify/edge-functions/team-window.js and lib/team.mjs; TEAM_UNTIL in Netlify overrides the date). AI test set
after the Dec 13 deploy (run Dec 15): search 96%, chat 100%, up from 71% and 82%.)

## Credits warning

The owner (Dec 21) doesn't want repeated balance reminders: the point is to be aware that each deploy costs, which is why
changes are batched. Don't ask for the balance before each deploy. Deploys are 15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.

**The billing period resets on the 12th of each month.** Owner's usage screen, Dec 20, 2026 at 11:40 (period from Dec 12):
887.5 credits used: production deploys 210 (14), compute 490.7, bandwidth 124.6, web requests 62.2 (310,959), AI 0.
Compute is the largest cost (functions: 10 credits per GB-hour). Cut it before adding features that run on the server.
The plan's monthly allowance isn't known here: ask the owner.

Deploy log (billing period from Dec 12, 2026):
- Dec 13 2026 (View on map, n/a sqft, faster loading, assumable loan, smarter AI search and chat)
- Dec 15 2026 (reload fix, error log and Site health, temporary agent team demo)
- Dec 16 2026 (one map pin per building, no hidden pins)
- Dec 16 2026, second (map fan-out at same zoom, real-spot dots, Close group, phone fix for building cards)
- Dec 16 2026, third (building pins by distance, recent searches, no crossing fan lines)
- Dec 17 2026 (saved searches and filter sets, recent searches fix, listing page order, View on iToured map, map error fix)
- Dec 17 2026, second (recent searches row, minimum photos filter, add-to-home-screen pop-up on every phone visit)
- Dec 18 2026 (reviewer levels and badges, iToured video, wrong MLS map points hidden)
- Dec 19 2026 (geocheck schedule fix, faster loading, saved searches on phones, type of sale filter, report a problem)
- Dec 19 2026, second (listing page highlights, Must / Optional features, "nice to have" in search and chat)
- Dec 20 2026 (map keeps its view, map group list and Full list, Admin > Visits)
- Dec 20 2026, second (map groups only where pins overlap when zoomed in, List N homes fix on phones)
- Dec 20 2026, third (tour request fix and backup, floor filters, address search, HOA not given, no-pin listings, data check)
- Dec 20 2026, fourth (faster first load: starter file with the first homes and the linked listing)
- Dec 20 2026, fifth (search box spaces fix, listings file hourly, map-point check hourly)
- Dec 21 2026 (robots.txt bot blocks, no map zoom-out on searches and filters, address titles, Look up adds FL)
- Dec 21 2026, second (lot slider to 100 acres, slider bubbles, smoother map, SE fixes, last sold filter, Broward sales, search box filters)
- Dec 21 2026, third (seller review opt-out with held reviews, nearby reviews, AI search fallthrough and Admin counts, lighter logo font, edge-cached settings)
- Dec 22 2026 (description costs, auction labels, floor and type checks, fairer below-area, newest-first Recommended, empty reviews message, pitch line, certified wording, one h1, Admin AI lines, error log fixes, print layout)

Previous period (to Dec 11): Nov 25, Nov 26, Nov 27, Dec 3 (x2), Dec 9 (x2), Dec 10 (x3), Dec 11 (x2).

## Landing page (separate Netlify site)

`docs/landing/` is a one-page site for the "own a home in South Florida for about $200,000" offer,
with a free Gemini chat assistant (`docs/landing/netlify/functions/chat.mjs`, key `GEMINI_API_KEY`
set in that site's Netlify settings; switched from Claude on the owner's request to keep it free). It is deployed **by hand** with the Netlify CLI from that
folder (see `docs/landing/README.md`), not by pushing to GitHub, and itoured.com blocks `/docs/*`,
so changes there never need an itoured.com deploy.

## Agent team

Agent definitions are in `.claude/agents/` (orchestrator first for multi-part work; the two
compliance reviewers and security-expert review, they don't edit). Each agent's notes are in
`knowledge/<agent>/`: public-safe summaries only. Each agent has a model and a personality in its file;
after changing one, run `node scripts/team/build-team.mjs` (itoured.com/team is generated from them).
Skills: `.claude/skills/` (push-batch, pre-deploy-checks, compliance-review). Agent SDK:
`scripts/team/ask-team.mjs`.
