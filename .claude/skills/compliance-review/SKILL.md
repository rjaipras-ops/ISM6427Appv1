---
name: compliance-review
description: Review a visible itoured.com change (listing cards or pages, search, filters, forms, wording, AI prompts) with the read-only reviewers - idx-compliance-expert, fair-housing-consumer-law-reviewer and, for keys, admin, uploads or logs, security-expert - using the team's debate protocol.
---

# Compliance review (itoured.com)

1. **Who reviews.** Every visible change: `idx-compliance-expert` (BeachesMLS / IDX display rules) and
   `fair-housing-consumer-law-reviewer` (fair housing, consent, advertising, privacy). Anything touching
   keys, sign-in, admin pages, uploads, GitHub Actions or logs: also `security-expert`. Reviewers are
   read-only; they never edit code.
2. **Brief.** Give each reviewer the change itself: the files and lines, screenshots, and the exact visible
   wording in English and Spanish. Reviewers answer independently, without seeing each other's answers.
3. **Answers.** PASS, or REQUIRED fixes and OPTIONAL suggestions, each with evidence (a rule, a screenshot,
   a test result).
4. **Respond.** The builder fixes or rebuts each REQUIRED item with evidence; one second round per reviewer.
5. **Decide.** Tie-break: MLS and legal rules > security > usability > looks. A rule whose meaning is unclear
   becomes a question for the owner (BeachesMLS or LoKation), never a guess. Write the outcome in
   `knowledge/debates/` when the change was contested.

Standing rules: never show owner names or fraud flags publicly; no filter, keyword or wording about who lives
in an area or about safety; never use a buyer's own age; GitHub Action logs print counts only.
