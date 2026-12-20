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

1. Floor filters (Filters > Unit floor): Ground floor, No units above (top-floor condos, and all townhouses and villas),
   Floor range (condos) and Corner / end unit; "Unit floor 3 of 8" and "Unit" on listing pages, "floor 3" on condo cards;
   the search box, AI search and chat understand "ground floor", "top floor", "no units above", "10th floor or higher",
   "corner unit". New feed fields (Unit Floor #, Unit Description) and index schema 9, so the first sync after the deploy
   re-pulls every listing (about 20 minutes; floors fill in as it runs).
2. URGENT, tour requests: on the live site Netlify Forms answers 404 for the "contact" form, so Request a tour fails
   ("Sorry, that didn't send"). Form detection was turned on Dec 20; the deploy registers the form. Backup added: when
   Netlify Forms fails, the request goes to /api/lead (netlify/functions/lead.mjs, same-origin, honeypot, 8 per visitor
   and 300 a day) and is stored in Admin > Leads with a "No email" tag; the failure message gives the agent's phone.
   The daily site check now posts a test form (company=site-check, dropped by the honeypot) and fails on a 404.
   After the deploy: check the form POST answers 200 and send one real test request.
3. Smarter address search: pasted addresses match however they're written (Road/Rd, Unit/Apt/#, Florida/FL, ZIP+4,
   N/North, Ft/Fort, St/Saint); numbers and single letters match whole words; one address zooms the map in close
   (up to street level 17); an address with no match says "No home for sale at this address".
4. HOA not given: the second BeachesMLS fee field (Estimated Monthly Assoc Recurring Fee) fills a missing fee; condos
   (and listings that say there's an association) with no fee show "HOA: Not given", are left out of the HOA and
   monthly cost filters, the card estimate shows "+/mo" and the calculator says "HOA not included".
5. Wrong-map-point listings stay viewable: no pin, not in the unfiltered list, found by searching their address or city
   ("Not on the map" tag); their page has no maps, flood zone, schools or places (NoPin index flag).
6. Questionable data check (js/datacheck.js): "Check with the listing agent" box on listing pages (no map point, HOA not
   given, lot size unclear, bedrooms but 0 baths, living area too small, impossible year built) and counts in
   Admin > Site health ("Questionable listing data"). On the Dec 17 snapshot: 24 too-small living areas, a few
   impossible years.

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield; must now use index schema 10, since 9 goes out with the floor filters),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 20 2026, second: map groups only where pins overlap when zoomed in (grouping distance 50 px at zoom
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

**The billing period resets on the 12th of each month.** Last balance from the owner: 247 credits on Dec 10, 2026
(previous period). The new period started Dec 12, 2026; no balance given for it yet: ask the owner, then subtract
15 per deploy since Dec 12.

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
