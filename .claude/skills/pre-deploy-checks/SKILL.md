---
name: pre-deploy-checks
description: Run the itoured.com checks before saving a site change or deploying a batch - unit tests, the phone and desktop smoke test, the language switch check and, for AI changes, the AI test set - and report pass or fail with the output.
---

# Pre-deploy checks (itoured.com)

Run what applies, and report each result with its real output. Never call a change done on a failing
or skipped check without saying so.

1. **Unit tests (always):** `npm test`. All must pass.
2. **Smoke test (any visible change):** start the local server (`PORT=8899 node scripts/dev-server.mjs`,
   in the background), save a copy of the live listings (`curl -s https://itoured.com/api/idx/listings -o <scratch>/index.json`),
   then `node scripts/qa/smoke.cjs http://localhost:8899/ <scratch>/index.json`. Every line must start with "ok".
3. **Language switch (header, routing or Spanish text changed):** start the server with
   `AUTH_DEV_LOGIN=true`, then `node scripts/qa/lang-switch.cjs http://localhost:8899/ "Galaxy S9+,iPhone 13,Desktop Chrome"`.
4. **AI test set (AI search, chat assistant, `lib/reasoner.mjs` or `lib/search-tools.mjs` changed):**
   `node scripts/qa/ai-eval.mjs https://itoured.com` and `... assistant` against the live site, before and
   after the deploy. Each run uses a visitor's daily AI allowance, so once a day per mode.
5. **Screenshots (visible change):** phone and desktop, sent to the owner before the change is published.
6. **Real data, unchanged (anything that reads saved or MLS data):** test with real answers copied from the live site
   (`/api/idx/listings`, `/api/idx/listing/<key>`, ...) exactly as they came. Never edit a value to make a test pass:
   on Dec 23, 2026 a test copy with its dates made to match hid a bug that only showed after the deploy. Then look for
   each new part of the page by name (every section, not only "the page opens").
7. Stop the servers you started.

The live site is also checked every morning by `.github/workflows/site-check.yml`.
