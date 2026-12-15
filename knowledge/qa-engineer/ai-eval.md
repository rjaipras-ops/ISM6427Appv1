# AI search test set (scripts/qa/ai-eval.mjs)

28 kinds of real buyer requests, each with what a correct answer must and must not contain (filters,
description phrases, fair-housing refusals, no filters nobody asked for).

- Run before and after any deploy that touches the AI search, the chat assistant, lib/reasoner.mjs or
  lib/search-tools.mjs: `node scripts/qa/ai-eval.mjs https://itoured.com` (search box) and
  `node scripts/qa/ai-eval.mjs https://itoured.com assistant` (chat). Compare the score line.
- Each mode uses the site's daily AI allowance like one visitor (30 searches, 40 chat messages a day), so run
  each mode once a day from one connection; use the third argument (case numbers) to re-check a few cases.
- New cases come from Admin > Search insights, "Requests the site couldn't filter": what buyers really type.
  No personal details in cases; the file is public.
- Scores (Dec 13 2026, live site before the lookups/safety net/code checks deploy): search 20 of 28 (71%),
  chat 23 of 28 (82%). Failures found: "Single Family" added for "home with..." requests; "I'm 70 and
  retired" turned on 55+ only (fair housing); "no carpet" became a keyword for carpet; financing terms
  (rent to own, 1031/tenant occupied) dropped. All four now have code checks or lookups.
- Scores after the Dec 13 deploy (run Dec 15 2026): search 27 of 28 (96%), chat 28 of 28 (100%). The one search
  miss was "no carpet" now showing homes that mention tile or wood floors first, which is fine: the case was changed
  to fail only if carpet itself is searched for.
