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
- Setting needed once, in Netlify: Site configuration → Build & deploy → Continuous deployment → Branches and
  deploy contexts → Branch deploys: "Let me add individual branches" → `preview`.

## Pending for the next deploy

1. Recent searches fix: the list showed only when the search box was empty, but a search stays in the box, so on
   phones it never appeared (owner report). Now tapping the box always lists them, typing narrows them to matches,
   and pressing search closes the keyboard.
2. Saved searches and filter sets: recent searches now keep the whole set of filters (place, beds, home type,
   price, No 55+ and the rest), and one tap puts them all back. A "Save search" button by the results (★) keeps a
   search for good: saved searches show at the top of the search box list and on the Saved tab, and follow the
   account when signed in (/api/saved, saved-searches/<userId>). Privacy page updated to say so.
3. robots.txt tells crawlers to stay out of the free preview site (branch deploys); itoured.com is unchanged.
4. Listing page: Key facts (HOA, taxes, year built and the rest) moved up to the first section, above Construction,
   and shows two facts per row on phones (owner report: too much scrolling to see the HOA). On an iPhone the HOA
   is now about 970 px down the page instead of about 4,350.
5. Listing page: Features no longer repeats "CBS (concrete block) construction" or "Impact windows & doors" when the
   Construction section already shows them, and Construction no longer prints "CBS" again under "Concrete block (CBS)".
6. Listing page: "View on map" now says "View on iToured map" (Spanish "Ver en el mapa de iToured"), so it isn't
   confused with "Open in Google Maps" next to it.
7. Listing page, arranged like Zillow's: "About this home" moved up (order now Key facts, Construction, About this
   home, Tour reviews; Construction also shows two items per row on phones), and the listing brokerage box
   (BeachesMLS logo, "Listing courtesy of", phone and email, MLS #, update times) moved from under the price to right
   under the description, where Zillow shows "Listed by". Phones show the first 7 lines of the description with
   "Show more" / "Show less" (Spanish "Ver más" / "Ver menos").

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield, index schema 8),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 16 2026, third: building pins grouped by real distance (3 m), recent searches in the search box,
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
