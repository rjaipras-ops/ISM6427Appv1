# Outside services

| Service | Used for | Key (Netlify) | Limits and caps | Notes |
|---|---|---|---|---|
| FRED (St. Louis Fed) CSV, MORTGAGE30US | Payment estimates | none | weekly data; 6 h cache | Freddie Mac PMMS; show rate and week |
| USGS Elevation Point Query Service | Ground elevation | none | cached per location | 1 m lidar (3DEP) in South Florida |
| Open Topo Data (ned10m) | Elevation fallback | none | ~1,000/day public | |
| OpenRouteService | Commute search (geocode + isochrone) | ORS_API_KEY | free plan; COMMUTE_DAILY_CAP 400; 30-day cache | no live traffic; say so |
| Google Solar API (buildingInsights) | Rooftop solar on house listings | GOOGLE_SOLAR_API_KEY | SOLAR_MONTHLY_CAP 2,000; 30-day cache (Google's caching limit) | listing key only, no arbitrary points; never log the URL |
| Gemini API | AI search, agent drafts | GEMINI_API_KEY | AI_SEARCH_DAILY_LIMIT 800, 30 per visitor; Google's limits are per project (two keys in one project share them) and shown only in AI Studio | free tier may use inputs: strip contact details first |
| Groq | Second looks (openai/gpt-oss-120b), voice notes (whisper-large-v3-turbo) | GROQ_API_KEY | checked Dec 23 2026: each 10 requests/min and 100/day per organization; voice also 30 audio min/hour and 120/day. Ours: REASONER_GROQ_REQUESTS 90, VOICE_* | recordings are never stored; a spend limit exists only on paid plans |
| Firecrawl | Research during development only | (developer account) | ~1 credit per page read | not used by the site |

Rules: server-side calls only, cache, cap, fallback, attribution, and the provider's terms.

## Chat assistant (Dec 2026)
`/api/assistant` (netlify/lib/assistant.mjs): Gemini free tier, key `GEMINI_API_KEY_2` (its own free
allowance; falls back to `GEMINI_API_KEY`). Sends only the conversation and current filters, never
listing data. Caps: ASSISTANT_DAILY_LIMIT 600 a day, ASSISTANT_PER_VISITOR 40. Requires an Origin
header. Tests: tests/assistant.test.mjs (mock Gemini via GEMINI_API_BASE).
