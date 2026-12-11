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

1. Parks and busy roads: "Near a park" (¼ / ½ / 1 mi) and "Away from busy roads" filters, a "Parks & traffic"
   section on listing pages, and the chat / search box understand "near a park" and "quiet street". Data:
   OpenStreetMap parks (credit shown) and Florida DOT traffic counts, worked out by the daily record check
   (scripts/records/sources/places.mjs) for Miami-Dade, Broward and Palm Beach, served by /api/places.
   After deploying, run the record check once so the data exists (until then the site says it isn't ready).

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield, index schema 8),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 11 2026: AI reasoning second look fixed (Gemini 2.5 Flash retired Dec 1; now Gemini 3.8 /
3.6 Flash / 3.5 Flash-Lite with thinkingLevel), Groq first now that GROQ_API_KEY is set in Netlify, and the
status line on Admin → Search insights. Checked first with scripts/qa/smoke.cjs.)

## Credits warning

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below.

**Balance from the owner: 247 credits on Dec 10, 2026 (after the Dec 10 deploys). The billing period resets on
Dec 12, 2026** (so the 12th of each month). Subtract 15 per deploy from 247 until then; start a new log on Dec 12. After the Dec 10 third deploy: about 232. After the Dec 11 deploy: about 217.

Deploy log (this billing period, resets on the 12th):
- Nov 25 2026, Nov 26 2026, Nov 27 2026 (header switch), Dec 3 2026 (lot sizes), Dec 3 2026 (chat assistant), Dec 9 2026 (schools, flood, filters, smarter AI, sharing), Dec 9 2026 (tester fixes), Dec 10 2026 (review sign-in, units fix, language switch), Dec 10 2026 (swipe, county list, land minimum), Dec 10 2026 (sticky listing bar, cash to close), Dec 11 2026 (AI reasoning fix, Groq). A new billing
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
