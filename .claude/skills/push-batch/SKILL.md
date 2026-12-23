---
name: push-batch
description: Deploy the saved itoured.com changes to Netlify as one batch, only when the owner says "push a batch", "push it" or "publish". Covers credits, checks, the deploy commit on both branches and the deploy log.
---

# Push a batch (deploy itoured.com)

Each Netlify deploy costs 15 credits, so changes are saved with `[skip netlify]` and go live together
only when the owner asks. Never deploy on your own initiative.

1. **Credits.** Each deploy costs 15 credits; that's why changes are batched. Don't remind the owner about the
   balance or ask for it (owner, Dec 21).
2. **What goes out.** Read "Pending for the next deploy" in `CLAUDE.md`; that list is the batch.
   Anything held back by the owner (listed there) stays out.
3. **Checks.** Run the `pre-deploy-checks` skill. Don't deploy with a failing check; report it instead.
   **Pause rule:** if anything turns up before the deploy, even something small, stop. Fix it, add it to this batch and
   check again, so it goes out in the same deploy instead of costing a second one. Tell the owner about the delay; if
   the live site is badly broken, ask whether to deploy the urgent fix first.
4. **Notes.** In `CLAUDE.md`: replace the pending list with "Nothing yet.", update "Last deploy" with
   the date and a one-line summary, and add the deploy to the deploy log.
5. **Deploy.** Commit without `[skip netlify]` (the message starts with "Deploy:"), push to the
   production branch `claude/admiring-hypatia-xexmgo`, then fast-forward and push `main`.
6. **Verify.** After a few minutes, confirm the new code is live (fetch a changed file from
   itoured.com and look for the change) and try one changed feature on the live site. Then run the
   smoke test against the live site (`node scripts/qa/smoke.cjs https://itoured.com/`): its `[forms]`
   check posts a test tour request (dropped as spam), and it must pass. A failing form check is an
   emergency: tell the owner right away (Dec 20, 2026: tour requests failed with a 404 for an unknown
   time because Netlify wasn't handling the form, and nobody noticed until the owner tried one).
   Problems found only now are fixed and saved for the next batch. Don't suggest a second deploy for them unless
   visitors are seriously affected.
7. **Report.** Tell the owner what went live, the credit estimate, and anything to re-check later
   (for example the AI test set, `scripts/qa/ai-eval.mjs`, the next day).
