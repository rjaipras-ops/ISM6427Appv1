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

1. A page left open since before a deploy no longer ignores a filter it doesn't know (the owner's "assumable loan"
   chat search showed all 57k homes on a tab opened before the Dec 13 deploy): it reloads once and applies the
   AI's request, with the note "iToured was just updated, so the page reloaded to apply your search."
2. Site health: visitors' browser errors are recorded anonymously (js/errlog.js -> /api/errors, lib/errors.mjs:
   message with emails/numbers masked, file and line, kind of page, browser family; capped per visitor and per
   day; automated browsers left out) and shown with the feed and AI status on a new Admin > Site health tab.
3. itoured.com/team (class demo of the agent team, linked from About): roster generated from .claude/agents
   (model and personality per agent), "Ask the whole team" chat (/api/team/ask, lib/team.mjs: orchestrator
   routes to up to 3 agents, they answer in parallel, it combines; free Gemini key, TEAM_DAILY_LIMIT 60,
   TEAM_PER_VISITOR 8), /team/guide (the 11 build steps with repo links) and /team/resources.

Not a site change (already active, no deploy needed): the daily site check on GitHub
(.github/workflows/site-check.yml) runs the smoke test against itoured.com at 11:23 UTC, opens or updates a
"Site check failed" issue (mentioning the owner) when anything fails and closes it when the site passes again.

Held back by the owner (Dec 10): the rental income filter (reported rent and gross yield, index schema 8),
commit 7569754, pending the owner's IDX research. See knowledge/idx-compliance-expert/open-questions.md.

(Last deploy, Dec 13 2026: "View on map", "n/a sqft", faster loading, "Assumable loan" filter, smarter AI search
and chat (listing lookups, description safety net, code checks incl. the 55+ fair-housing fix). After it: re-run
scripts/qa/ai-eval.mjs, a day later for the per-visitor cap; before-scores were search 71%, chat 82%.)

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
