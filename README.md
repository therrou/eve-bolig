# Boligvagt 🏠

**A housing-watch agent for Denmark's rental market, built with [eve](https://eve.dev).**

Finding a rental in Copenhagen or Aarhus means refreshing several portals all day, and good apartments disappear within hours. Boligvagt watches your saved searches for you. When a listing is really well priced, it messages you on **Telegram** and by **email** within seconds. Every evening it sends you **the day's top 10**. You can ask it questions in Telegram at any time ("anything under 11k near the Metro this week?", "is #3 a scam?", "write to the landlord for me").

## How it works

```
Your saved searches (søgeagenter) ──email──▶ alerts@bolig.herrou.dev (Resend Inbound) ──webhook──▶ /eve/v1/alerts/email
                                                                                   │
                                     ┌─────────────────────────────────────────────┘
                                     ▼
              extract listings (LLM) → dedupe → score vs. market + your preferences
                                     │                         → scam checks → write-up (LLM)
                                     ▼
              good deal? ──▶ Email (Resend) + Telegram message from the agent
                                     │
              20:00 every day ──▶ top 10 digest (email + Telegram)
              every hour     ──▶ safety sweep of anything still queued
              no listings?   ──▶ forwarded to Telegram as plain text (sign-up confirmations)

              Redis ──▶ web/ dashboard (Next.js): top 10 by day, price trend, listings per day
```

**No scraping.** Housing portals such as BoligPortal forbid scraping in their terms. Boligvagt only reads the alert emails *you* signed up for, so the portals send the data to you.

### Scoring

- **Price:** rent per m² compared with the median of comparable listings Boligvagt has seen in the same postcode over the last 60 days. It falls back to all listings, then to a reference value you set.
- **Fit:** budget, size, rooms, areas, move-in date, lease type, furnished, pets.
- **Scam checks:** prices far below market, a landlord abroad, keys by post, no viewing, a deposit before viewing, and deposit or prepaid rent above Danish law's 3-month cap. Flagged listings never trigger alerts.
- **Write-up:** for the top candidates, the model writes a 2–3 sentence verdict with red flags.

## eve features used

| Path | eve feature |
| --- | --- |
| `agent/channels/telegram.ts` | Built-in Telegram channel, restricted to your chat |
| `agent/channels/alerts.ts` | Custom channel: Resend Inbound and other inbound-email webhooks, plus JSON, with cross-channel hand-off to Telegram |
| `agent/schedules/check-listings.ts` | Cron schedule every hour (Europe/Copenhagen) |
| `agent/schedules/daily-digest.ts` | Cron schedule at 20:00: top-10 digest |
| `agent/tools/*` | `search_listings`, `get_listing`, `top_deals`, `market_stats`, `get/update_preferences`, `check_now`, `my_telegram_chat_id` |
| `agent/skills/judge-a-listing.md` | On-demand procedure for "is this a good deal?" |
| `agent/instructions.md` | Persona, alert and digest formats, safety rules |
| `agent/lib/*` | Pipeline, scoring, Redis store, Resend email |

## Setup

```bash
npm install
cp .env.example .env.local   # fill in as you go
npm run smoke                # offline test on fictional sample data
npm run dev                  # eve dev server + terminal UI
```

1. **Telegram:** create a bot with [@BotFather](https://t.me/BotFather) and put the token in `.env.local`. After deploying, register the webhook:
   ```bash
   curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://<your-app>/eve/v1/telegram","secret_token":"'"$TELEGRAM_WEBHOOK_SECRET_TOKEN"'","allowed_updates":["message","callback_query"]}'
   ```
   Send `/id` to the bot, put the number in `TELEGRAM_CHAT_ID` and `TELEGRAM_ALLOWED_CHAT_IDS`, and redeploy. Alternatively, `eve add channel/telegram` sets this up through Vercel Connect.
2. **Email:** create a [Resend](https://resend.com) API key and verify a sending domain (or use `onboarding@resend.dev` to send to your own address while testing).
3. **Storage:** add **Upstash for Redis** from the Vercel Marketplace. It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
4. **Alert intake (Resend Inbound):** in Resend, add a domain such as `bolig.yourdomain.dev` with receiving on, and add the MX and TXT records it shows to your DNS. Add a webhook for the `email.received` event pointing at `https://<your-app>/eve/v1/alerts/email?secret=<BOLIGVAGT_INBOUND_SECRET>`. The agent fetches each email's body from Resend's API, so `RESEND_API_KEY` needs permission to read received emails. Then sign up to the portals with an address on that domain. Emails without listings, such as "confirm your account", are forwarded to Telegram so you can click the link yourself. Postmark, Mailgun, SendGrid and Cloudflare Email Worker payloads are also accepted.
5. **Search agents:** create saved searches with email alerts on the portals you use, and tell the bot your budget and areas.
6. **Deploy:** run `npx eve deploy`.

### Try it without email

With `npm run dev` running (it prints its URL):

```bash
URL=http://localhost:2000   # use the URL eve dev printed
curl -X POST "$URL/eve/v1/alerts/listings" \
  -H "content-type: application/json" --data-binary @scripts/sample-listings.json
curl -X POST "$URL/eve/v1/dev/schedules/daily-digest"   # fire a schedule in dev
```

`scripts/sample-listings.json` and `scripts/sample-alert-email.txt` contain **fictional** sample data.

## Dashboard (`web/`)

A private Next.js page that reads the same Redis as the agent:

- **Top 10** for any day, linked to the portals, with scam-flagged listings hidden
- **Median rent per m²** by week for the five busiest areas
- **New listings per day** for the last 60 days, plus three headline numbers

```bash
cd web && npm install
npm run dev     # reads ../.data/store.json locally, or Redis when KV_REST_API_* is set
npm test        # checks the dashboard math
```

Deploy it as a second Vercel project with **Root Directory `web`**. Connect the same Upstash for Redis store and set `DASHBOARD_PASSWORD`; the browser then asks for it (any username). Without that variable the deployed page refuses to load. Give it its own hostname (e.g. `boligvagt.yourdomain.dev`): the inbound-email subdomain has an MX record, and DNS does not allow the CNAME a Vercel domain needs alongside it.

## Limits and next steps

- Prices are judged against listings Boligvagt has seen, so the first days are less precise. Setting `referenceRentPerM2` helps during that period.
- Ideas: one-tap "apply" drafts sent as Telegram buttons, commute time to work, and photo checks for reused stock images.

Built for the [eve Builder Challenge](https://eve.dev/challenge).
