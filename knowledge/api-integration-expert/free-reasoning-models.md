# Free AI models with reasoning (assessment, Dec 6 2026)

The site's AI search and chat use Gemini flash-lite (fast, free tier, no reasoning). Since Dec 6 a
reasoning model takes a second look only when part of a request didn't fit a filter
(`netlify/lib/reasoner.mjs`, capped by `REASONER_DAILY_LIMIT`, default 150 a day).

Our prompts are about 1,600 tokens (AI search) to 2,500 tokens (chat) per request, plus the
model's thinking. That size, more than requests per day, decides which free plans fit.

| Option | Free limits (published, Oct-Nov 2026) | Trains on inputs? | Fit |
|---|---|---|---|
| **Groq free plan, `openai/gpt-oss-120b`** (reasoning, adjustable effort) | 30 req/min, 1,000 req/day, **8,000 tokens/min**, 200,000 tokens/day; no card | No (Groq's services agreement; also no retention by default) | **Best next step.** ~2-3 requests a minute and ~60-100 a day at our prompt size: right for a second look, too small to be the main model. Add `GROQ_API_KEY` in Netlify and it's used first automatically. |
| Groq `qwen/qwen3.8-27b` | same as above | No | Alternative on the same key (`GROQ_MODEL`). |
| Gemini 2.5 Flash with thinking (Google free tier) | Smaller daily allowance than flash-lite (check AI Studio) | Free tier: Google may use content to improve products | **Current default second look** (no new key). |
| OpenRouter `:free` models (e.g. DeepSeek R1) | 20 req/min, **50 req/day**; 1,000/day only after a one-time $10 credit purchase | Varies by the hosting provider | Not free at useful volume; models come and go. |
| Cerebras (`gpt-oss-120b`) | No permanent free tier: $5 trial credit, card required, 30 days | Check terms | Not free. |
| Mistral "Experiment" plan | Free, phone verification, limits shown in console | Requests may be used for training | Privacy downside; testing only. |
| Cloudflare Workers AI | 10,000 "neurons" a day | Check terms | Small for a reasoning model; would need a Cloudflare account. |

Earlier (Nov 26) the owner held off on a Groq key because of usage caps; the daily caps in the
code (AI search 800/day, chat 600/day, second look 150/day) now keep every service inside its free
allowance whatever the traffic.

Sources: console.groq.com/docs/rate-limits (checked Dec 6 2026); Groq data policy summaries;
OpenRouter, Cerebras, Mistral and Cloudflare pricing/limit pages and comparisons (Oct-Nov 2026).
Limits change: re-check before relying on a number.

## The owner's own subscriptions (checked Dec 6 2026)

| Subscription | API for the website? |
|---|---|
| Google AI Pro (Gemini) | **Yes: $10 a month of Gemini API credits** (Google Developer Program benefit), claimed in AI Studio; each month's credits last 12 months. Needs a $5 prepaid balance on the billing account, and a monthly spend cap can stop charges beyond the credits. Paid-tier keys: Google doesn't use the content to improve its products, and limits are higher. Use as `REASONER_GEMINI_KEY` (second look only) or as `GEMINI_API_KEY` (everything). |
| ChatGPT Plus | No: API billed separately (OpenAI lists an API-credit benefit only for some Pro/Business plans). |
| Claude Pro | No: API billed separately. |
| Perplexity Pro | No longer: the $5 monthly API credit was discontinued; Sonar is a search model anyway. |
| Featherless | Depends on the plan: the flat $25 "Chat" plan is for chat apps (its pricing page lists "Production API: No"); a website needs pay-as-you-go (per token). |
