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

1. Listing page "Your search" highlights: a bar at the top lists every active filter with ✓ / ✗ / ? for that home
   (tap one to jump to it), the matching facts, features, construction items and sections are tinted, and
   keyword-search words are marked in the description and lists (the description opens on phones when the match is
   below "Show more"). When a keyword is only in an MLS field the page doesn't show, the bar says which one
   (subdivision, waterfront, boat & dock, lot, parking or security features; new MoreDetails in listing details,
   not in the search index). A "Highlight" switch turns it all off, remembered on the device. Spanish included.
2. Must / Optional features (Filters panel): a ticked feature gets a "Must | Optional" switch (Must is the default, so
   one tick works as before). Optional features don't remove homes; homes with more of them come first, cards say
   "2/3 optional", chips say "(optional)", and the listing page bar checks them too. Kept in links and saved searches
   (opt=...). Features, flood zone, busy roads, pets, rentals, assumable, new construction and virtual tour can be Optional.
3. Search box, AI search and chat understand "nice to have": "pool, ideally a boat dock and impact windows" makes the
   pool a Must and the other two Optional ("would be nice", "if possible", "bonus", "a plus", "not a must", "opcional",
   "idealmente"...). The phrase reader does it without AI; the AI and chat answer with an "optional" list (only features
   that can be Optional are kept), and the chat sees which current features are Optional when refining. Also: the
   "Searching for" line is now translated label by label in Spanish, and the "Simple phrase search" note has Spanish.
   After the deploy, run the AI test set (3 new "nice to have" cases; Gemini isn't available locally).
4. Fixes from the pre-deploy check of 1-3: "bonus room" and "only if it has a pool" aren't read as "nice to have" (and
   "if" is no longer searched as a description word); a feature unticked and ticked again is a Must again; Optional
   ranking groups homes instead of sorting again (faster on phones); the listing page bar no longer says a keyword is
   in "other MLS details" while the description is still loading.

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield; must now use index schema 9, since 8 went out with the auction flag),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 19 2026: the wrong-map-point check now runs on its own schedule (the ocean pin goes), faster loading (smaller listings file, saved copy for return visits), saved searches list no longer covers the filters on phones, Type of sale filter (foreclosures, short sales, auctions only, hide auctions; index schema 8 re-pull), and Report a problem (footer, listing page and chat; Admin > Site health).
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
