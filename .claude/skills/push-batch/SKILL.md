---
name: push-batch
description: Deploy the saved itoured.com changes to Netlify as one batch, only when the owner says "push a batch", "push it" or "publish". Covers credits, checks, the deploy commit on both branches and the deploy log.
---

# Push a batch (deploy itoured.com)

Each Netlify deploy costs 15 credits, so changes are saved with `[skip netlify]` and go live together
only when the owner asks. Never deploy on your own initiative.

1. **Credits.** Read "Credits warning" in `CLAUDE.md`. If the owner gave a balance this billing period
   (it resets on the 12th), subtract 15 per deploy logged since then; warn the owner at 60 or below. If no
   balance is known, deploy anyway (the owner asked) and ask for it in your reply.
2. **What goes out.** Read "Pending for the next deploy" in `CLAUDE.md`; that list is the batch.
   Anything held back by the owner (listed there) stays out.
3. **Checks.** Run the `pre-deploy-checks` skill. Don't deploy with a failing check; report it instead.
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
7. **Report.** Tell the owner what went live, the credit estimate, and anything to re-check later
   (for example the AI test set, `scripts/qa/ai-eval.mjs`, the next day).
