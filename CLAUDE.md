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

- School filter: "Zoned for A-rated / A- or B-rated" schools (elementary, middle, high or all three) in More
  filters, from the districts' attendance zones and Florida DOE 2026 grades (Miami-Dade, Broward, Palm Beach);
  the search box, AI search and chat understand "next to an A school"; listing pages get a Schools section;
  new /api/schools endpoint; service worker cache v9. School data arrives with the daily record check
  (GitHub Actions), which needs no deploy, but the site only uses it after this deploy.
- Likely-request fixes (study in knowledge/ux-designer/chat-prompts.md): "Not in a flood zone" now works
  (FEMA flood zone per listing, looked up by the daily job and cached; listing pages show the FEMA zone);
  new filters: 55+ communities only, short sales, no pool, view type (ocean/water/golf/city), pets allowed
  and rentals allowed (from the description); the AI search and chat can set a commute ("within 30 minutes
  of downtown Miami") and try the next Gemini model when one is busy; phrase search fixes (monthly payment,
  HOA "a month", "no X" no longer searches for X); /api/flood endpoint.
- Smarter AI: when part of a request fits no filter, a reasoning model takes a second look (Groq
  gpt-oss-120b if GROQ_API_KEY is set, otherwise Gemini 2.5 Flash with thinking; 150 a day cap);
  "possible matches" (homes whose description mentions the wish are shown first and tagged); a
  "Requests we can't filter yet" list on the admin Search insights tab; privacy policy updated (Dec 6).
- Sharing: a Share button on listing pages, "Share" on search results (shares the search with its
  filters) and "Share iToured" in the About box; phones open the device's share sheet, other browsers
  get Copy link / Text message / Email / WhatsApp (js/share.js).

(Last deploy, Dec 3 2026 (second): chat assistant on itoured.com (bubble; answers questions and runs
searches with Gemini, GEMINI_API_KEY_2); Spanish "Hasta $250K" chip labels; privacy policy (chat);
service worker cache v8. Earlier Dec 3: impossible lot sizes hidden.)

## Credits warning

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below. Deploy log (this billing period, resets monthly):
- Nov 25 2026, Nov 26 2026, Nov 27 2026 (header switch), Dec 3 2026 (lot sizes), Dec 3 2026 (chat assistant). A new billing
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
