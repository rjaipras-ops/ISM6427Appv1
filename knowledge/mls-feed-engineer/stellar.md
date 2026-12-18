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

## Decision (Dec 17, 2026): Bridge API, the closest match to the Spark feed
bridgedataoutput.com/docs/platform/Introduction: media is on the Property record and on Bridge's CDN, "You may link
directly to the CDN" (same as Spark photos today). Live RESO Web API queries; default limit 5,000 requests/hour (ask
for more). The data owner decides whether replication (our full index) is allowed, so ask Stellar for it. Access
starts with an invitation from the data owner (Stellar), then register, sign licenses/billing in the dashboard, wait
for approval. Use the Server Token (server-side only) as a Netlify env variable; tokens only work from the referrer
domains/IPs set in the app settings, so leave IPs unset or confirm Netlify Functions can reach it.
Stellar's "VRETS Through Bridge API" PDF (Dec 18 check) is only for old desktop RETS tools (RETS Connector) on an
existing Bridge account; we don't need it. It does show the Bridge dataset name: `stellar`, so the Web API path should be
api.bridgedataoutput.com/api/v2/OData/stellar/Property (confirm after access). Token page: Server Token, Browser Token,
Referrer Domains and IP Whitelist ("None specified" by default).

## How to start (Dec 18): no email needed
stellarmls.com/data-delivery: "Getting Started with Bridge API: fill out our Data Delivery Questionnaire"
(stellarmls.surveysparrow.com/s/Data-Delivery-Questions---2025-Update/tt-kmbHU); the Data Delivery team follows up.
Bridge accounts are invitation-only (no sign-up on bridgedataoutput.com/login). Requirements for API/IDX: a
three-party agreement (broker LoKation, the in-house developer, Stellar) and a fully working site to demonstrate
(itoured.com qualifies). No IDX fee is published on that page (VOW/back office: $450 per office a year).
