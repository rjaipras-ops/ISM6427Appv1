# South Florida $200K home landing page

A one-page site for people who want to own a home in South Florida for about $200,000, with a
free home-buying assistant powered by Google's Gemini API (free tier). It is deployed by hand as its **own Netlify site**,
separate from itoured.com (which deploys from GitHub and blocks `/docs/*`).

## What's here

| File | What it is |
|---|---|
| `index.html` | The landing page (rent calculator, what $200K buys, steps, building check, FAQ, contact form, chat) |
| `thanks.html`, `404.html` | Form thank-you page and not-found page |
| `netlify/functions/chat.mjs` | `/api/chat`: sends the conversation to Gemini and returns the reply. The API key stays on the server |
| `netlify.toml` | Netlify settings (publish this folder, functions folder, private files blocked) |
| `package.json` | The function's package: `@netlify/blobs` (daily reply counter) |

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

## Add the free Gemini API key

You already have one on itoured.com (`GEMINI_API_KEY`). Netlify settings belong to one site, so the
landing site only sees it if it's shared. Either:

- **Share it:** in Netlify, Team settings → Environment variables, if the key is listed there as a
  shared variable for all sites, the landing site already has it. Nothing to do.
- **Or add it to the landing site:** the landing site → Site configuration → Environment variables →
  Add variable `GEMINI_API_KEY`, scope Functions. If Netlify hides the old value, copy the key from
  Google AI Studio (aistudio.google.com → API keys).

Then deploy again (`npx netlify-cli deploy --prod`) so the function picks it up. The name may be
spelled `GEMINI_API_KEY` or `Gemini_API_KEY`.

Sharing one key means sharing one free daily allowance with itoured.com's AI search. If the chat
gets busy, make a second free key for the landing site.

Never put the key in `index.html`, in Git, or in a chat message.

Until the key is set, the chat says it isn't set up yet and points visitors to the form.

Free tier limits: Google limits requests per minute and per day; when they're used up the chat says
it's busy and points to the form. On the free tier Google may use what people type to improve its
products, so the chat tells visitors not to share personal details.

## Optional settings (environment variables)

| Name | Default | What it does |
|---|---|---|
| `CHAT_DAILY_LIMIT` | 300 | Most chat replies per day for the whole site (cost control) |
| `GEMINI_MODEL` | (free flash-lite models) | A Gemini model to try first |
| `ALLOWED_ORIGINS` | (none) | Extra site addresses allowed to call `/api/chat`, comma-separated, e.g. a custom domain |

## Contact form

The form uses Netlify Forms (`landing-contact`). After the first deploy, turn on form detection
(Site configuration → Forms) if Netlify asks, and add an email notification so new requests reach you.
The exact consent wording is saved with each request.

## Before going live

- Add the chat to the privacy policy: visitor messages go to Google (Gemini) to write replies, and on
  the free tier Google may use them to improve its products.
- Loan wording: the page avoids specific down payment percentages, rates and payments. Adding
  them can trigger Truth in Lending advertising disclosures; check with your broker first.
- Testimonials: add only real ones, with the buyer's written permission.
