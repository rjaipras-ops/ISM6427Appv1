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

1. Listing page: "Back to search", Share and Save stay at the top while scrolling (phone and desktop); the
   pinned "Want to see it in person?" card sits below that bar on desktop.
2. Monthly cost box: "Cash needed to buy (est.)": down payment in dollars, closing costs at 2%–5% of the price
   (Freddie Mac, linked), and the total at closing; updates with the down payment %. English and Spanish.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield, index schema 8),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 10 2026, second: card photo swipe strip; no Chrome translate offer in Spanish; land under
$5,000 hidden and homes before land in Recommended; collapsible county list; Sort fits on 320px phones.)

## Credits warning

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below.

**Balance from the owner: 247 credits on Dec 10, 2026 (after the Dec 10 deploys). The billing period resets on
Dec 12, 2026** (so the 12th of each month). Subtract 15 per deploy from 247 until then; start a new log on Dec 12.

Deploy log (this billing period, resets on the 12th):
- Nov 25 2026, Nov 26 2026, Nov 27 2026 (header switch), Dec 3 2026 (lot sizes), Dec 3 2026 (chat assistant), Dec 9 2026 (schools, flood, filters, smarter AI, sharing), Dec 9 2026 (tester fixes), Dec 10 2026 (review sign-in, units fix, language switch), Dec 10 2026 (swipe, county list, land minimum). A new billing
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
