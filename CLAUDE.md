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

1. Card photos: a real swipe strip that follows the finger (scroll snapping); the photo list starts loading
   when the finger lands; arrows scroll it on computers.
2. Spanish mode tells Chrome not to offer "Translate Spanish to English".
3. Land under $5,000 hidden (leases and typos: 71 listings on Dec 10); "Recommended" lists homes before land.
4. County list (dropdown and Filters panel) collapsed to the 8 busiest counties plus any checked, with
   "Show all 62 counties" / "Show fewer".
5. Rental income filter (Filters panel): rent the listing reports for income properties (units' actual rents,
   else gross income ÷ 12) and gross yield; shown on cards and the listing page as "Rent (per listing)".
   Never an estimate. Index schema 8: the deploy restarts the full re-pull (about 6 hours).
6. 320px phones: the Sort menu shrinks so "Sort" isn't cut off next to Share.

(Last deploy, Dec 10 2026: reviews written first with sign-in at "Post"; index rows from before a schema change
padded (the "81,920 units" fix); EN/ES switch works on #/ addresses.)

## Credits warning

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below. Deploy log (this billing period, resets monthly):
- Nov 25 2026, Nov 26 2026, Nov 27 2026 (header switch), Dec 3 2026 (lot sizes), Dec 3 2026 (chat assistant), Dec 9 2026 (schools, flood, filters, smarter AI, sharing), Dec 9 2026 (tester fixes), Dec 10 2026 (review sign-in, units fix, language switch). A new billing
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
