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

1. Fix for the Dec 18 wrong-map-point check, which never ran live: the sync had no spare time, so it checked nothing.
   It now has its own scheduled function (netlify/functions/idx-geocheck-scheduled.mjs, every 5 minutes, about 90
   checks per run, farthest off first), and the sync drops the flagged listings at the start of each run. The ocean
   listing goes in the first run, within about 20 minutes of the deploy; all ~416 are checked within about 30 minutes.
2. Faster loading. The listings download starts in the page head, before the scripts; the scripts preload together;
   the listings come in a smaller format (/api/idx/listings-v2: repeated text sent once, brotli; 4.2 MB instead of
   5.4 MB, the old address stays for older pages and falls back if v2 fails); return visits show the copy saved on
   the device (under 6 hours old) at once and then check for a newer one; faster decoding and first cards. Measured
   locally with real listings, phone on 4G with a slower CPU: first visit 6.7 s to 5.2 s, return visit 6.3 s to
   2.9 s; desktop first visit 1.9 s to 1.6 s. sw.js no longer deletes the saved listings when it updates.
3. Phones: the saved/recent searches list under the search box no longer covers the filter row; it takes its own space
   and the filters move down below it (tapping a filter used to tap the list instead). Desktop unchanged.
4. Type of sale filter (Filters panel): Foreclosures / bank owned, Short sales, Auctions only, Hide auctions (chip
   "No auctions"; phrase and AI search understand "no auctions"). Auctions now have their own MLS flag instead of
   counting as foreclosures. Index schema 8: the first sync after the deploy re-pulls every listing (the current
   listings stay up meanwhile, but new listings and price changes wait until it finishes, likely a few hours), and
   until a listing is re-pulled it isn't marked as an auction.
5. Report a problem: a link in the page footer and on each listing page, a "Report a problem" suggestion in the chat,
   and a button under the chat reply whenever a visitor describes something broken (the problem type is picked from
   their words). Reports go to Admin > Site health ("Problem reports from visitors": Mark fixed, Open again,
   Delete); no email. Up to 10 a day from one visitor, 200 a day in all; the privacy policy says what is sent.

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield, index schema 8),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 18 2026: reviewer levels and badges (Scout / Contributor / Top Reviewer, First review, My reviews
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
