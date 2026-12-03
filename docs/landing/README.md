# South Florida $200K home landing page

A one-page site for people who want to own a home in South Florida for about $200,000, with a
Claude-powered home-buying assistant. It is deployed by hand as its **own Netlify site**,
separate from itoured.com (which deploys from GitHub and blocks `/docs/*`).

## What's here

| File | What it is |
|---|---|
| `index.html` | The landing page (rent calculator, what $200K buys, steps, building check, FAQ, contact form, chat) |
| `thanks.html`, `404.html` | Form thank-you page and not-found page |
| `netlify/functions/chat.mjs` | `/api/chat`: sends the conversation to Claude and returns the reply. The API key stays on the server |
| `netlify.toml` | Netlify settings (publish this folder, functions folder, private files blocked) |
| `package.json` | The function's packages: `@anthropic-ai/sdk`, `@netlify/blobs` |

## Deploy (manual, with the Netlify CLI)

The chat needs a Netlify Function, and **drag-and-drop deploys (Netlify Drop) don't include
functions**. Use the CLI from this folder instead:

```bash
cd docs/landing
npm install
npx netlify-cli login
npx netlify-cli deploy --prod
```

The first time, choose "Create & configure a new site". Later deploys go to the same site.

## Add the Claude API key

1. Get a key in the Claude Console (platform.claude.com → API keys).
2. In Netlify: the landing site → Site configuration → Environment variables → Add variable:
   `ANTHROPIC_API_KEY` = your key. Mark it secret, scope Functions.
3. Deploy again (`npx netlify-cli deploy --prod`) so the function picks it up.

Never put the key in `index.html`, in Git, or in a chat message.

Until the key is set, the chat says it isn't set up yet and points visitors to the form.

## Optional settings (environment variables)

| Name | Default | What it does |
|---|---|---|
| `CHAT_DAILY_LIMIT` | 300 | Most chat replies per day for the whole site (cost control) |
| `CLAUDE_MODEL` | `claude-opus-5-5` | The Claude model the assistant uses |
| `ALLOWED_ORIGINS` | (none) | Extra site addresses allowed to call `/api/chat`, comma-separated, e.g. a custom domain |

## Contact form

The form uses Netlify Forms (`landing-contact`). After the first deploy, turn on form detection
(Site configuration → Forms) if Netlify asks, and add an email notification so new requests reach you.
The exact consent wording is saved with each request.

## Before going live

- Add the chat to the privacy policy: visitor messages go to Anthropic (Claude) to write replies.
- Loan wording: the page avoids specific down payment percentages, rates and payments. Adding
  them can trigger Truth in Lending advertising disclosures; check with your broker first.
- Testimonials: add only real ones, with the buyer's written permission.
