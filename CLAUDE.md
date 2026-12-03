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

1. Chat assistant on itoured.com: a chat bubble (bottom right; icon only on phones, above the tab
   bar, search screen only) that answers home-buying questions and runs searches. /api/assistant
   (netlify/lib/assistant.mjs) uses Gemini with GEMINI_API_KEY_2 (falls back to GEMINI_API_KEY);
   filters go through ai-search's sanitize; the page applies them with the same code as the AI
   search box (resolveAiPatch). The chat shows the count, top 3 homes with "Courtesy of" office
   attribution, and "See all". No listing data is sent to Google. Caps: ASSISTANT_DAILY_LIMIT 600,
   ASSISTANT_PER_VISITOR 40. Spanish UI; "Any – $250K" chip labels now translate ("Hasta $250K").
   Privacy policy updated (Dec 3).

(Last deploy, Dec 3 2026: impossible lot sizes (square feet typed as acres) hidden on cards, listing
pages, filters, sorting and search-engine titles; service worker cache v7.)

## Credits warning

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below. Deploy log (this billing period, resets monthly):
- Nov 25 2026, Nov 26 2026, Nov 27 2026 (header switch), Dec 3 2026 (lot sizes). A new billing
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
