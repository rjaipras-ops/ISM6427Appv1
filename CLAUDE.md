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
- **Pause a deploy when checks turn anything up** (owner, Dec 23): fix it and put it in the same batch, so it never costs
  a second deploy. Test with real data exactly as it comes, before deploying, not after.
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

1. Dec 26. Expand Last sold to Florida counties with active listings. Use verified state records for
   prices on matched home pages, including condos with a parcel ID but no separate assessment.
   Keep the public bulk filter response dates-only. Preserve the longer Palm Beach and Broward
   histories. The updated filter explains incomplete records in English and Spanish.
   The scheduled job runs from the default branch, independently of Netlify. Release both together.
   The first successful statewide record check after release populates the expanded snapshot.
   Older roll files are optional and have not been supplied. See scripts/records/last-sold.md.
2. Dec 26. Saved shows unread price drops and the number of distinct new listings across
   supported saved searches in English and Spanish. Opening Saved clears price alerts.
   Opening a saved search clears its new matches. The same listing counts once across searches.
3. Dec 26. Search filters and request reporting. Require known bed and bath counts for
   requested minimums unless the buyer opts into unknown counts. Fix floor limits,
   listing age, exact ZIP comparisons, price cuts, price labels, conflicting filters,
   reversed sale years, slider precision and Reset during a commute lookup. Check flood
   costs consistently for payment limits. Offer Retry for unavailable filter data.
   Support monthly HOA minimums, property type exclusions and assumable loan wording
   in English and Spanish. Loan availability, pet and rental policies and basements
   depend on listing descriptions. An interest rate on an existing loan is not verified.
   Admin separates historical requests with supported filters from unmet requests.
   Keep visitor data private. Local verification included npm test (585 passed) and
   node scripts/qa/filter-controls.cjs with Playwright using stand-in responses.
4. Dec 26. Show lot sizes in acres and square feet. Add Land & property records in English
   and Spanish after Key facts on visible vacant land and homes on at least one acre.
   Estimate spans from a matched county boundary. Show explicit plat book/page references
   where available and link to record searches. Sample zoning at one marked point in covered
   parts of Palm Beach, Broward, Miami-Dade, St. Lucie, Okeechobee, Highlands and Lee.
   Optional MLS zoning fallback depends on Spark field access and still needs live verification.
   Clip USFWS inventory to the parcel and report open water separately. Missing results are
   unknown. Neither the diagram nor the estimates are a survey or buildability determination.
   Load maps near the viewport and reuse complete results for seven days. No new scheduled job.
   npm test passed 592 tests. Local Playwright with sample data (node scripts/qa/land.cjs)
   passed on desktop and phone before and after minification.

   Keep all four items together on codex/statewide-last-sold and preview until release
   so the default branch does not start the statewide records job ahead of the site.

## Last deploy

Dec 25, 2026. Compact photo cards on the map, groups that stay open during zoom, and Reset view / Vista inicial.

Audit follow-up for d16984e (Dec 25): sync status still showed 178 tags awaiting confirmation after repeated timeouts.
With the first group failing every time in a local stand-in, 138 tags never got a turn. Check the purge response and
test smaller groups with rotation while preserving immediate attempts for newly hidden addresses. No cache change in this batch.

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield; must now use index schema 12, since 11 is the description costs),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

## Dec 25, 2026 release history

Map batch. Open up to six homes at once (usually four on phones), page through larger buildings, and swipe
or use arrows to browse photos. The current photo and page survive zooming. Reset view closes the group
and restores the search area without clearing filters. Preserve the initial map fit when the full feed
replaces the starter before the first phone map draw. A full ZIP with matching homes sets the reset area.
Tests in tests/spots.test.mjs and scripts/qa/photo-fan.cjs.

1. Traffic limits. The production log for 43252e0 rejected all 25 rules (account maximum 2). Preview d873f92 accepted both replacements.
   Per IP and domain in 180 seconds, allow 60 requests to the listings files and starter, 200 across home, city, review, sitemap part, listing detail and parcel routes.
   Check Post-processing on preview and production for both rules. Use Observability to check actual 429s without generating a traffic spike.
2. Cached pages for hidden addresses and removed listings. Send newest tags first in groups of 40 sharing one four-second network timeout.
   Keep unconfirmed tags queued. After three failures retry after 4, 8, 16, 32, then 60 minutes. Newly queued pages get an immediate attempt.
   Check /api/idx/sync-status for clearing and the scheduled sync logs for [purge]. The 4.2-second calls in the Dec 25 reports alone do not prove a purge failure.
   Tests: tests/audit6-server.test.mjs and tests/rate-limits.test.mjs.

Preview 3c12881 accepted both limits (HTTP 429) in Netlify post-processing. The cache regression test simulates a timeout after 40 of 95 tags and verifies that all 55 remaining tags clear on retry.

(Earlier deploy 43252e0, Dec 25 2026:
(Item 2 was rejected in that deploy, see the later release above. Checked live: phone smoke test 45 of 45, county records 2 to 5 s the first time, listings update 15:48 UTC. Not seen yet: the blocked address getting its 403.)
1. County records and sale history show again without a long wait (owner, Dec 24: "What happened to the sales history on the listings?"). Sale history was never removed: it comes after the
   county record, and the two matcher changes of Dec 24 had every home looked up again on the state's slow server (4 to 20 s; about 1 in 11 gave up). Now (netlify/lib/parcels.mjs, detail.mjs,
   MATCH_VERSION 7): a saved record the current rules agree with is kept (stillFits; 85% of a real sample, 0 wrong in 100,000 tries with other homes' records), record and outline come in one request,
   a late answer is still saved, and the page asks again up to 3 times. When the matching rules change again, never throw all saved records away: check them with stillFits.
   A street or unit written another way is accepted when the county number, year and size agree. "None shown by the county" instead of "No market sale on record" when the county shows
   no sales: Palm Beach withholds them for owners protected by s. 119.071 (the page's own data still has them: never use that).
   Local test with real homes: 0.8 s with a saved record, 1.4 s without. Tests: tests/records-speed.test.mjs. Sale history covers Palm Beach and Broward only.
2. A limit per visitor on every public page and service (owner, Dec 25: "tell me how to figure out and solve the issue"). On Dec 24 one flat stream of about 30 requests a second, from about
   7:45 pm until midnight, sent about 27 GB (about 57 KB a request, the size of a /homes/ page) and used up the credits: Netlify paused the site from 12:07 to 9:48 am. Now 60 to 120 requests
   per 3 minutes per visitor (IP), then 429 (`rateLimit` in each function's config, plain values only: Netlify reads them without running the code). Doesn't cover plain files (js, css) and
   doesn't stop a program that uses many addresses. Tests: tests/rate-limits.test.mjs; read back with Netlify's own build tool. After the deploy: Observability, "Block reason: rate limited".
   Run the live smoke test one screen at a time now, or the three together may pass the limit.
   Not known yet: who it was (Observability, group by user agent).
3. One address blocked: 95.217.114.145 (a server in Helsinki, from the owner's screenshot, Dec 25) opened one /homes/ page every 7.5 s, about 1 s of server time each. netlify/edge-functions/blocked-visitors.js
   (BLOCKED: single addresses only, never ranges) answers 403 before the page's code runs. Its user agent isn't known yet; if it comes back from another address, block it by name.
Before that, Dec 24 2026, fifth:
1. Near me (owner, Dec 24: "Build Near me and batch it"; then "it seems to rely on the user knowing to type near me"): a "Near me" button always in sight in the
   search box (hidden while typing), "Use my location" first in the search box's list, and "near me" / "within 2 miles of me" / "cerca de mí"
   typed in the box (js/nlsearch.js nearMe; never sent to the AI). Homes within 5 miles (1, 2, 5, 10, 25), nearest first, distance on each card, blue dot and circle on
   the map. The browser asks only after a tap. The location stays in the open page (js/filters.js setHere, apart from the filters S.f, which hold only the miles):
   never put it in a link, saved search, insight, chat or any request. Homes that hide their address: no distance, listed after the others. Privacy page updated.
   Tests: tests/nearme.test.mjs, smoke check "[near] ..." (skipped while the live site doesn't have it).
2. Pins that don't match (found while testing, already on the live site): a search made while the map was still putting up its first pins kept thousands of the old ones
   ("Stuart": 733 homes, pins for 4,249). js/app.js renderMarkers empties the unfinished batch.
3. From our own audit (owner, Dec 24: "run an audit and see if there is anything else to fix"):
   - Before the page is ready (a few seconds on a slow phone), a search, a tap on Near me or on Filters was lost, on the live site too. Kept and done as soon as it's ready
     (index.html itEarly, js/app.js doEarly); half-typed words stay when the full list arrives. Smoke checks "[early] ...".
   - Near me also reads "homes nearby", "in my area", "within 10 miles", "near me within 10 miles", "casas cerca", "en mi zona" (js/nlsearch.js NEAR_VAGUE), unless the search
     names a place. "Days on market under 7" was read as a $7,000 price; "5 miles from Boca Raton" as a street address; "half a million" is read without AI.
   - Condos and townhouses with more than 6 garage spaces (56, one says 909) are left out of garage searches and get a "Check with the listing agent" note (js/filters.js garageOdd).
   - The address is the main heading (h1) of listing pages inside the app, for screen readers. Looks the same.
Checked live: smoke test all passed on three screens (incl. "[near]" and "[early]"), typed near me searches in both languages, the message when location is refused, first homes
in 1.6 s (phone) and 2.1 s (desktop), the first sync finished without errors (22:07 UTC). Not checked yet: Near me on the owner's own phone, a home with a hidden address
in Near me, a real voice note, signed-in saving, Admin > Site health > Storage, the AI test set (another day).
Noticed, not changed: a typed "homes near me" with nothing else keeps the filters from the search before (like the button), while other typed searches start over.
Before that, Dec 24 2026, fourth:
The 15 findings of the fifth outside audit (Codex, Dec 24, on 25375ca); tests/audit6-server.test.mjs, tests/audit6.test.mjs:
- Reviews of a home whose seller hides the address stay on the listing, but the street, unit and address are left out everywhere (API, /reviews/, city pages; visibility.mjs
  withoutAddress); one written while it's hidden keeps its home privately (`home`, never sent out), so it comes back with the next listing.
- Buildings and towers ("BLDG-2", "Building: 2", "Tower 1") are kept apart (js/homekey.js). Listing details that find a hidden address or a listing taken off tell every
  other page at once (visibility.mjs restrict); a page is off the "to clear" list only when Netlify really cleared it.
- County records: another direction, street type or name with the same number needs the right place on the map (parcels.mjs compareStreets; MATCH_VERSION 6 looks them all up again).
- Costs: "No membership fee, but a mandatory $10,000 capital contribution" counts the 10,000; "$1,250.00, paid quarterly" is $417 a month. Older details never replace a newer HOA fee (store.js mergeDetails).
- A late answer to one home's tour request leaves another home's form alone. My tour notes: a voice note that can't be written down yet stays on the device, also after a reload, with "Try now" and "Delete it".
- Reviews: "I felt unsafe walking home at night, but the pool was great" and "muchos atracos" are held; "door safety sensors" and "break-in resistant windows" aren't.
- Searches: "no HOA or pool" means neither, "no condos or townhouses", "máximo 2 habitaciones", "2 to 3 bedrooms", "HOA hasta $300 y precio hasta $250k".
- City and filter pages count without homes just taken off, and close under the minimum. Saved cities have a new part (tally: 19 to 22 MB in all). Tests never reach the network, and run on Node 24.
- The two small notes under the reviews no longer touch.
The saved cities from before keep working (checked from a cold start); the new part comes with the next round, every 3 hours.
Checked live: smoke test all passed on three screens, four of the changed searches (no AI used), city pages 0.5 to 1.4 s from the first one on, the first sync finished without errors
(12:40 UTC). Not checked yet: a real voice note, signed-in saving, Admin > Site health > Storage (need the owner), "[purge]" in the function logs, the AI test set (another day).
Before that, Dec 24 2026, third:
Our own audit (Dec 24, on 77bcc54); tests/audit4.test.mjs, tests/session-storage.test.mjs.
- MLS text (street address, home type, county, status) goes into the page as text, not as page code (js/art.js, js/app.js). Nothing in the feed used it.
- Reviews in Spanish are screened like English ones; wording about safety or who lives there is held for approval in both (never rejected;
  moderation.mjs, same rules as js/nlsearch.js BLOCKED). The address shown with a review comes from the MLS; for homes not for sale it's screened too.
- Sign-in: one failed storage read no longer makes everyone look signed out on that server (auth.mjs). No name from Google: "Buyer", never part
  of the email address.
- Filters: a maximum size or year no longer lets in land and homes that don't give one. Sorting by price per sq ft or size: homes with no size, or one
  that can't be right (6,000+ sq ft under $60 a sq ft), don't lead. Shared links can only set real filters.
- Search box: "> 3 beds" is 4+, "2 1/2 baths", "lot > 1 acre", "under $300 HOA", "33,500 dollars"; Spanish "desde 300 mil", "de 300 a 500 mil",
  "mínimo 3 habitaciones", "construida después de 2010", "sin restricciones de alquiler". "Up to 3 beds" says it can only ask for a minimum.
- Voice clips are kept on the phone again after an iPhone closed the page's storage in the background. sw.js keeps only the home page, not every
  listing page visited (toured-shell-v11).
The 24 findings of the fourth outside audit (Codex, Dec 24, on 77bcc54); tests/audit5.test.mjs, tests/audit5-pages.test.mjs:
- Hidden addresses and listings taken off: every listing that hides its address or leaves the site is noted in off-pages (visibility.mjs noteOff) BEFORE
  the new listings file is saved; city and listing pages check it last of all, right before they're sent. Pages Netlify didn't clear (429) stay noted and are asked again
  a minute later, also when nothing changed (clearPages). Replaces withdrawn-homes.
- Saved cities: two places in turn, cities/<a|b>/..., and cities/now says which is complete (written last). One server works them out while others wait
  (cities/lease). Three starting together: 65 saves, was about 195.
- An open page gives up saved details when a newer listings file says something else (store.js detailsOutdated).
- "Bldg #2"/"Building #2" (js/homekey.js). County records: the building must match, a condo with no unit is never matched to one, an MLS parcel number on another
  street isn't believed (parcels.mjs; MATCH_VERSION 5 looks them all up again). Owner names go from saved records too when IDX_SHOW_OWNER is off.
- Costs: each closing fee with its own amount, once, yearly ones left out; half-yearly, quarterly and yearly HOA and lot rent by the month; the calculator starts at the
  search's down payment and never shows "Infinity"; the median of an even number of homes. INDEX_SCHEMA stays 11 (few homes; rows are corrected as listings
  update).
- An open tour request or problem report is emptied and closed when someone else signs in, or on sign-out. One request is one lead (hidden request_id field,
  used by Netlify Forms and the backup). Daily limits for requests and AI drafts are taken in one step (limits.mjs takePlace).
- Voice notes are tracked by clip number, not by their words; two tabs, a failed delete or signing out midway never sends or adds a clip twice; Groq's minute and
  hour go on over midnight.
- One rule for who lives there and safety, for notes, reviews and searches (js/nlsearch.js peopleOrSafety): robberies, break-ins, "mostly white" are caught; "a safe in
  the closet", "safety lock", "unsafe wiring in the pool area" aren't.
- Searches: "sin subastas", "pies cuadrados", "HOA > $300" (says it can only set a maximum), "land between 32000 and 34000", "sin vecinos arriba". Found on the way:
  "no condos" showed only condos; "sin apartamentos" meant no HOA.
- Email alerts (still off) search with the page's own fields. Recent searches stay open for the keyboard. Box hints in Spanish.
Open one city page right away after deploying it (the saved cities are in a new place, so the first page works them out). AI test set on a day it hasn't run yet.
Checked live: smoke test all passed on three screens, the changed searches and the calculator. First city page 16 s (rebuilt once), then 0.3 to 0.5 s.
Not checked yet: a real voice note, signed-in saving, Admin > Site health > Storage (need the owner), the AI test set (another day).
Before that, Dec 24 2026, second:
- City pages open at once on a fresh server copy (found right after the Dec 24 deploy: 12 s for the first one, and each time costs compute). The cities are
  worked out every 3 hours (netlify/functions/cities-scheduled.mjs) and saved small as cities/<0-63>; same content on all 902 pages. When timing server
  pages, start a fresh process each time: a warm one hid this before the deploy.
- The 16 findings of the third outside audit (Codex, Dec 24, on 3e7f81d); tests/audit3.test.mjs, tests/clips.test.mjs:
  - Condos written "Bldg 2" with the unit in its own field are kept apart (js/homekey.js bldg, normalize.mjs streetOf).
  - A seller hides the address, or the listing: city pages leave the home out at once (visibility.mjs heldFromPages) and the sync clears Netlify's
    saved copies of its pages (netlify/lib/purge.mjs, by Netlify-Cache-Tag; uses the token Netlify gives functions, nothing to set). /homes/ pages
    could be up to 25 hours old; now 11 at most.
  - Voice notes: a recording goes only once its words are really kept (js/clips.js, tours.js addWords). Note full (8,000 characters): the words wait and
    go in when it's shortened. Nothing cut off, and not sent to Groq twice.
  - Daily AI limits can't be passed by simultaneous requests or follow-ups (netlify/lib/limits.mjs takePlace; ai-usage.mjs take). A recording that
    can't be counted isn't sent.
  - Safety and people wording blocked in Spanish too ("seguro" alone is insurance); "the stairs are unsafe" is about the home.
  - Searches: "Miami, FL" with filters is the city itself; > and <; "sin piscina"; 2.5 baths is 3 (the MLS counts a half bath as one); "$33,000" isn't a ZIP.
  - Open-house pages count only those still to come; the dot on Saved goes out when a price is back where it was; tests run on Windows.
  Look for "[purge]" warnings in the function logs (only there when an address was hidden).
Checked live: smoke test all passed on three screens, the changed searches, one real AI search with the new rules. The first city page after the
deploy took 17 s (it works out the saved copy, once); after that 0.4 to 1.5 s, also several at once. When a deploy changes how cities are saved, open one
city page right after it. AI test set not run yet (it had run the same day): another day.
Before that, Dec 24 2026:
- Saving fixed for when Netlify's storage answers something else than 412 to a refused save (owner's screenshot, Dec 23: Admin > Site
  health > Storage said "Couldn't save health"): netlify/lib/store.mjs setIf goes by the service's own status code
  (tests/storage-service.test.mjs).
- "Touring now? Talk as you walk" (owner, Dec 23: voice notes in the moment of the tour), on phones and tablets: tap, talk, tap, room by
  room; each clip is kept on the phone at once and written down when there's a signal (js/livetour.js, js/clips.js; IndexedDB
  "itoured-voice", 30 days at most, per account); "Finish tour" opens the notes, "Turn into a tour review" goes on to the review. Never
  records between taps (Florida s. 934.03: everyone in a conversation must agree). Groq's published limits: 100 recordings and 2 hours of audio a
  day for the whole site, 10 a minute: our limits count clips and minutes: 100 clips and
  120 minutes a day, 10 a minute and 30 minutes an hour in all; 40 clips and 20 minutes a day per person; 90 seconds a clip (VOICE_DAILY_LIMIT,
  VOICE_MINUTES_DAY, VOICE_PER_MINUTE, VOICE_MINUTES_HOUR, VOICE_PER_USER, VOICE_USER_MINUTES). When it's busy the clip waits on the phone and
  the person can type instead. Privacy page updated. Tests: tests/clips.test.mjs, tests/voice-budget.test.mjs.
- AI use (owner, Dec 23, from a pasted review of the AI limits): more searches read without AI, in both languages (js/nlsearch.js, routeSearch;
  "homes for sale in Stuart FL" found 0 homes, now all of Stuart); the same AI search asked again within two weeks isn't asked twice
  (ai-search/known: the filters, never the words, nothing personal-looking); second looks only when they can help, one round, at most 90 Groq
  requests a day (REASONER_GROQ_REQUESTS), and a service that says "too many requests" is left alone until it's ready. Notes to review: each
  sentence gets a suggested label (good point, noise, odor, size, condition...) made on the device (js/noteideas.js), "Keep everything private",
  and notes about safety or people can't be ticked. Admin > Search insights > "AI use today": used against limits, failed, over limit, cost on
  paid plans, searches without AI, recording length, reviews from voice notes, repeat use (per visit, not per person: the privacy page says notes
  aren't analyzed). Tests: ai-usage, noteideas, voice-budget, search-local. After the deploy: run the AI test set (cases 6 and 32 too).
- A save that had to take turns could write over one made at the same moment (netlify/lib/store.mjs changeLocked): fixed, with a test.
- From the owner's "Build everything and batch it" (Dec 24, after Gemini's review):
  - City pages (netlify/lib/seo-cities.mjs) with real numbers instead of "no reviews yet"; filter pages /fl/<city>/<filter> (no flood zone, away from
    busy roads, assumable, price cuts, open houses; only with 10+ homes and 80% checked); Spanish pages /es/fl/... with hreflang.
  - Smaller listings file, stored by column (/api/idx/listings-v3, netlify/lib/feed-cols.mjs): 4.28 to 3.25 MB, same homes. v2 stays for open pages.
  - Scripts and styles made smaller on Netlify at build (scripts/build-site.mjs, esbuild; files in the repo stay readable, and it never stops a deploy).
    scripts/where.mjs finds the real line for a position in the error log. Spanish words (js/i18n-es.js) load only for Spanish.
  - A home's flood, places and schools facts come in one request (/api/home/<id>, home-facts.mjs).
  - Saved: "Price dropped $15,000 since Dec 20" on saved homes, "3 new" on saved searches, "New" on the Saved tab (js/savednews.js; free, no server
    work). Searches that need public records or descriptions show no count.
  - Email alerts, built but OFF and hidden (netlify/lib/alerts.mjs, tests/alerts.test.mjs): on only when RESEND_API_KEY, ALERTS_FROM and ALERTS_ADDRESS
    are all set in Netlify. Opt-in, at most one a day, counts and links only (no MLS data), at most 90 a day. WAITING FOR THE OWNER: approve the
    email service, choose the postal address, and whether IDX rules allow more than counts. Don't turn it on without that.
  - Admin > Search insights counts by Florida day, like the AI table.
  - "Miami, FL" in the search box means the city itself; "Miami" alone still finds Miami Beach and all of Miami-Dade (js/filters.js setCities).
Not checked yet (needs the owner signed in): Admin > Site health > Storage, a real voice note. Checked live: smoke test all passed on three screens, first homes in 1.9 s
(desktop) and 2.5 s (phone) within minutes of the deploy, an MLS sync finished, English visitors don't get the Spanish file. AI search set: 22 of 25 (6 and 32
pass; 12 and 23 got a 502, 24 hit the visitor limit; 25 to 31 and the chat set not run: another day).
Before that, Dec 23 2026, fifth: the 9 findings of the second outside audit and 6 more found on the way
(tests/audit2-server.test.mjs, scenarios A to I; tests/audit2-account.test.mjs).
Accounts sharing a device are kept apart (js/store.js own(): notes, saves, searches, review drafts, recordings; open windows close
when the account changes). Notes say "Saved on this device" / "Saved to your account" / not on the account yet, and retry.
Reviews: one rule for what's shown (netlify/lib/visibility.mjs), used by every page: always taken, hidden while any listing of the
home says no, including under contract (owner, Dec 23), until the MLS says it ended; kept in reviews/homes, updated by the sync.
Units after a comma etc. (js/homekey.js); condos with no unit given are never combined. The stricter address setting wins.
Large removals in the daily MLS check need each home missing from two complete checks; an odd answer removes nothing. Saves are never
blind (store.mjs); Admin > Site health > Storage checks it. Tour requests over the limit are cleaned up daily.
Checked live: smoke test all passed on three screens, details open, the first sync on the new code finished without errors (21:11 UTC).
A sync does work every 15 minutes (IDX_SYNC_INTERVAL_MINUTES), so a held review can take that long to appear after a listing ends.
Not checked yet (needs the owner signed in): Admin > Site health > Storage, a real voice note.
Before that, Dec 23 2026, fourth: an X in the corner of the review, tour request and report pop-ups (.modal-x).
My tours, the private tour journal: "Toured it? Add private notes" on listing pages; decision (Shortlist / Revisit / Undecided /
Passed), stars, date, notes, voice notes; the My tours page (#/my-tours, tabs Notes and Reviews), side-by-side compare, and "Help the
next buyer?" (the buyer ticks what goes into the review form). Code: js/tours.js (screens, loaded when needed), js/journal.js (rules),
netlify/lib/journal.mjs, netlify/lib/voice.mjs. Voice: the recording goes to Groq (whisper-large-v3-turbo) and is never stored;
signed-in only; 25 a day per person, 200 a day in all (VOICE_PER_USER, VOICE_DAILY_LIMIT). It needs GROQ_API_KEY in Netlify, and the
button stays hidden without it. Admin > Search insights shows it. Before the deploy, Claude had tested it only with a stand-in for Groq.
The 12 findings of the outside code audit (tests/audit-server.test.mjs, tests/audit-account.test.mjs): the demo mode exists only on
localhost now: on the site a service that doesn't answer is asked again (js/store.js connect), a review that didn't get through says
so and stays in the form, and reviews stranded in a browser are offered for posting (#stranded). Several people saving at once:
updateJSON in netlify/lib/store.mjs (never getJSON + setJSON for shared data). Sign-out clears saved searches, draft and votes, and is
finished later if the server didn't hear it; every request says who the page thinks is signed in (X-iToured-User). Daily MLS check:
starts over when its progress is missing, and removing over 500 homes and 10% needs a second check an hour later. Hidden addresses:
saved county records are not given out. Review opt-outs apply on the server. Voice notes stay with their account and entry. Condo unit
must match before tour notes go into a review. Tour requests: kept to 20,000 (LEAD_MAX), missing ones put back on the list when Admin
opens it. "[store]" must not appear in Netlify's function logs (it means the version check isn't working).
Checked live: smoke test all passed on three screens, first homes in 2 to 4 s from the first minute on, an MLS sync finished without errors, the
record button shows (GROQ_API_KEY is set). Not checked yet: a real voice note, signed-in saving, and the function logs for "[store]".
Before that, Dec 23 2026, third: site audit fixes: filters that need public records say how many homes have no record on
file (js/filters.js unjudged); no "below area" on units listed as Single Family (isUnitAddress); every /homes/ page has its
description (netlify/lib/detail.mjs fetchRemarks, saved as about/<key>); listing status filter removed; 404.html;
accessibility; no framing by other sites (netlify/lib/page-headers.mjs); "NW/NE/SW/SE/US" in addresses (state.streetCaps);
no regex lookbehind, which stopped the page on iPhones before iOS 16.4 (tests/old-iphones.test.mjs).
Quick review form: taps plus one line of 10+ characters, detailed part optional; answer lists in js/reviewer.js (MATCH, WORTH,
STOOD_OUT: as many drawbacks as good points, never the people; the server keeps only those); "Toured this home?" on cards,
except where the seller said no to reviews. HOA fees that can't be right are flagged and left out of the monthly cost and of
HOA and payment searches (js/payment.js hoaOdd: fee against price and size together).
Checked live: smoke test all passed, addresses corrected by the 17:23 UTC sync, AI search set 30 of 32 (case 6 got a 502, case 32
hit the daily limit: rerun both another day). In the first minute after the deploy two phone-size checks waited over 20 s for
the homes list; every load since took 1.5 to 3 s. Cause not known: watch the first minute after the next deploy.
Before that, Dec 23 2026, second: opened homes stay in the search (their details had wiped the sale date, park and road
distances: js/app.js addDetails; smoke check "[search] opened homes stay..."); faster filtered searches (the server answers
Last sold, flood zone, parks, busy roads and A-rated schools for the first homes; the page asks for everything a filter needs
at once; description searches kept 5 minutes at the edge; local test 5.1 s to 1.0 s on desktop, 7.0 s to 1.4 s on a phone);
the MLS sync never runs twice at once (netlify/lib/sync.mjs); /homes/ pages show search engines the saved description; a second
try when listing details don't load.
Before that, Dec 23 2026: listing pages show descriptions and all photos again (js/store.js had lost its checkLot import on
Dec 22; new test and smoke check). For search engines: robots.txt is a plain file (preview gets its own "keep out" copy from
scripts/preview.sh) and allows /api/idx/starter; the home page shows Google its first 120 homes; listing pages (/homes/)
carry a full server-made summary (netlify/lib/listing-extras.mjs: saved data only; left out: county values, last sale, price
comparisons, open BeachesMLS questions) that stays when /api/ is blocked and makes way for the app otherwise, with no page
jump. "Homes aren't loading right now" with Try again; made-up sample reviews only on localhost. New smoke checks
"[google] ..." and "listing link opens, then the map works".
Before that, Dec 22 2026, third: "Open house this week" works (the feed's OpenHouse list read once an hour with the sync,
netlify/lib/openhouses.mjs and js/openhouse.js; day and time in the home's own time zone, never the agent's remarks); the
home page no longer jumps on phones while homes load (places held for the MLS line, count, filter chips and cards; layout
shift 0.74 to about 0); listings with no city show their county, or just the ZIP (js/place.js; never a guessed city).
Before that, Dec 22 2026, second: listings sync every minute (a full re-pull takes about 70 minutes); "See N homes" live count
on the Filters button and the filter menus; Admin > Visits problem details and "What visitors did, by ad"; map groups on
phones ("List N homes" big, "Return to full list" small and apart, a price on every pin, a small swipe card); buttons
clear the install pop-up, which now waits for interest (a save or two homes opened); search links answer from
/api/idx/starter with the filters; ad parameters stay in the address, and tour request emails carry the ad link; Look up never
waits for county records (?quick=1), reviews by address only (key "A-<address>"), review drafts kept 7 days.
Google Ads tag on every page (js/adtags.js, js/adevents.js with tag AW-11400407398 and the labels: public values;
js/adtags-page.js for the city, review and information pages): tells Google "Posted a tour review" (the one it bids on),
"Started a tour review" and "Tour request sent", once per visit, only after the action worked. gtm.js with no "config". No home,
search or contact details: hideTitle() makes document.title answer "iToured". Off with Global Privacy Control, for admin
devices, previews, European time zones and "Turn off ad measurement" on the privacy page. Enhanced conversions must stay
OFF in Google Ads. No Google Analytics. Reddit's pixel stays off unless REDDIT_PIXEL_ID is set in Netlify.
Before that, Dec 22 2026: costs read from the description (club joining fee in Cash needed to buy, lot rent in the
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
- Dec 22 2026, second (See N homes, phone map groups with prices and swipe card, fast search and ad links, Google Ads tag, faster Look up, install pop-up after interest, Admin visits by ad)
- Dec 22 2026, third (open house filter from the feed, no page jump on phones, addresses with no city)
- Dec 23 2026 (listing descriptions and photos fix, robots.txt as a plain file, home and listing pages readable by Google)
- Dec 23 2026, second (opened homes stay in the search, faster filtered searches, no overlapping MLS syncs, descriptions for Google)
- Dec 23 2026, third (site audit fixes 1 to 7, older iPhone fix, quick review form, impossible HOA fees)
- Dec 23 2026, fourth (X on pop-ups, My tours with voice notes, the 12 code audit fixes)
- Dec 23 2026, fifth (second code audit: accounts kept apart, one review display rule, units, safer sync and saves, storage check)
- Dec 24 2026 (Touring now voice notes, less AI use, storage save fix, city, filter and Spanish pages, smaller files, news on saved homes, email alerts off)
- Dec 24 2026, second (city pages fast on a cold server, the 16 findings of the third code audit)
- Dec 24 2026, third (own audit, the 24 findings of the fourth code audit)
- Dec 24 2026, fourth (the 15 findings of the fifth code audit)
- Dec 24 2026, fifth (Near me, map pins that match the search, searches made while the page loads, own audit)
- Dec 25 2026 (limit per visitor, one crawler's address blocked, sale history without the long wait)
- Dec 25 2026, second (traffic limits and bounded retries for cached pages)
- Dec 25 2026, third (compact map galleries, zoom persistence, Reset view and initial phone map fit)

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
