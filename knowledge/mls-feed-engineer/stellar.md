# Adding Stellar MLS (researched Dec 17, 2026; nothing built)

Source: stellarmls.com/api-options, docs.mlsgrid.com, mlsgrid.com/resources (Data Consumer Access Guide).
- Stellar offers IDX only through MLS Grid or Bridge API (both RESO Data Dictionary). No RETS. Contact:
  datadelivery@stellarmls.com.
- MLS Grid sign-up: the data consumer (LoKation/iToured acting as its own "vendor") registers at app.mlsgrid.com,
  creates an IDX subscription, picks Stellar (setup and monthly fees shown under Pricing), signs the Data License
  Agreement, adds the agent + broker customer with the website URL (and a staging URL); agent signs, then broker;
  Stellar reviews the site and approves; then the access token appears. The customer must be a Stellar member.
- AI Use Addendum is required for any use of MLS data with AI (iToured's AI search and chat).
- Technical differences from Spark: replication only (no live queries); limits 2 requests/s, 7,200/hour, 40,000/day,
  4 GB/hour; MlgCanView=false means delete the record; ModificationTimestamp is MLS Grid's, the source time is
  OriginatingSystemModificationTimestamp. Photos may NOT be shown from MLS Grid URLs: each URL is signed, single-use
  and expires in an hour, so every photo must be downloaded and stored by us (large storage; Netlify Blobs would be
  costly, consider Cloudflare R2).
- Open: does BeachesMLS membership already include Stellar listings through a data share? Stellar fees? Does Bridge
  allow showing its photo URLs? Stellar's own IDX display rules, disclaimer and logo.
