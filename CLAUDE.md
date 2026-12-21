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

1. Lot size slider with more steps: 2,000 sq ft up to 100 acres (it stopped at 5 acres, then jumped to Any). In between:
   3,000, 4,000, 5,000, 6,500, 8,000 sq ft, ¼, ⅜, ½, ¾, 1, 1.5, 2, 3, 5, 10, 20, 40 acres. Min and max boxes under it, like
   Price: type square feet or acres ("5000", "0.5", "10 acres"). Chips: "Lot 10 acres+", "Lot under 6,000 sqft".
2. Sliders show the number above the thumb as it moves (price, home size, HOA, payment); the Price button and the price
   chart follow the thumb too (the chart's counts are now worked out once per listings file, not on every redraw).
3. Smoother map: zoom moves in quarter steps, so a trackpad swipe, mouse wheel or pinch glides instead of jumping a
   whole level (the + / − buttons still move one level); a wider ring of map tiles is kept, so fewer blank edges while
   dragging.
4. Small phones (iPhone SE): Filters no longer scrolls sideways (Days on market and the Spanish floor row were too wide);
   Spanish for Days on market, Stories and the Lot chip.
5. Last sold filter (Filters → Last sold: "Sold in" / "Not sold in" a range of years, e.g. only homes last sold in
   2022, or hide homes sold 2025 or later). Dates come from the county appraisers (Broward, Palm Beach; Miami-Dade
   only 2025–2026 from the tax roll), gathered by the daily record check (scripts/records/sources/lastsale.mjs,
   about 7,500 lookups per county per run, so the first fill takes 2–3 days) and served by /api/lastsale (CDN
   cached). The daily check skips it until this deploy is live. Run the record check by hand after the deploy to
   start the fill.
6. Broward sale history on listing pages works again (BCPA moved to a new site; netlify/lib/sale-sources.mjs uses
   its new JSON service, including sales newer than the parcel record).
7. More filters from the search box (phrase search, AI search and chat): last sold ("sold in 2022", "not sold in the
   last 2 years", "owned for 10+ years", Spanish "vendidas en 2022"), year built ranges ("built between 1990 and 2005",
   "built in the last 10 years"), lot maximums and square-foot lots ("lot under half an acre", "5,000 sq ft lot", "1 to
   5 acres"), home size ranges ("1500-2000 sq ft"), tour rating ("4+ star reviews"), "active only" / "no contingent",
   any days listed ("last 2 weeks", "last 60 days"), down payment and rate ("10% down at 6%"), sorts (price per sq ft,
   biggest lot, best reviewed), and common Spanish words (habitaciones, baños, piscina, garaje, sin HOA, vista al mar).
   A last sold search says "sale dates are still being gathered" until the dates exist. Run the AI test set after
   the deploy (4 new cases).

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield; must now use index schema 10, since 9 goes out with the floor filters),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 21 2026: robots.txt keeps SEO tool crawlers out (MJ12bot, about half the day's compute) and AI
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

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below.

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
