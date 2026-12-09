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

## Pending for the next deploy

Tester feedback (Dec 9 2026):
1. Multi-family beds/baths from the per-unit fields; unknown shows "n/a" and bed/bath filters keep
   unknowns. Index schema 7: the first sync after deploy re-pulls every listing.
2. "Search as I move the map": the list now matches the map.
3. Listing address: selects as one block; Copy address and Open in Google Maps.
4. Edit and delete your own reviews, from My reviews and the listing page.
5. Install banner: never on a first visit; shown on a return visit or after a save; chat button moves above it.
6. Card photos: arrows and swipe; bigger heart; count badge on Saved.
7. Saves follow a signed-in account (/api/saved); the Saved page asks signed-out users to sign in to keep them.
8. "Recently reviewed homes" strip at the top of the unfiltered search page (hidden until there are real reviews).
9. Phones: the sticky bar drops the "Searching for" note and chips once you scroll; room below the last card
   for the Map and chat buttons.
10. Service worker cache v10.

(Last deploy, Dec 9 2026: school filter and Schools section (/api/schools); FEMA flood zones and the
"Not in a flood zone" fix (/api/flood); new filters (55+ only, short sales, no pool, view type, pets and
rentals from the description); AI commute, model fallback and phrase-search fixes; reasoning second look,
possible matches and the "Requests we can't filter yet" admin list; share buttons; privacy policy (Dec 6);
service worker cache v9.)

## Credits warning

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below. Deploy log (this billing period, resets monthly):
- Nov 25 2026, Nov 26 2026, Nov 27 2026 (header switch), Dec 3 2026 (lot sizes), Dec 3 2026 (chat assistant), Dec 9 2026 (schools, flood, filters, smarter AI, sharing). A new billing
  period may have started in December; check Netlify for the real balance.

## Landing page (separate Netlify site)

`docs/landing/` is a one-page site for the "own a home in South Florida for about $200,000" offer,
with a free Gemini chat assistant (`docs/landing/netlify/functions/chat.mjs`, key `GEMINI_API_KEY`
set in that site's Netlify settings; switched from Claude on the owner's request to keep it free). It is deployed **by hand** with the Netlify CLI from that
folder (see `docs/landing/README.md`), not by pushing to GitHub, and itoured.com blocks `/docs/*`,
so changes there never need an itoured.com deploy.

## Agent team

Agent definitions are in `.claude/agents/` (orchestrator first for multi-part work; the two
compliance reviewers and security-expert review, they don't edit). Each agent's notes are in
`knowledge/<agent>/`: public-safe summaries only.
