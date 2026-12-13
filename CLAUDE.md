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

1. "View on map" on listing pages: opens the search map centered on the home at street level, its pin
   highlighted and its card open (phones switch to the map); a home outside the filters gets a temporary pin
   with "Not in your current search filters"; Back returns to the listing. Map cards now open below the
   "Search as I move the map" box.
2. Missing living area shows "n/a sqft" instead of "0 sqft".
3. Faster loading: homes appear before the map pins are drawn (phones build pins only when the map is opened),
   pins are reused between searches, faster "Recommended" sort. Slow phone: about 9 s to 5 s of processing;
   desktop 3.7 s to 2.4 s.
4. "Assumable loan" filter (Filters → Financing), from the listing description (about 143 homes); the search box,
   AI search and chat assistant understand "assumable loan" in English and Spanish. Spanish filler words no longer
   become a required keyword in the search box.
5. Smarter AI search and chat: the reasoning model can look up the real listings before answering (how many
   descriptions use a phrase, how many homes a set of filters returns); a free safety net shows homes whose
   description mentions a wish the AI couldn't filter; instructions cover financing/sale terms; code checks drop
   a home type nobody asked for, a 55+ filter from the buyer's own age, and keywords for "no X". Test set:
   scripts/qa/ai-eval.mjs (before: search 71%, chat 82%; re-run after the deploy, a day later for the cap).

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield, index schema 8),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 11 2026, second: parks and busy roads ("Near a park", "Away from busy roads", Parks & traffic
on listing pages, AI and phrase search), data from the daily record check (OpenStreetMap, Florida DOT).)

## Credits warning

The owner wants to be told when about **60 credits** are left for deploys (4 deploys). Deploys are
15 credits each, but the account's other usage (functions, bandwidth, form submissions) also uses
credits, so the real balance is on Netlify (Team settings → Billing / Usage), not in this repo.
Before each deploy, if the owner has given a recent balance, subtract 15 per deploy since then and
warn at 60 or below.

**Balance from the owner: 247 credits on Dec 10, 2026 (after the Dec 10 deploys). The billing period resets on
Dec 12, 2026** (so the 12th of each month). Subtract 15 per deploy from 247 until then; start a new log on Dec 12. After the Dec 10 third deploy: about 232. After the Dec 11 deploy: about 217. After the Dec 11 second deploy: about 202.

Deploy log (this billing period, resets on the 12th):
- Nov 25 2026, Nov 26 2026, Nov 27 2026 (header switch), Dec 3 2026 (lot sizes), Dec 3 2026 (chat assistant), Dec 9 2026 (schools, flood, filters, smarter AI, sharing), Dec 9 2026 (tester fixes), Dec 10 2026 (review sign-in, units fix, language switch), Dec 10 2026 (swipe, county list, land minimum), Dec 10 2026 (sticky listing bar, cash to close), Dec 11 2026 (AI reasoning fix, Groq), Dec 11 2026 (parks and busy roads). A new billing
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
