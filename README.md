# Boligvagt 🏠

**A housing-watch agent for newcomers to Copenhagen's rental market, built with [eve](https://eve.dev).**

Finding a rental in Copenhagen means refreshing several portals all day, and good apartments disappear within hours. If you just moved here, it's harder still: listings are in Danish, you can't tell a fair rent from an expensive one, and rental scams target people who don't know the rules.

Boligvagt watches your saved searches for you, in English. When a listing is really well priced, it messages you on **Telegram** and by **email** within seconds. For an exceptional one, it can also send an **ElevenLabs voice note**. Every evening it sends you **the day's top 10**. You can ask it questions in Telegram at any time ("anything under 11k near the Metro this week?", "is #3 a scam?", "write to the landlord for me"), and it always answers in English, explaining Danish rental terms as it goes. A private **dashboard** shows the market over time.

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
              exceptional + opted in? ──▶ ElevenLabs voice note on Telegram (max 3/day)
                                     │
              20:00 every day ──▶ top 10 digest (email + Telegram)
              every hour     ──▶ safety sweep of anything still queued
              no listings?   ──▶ forwarded to Telegram as plain text (sign-up confirmations)

              Redis ──▶ web/ dashboard (Next.js): newcomer story cards, top 10 by day,
                        price trend, listings per day, Danish rental terms explained
```

**No scraping.** Housing portals such as BoligPortal forbid scraping in their terms. Boligvagt only reads the alert emails *you* signed up for, so the portals send the data to you.

### Scoring

- **Price:** rent per m² compared with the median of comparable listings Boligvagt has seen in the same postcode over the last 60 days. It falls back to all listings, then to a reference value you set.
- **Fit:** budget, size, rooms, areas, move-in date, lease type, furnished, pets.
- **Scam checks:** prices far below market, a landlord abroad, keys by post, no viewing, a deposit before viewing, and deposit or prepaid rent above Danish law's 3-month cap. Flagged listings never trigger alerts.
- **Write-up:** for the top candidates, the model writes a 2–3 sentence verdict with red flags.
- **English:** extraction adds an English title to every listing, and the agent always replies in English. Messages to landlords are drafted in Danish with an English translation.

### Voice notes (opt-in)

Tell the bot "turn on voice alerts". After that, an **exceptional** deal also arrives as a short ElevenLabs voice note on Telegram, so it stands out from ordinary alerts. "Exceptional" means it matches your search, scores 90 or more, is at least 25% under the area median, and has no scam flags. There are at most 3 a day.

The spoken text is a template filled from the listing data, with no model call, so it can't invent details: *"Heads up! An exceptional rental just came in: a 3-room apartment in Nørrebro, 72 square meters, for 9,800 kroner a month. That's about 31 percent under the area median…"*

Telegram shows a voice bubble only for OGG/Opus audio. Boligvagt asks ElevenLabs for Opus and checks what comes back; if it isn't OGG, it sends MP3 as an audio message instead.

Telegram bots can't place calls. A real phone call would need Twilio; see *Limits and next steps*.

## eve features used

| Path | eve feature |
| --- | --- |
| `agent/channels/telegram.ts` | Built-in Telegram channel, restricted to your chat |
| `agent/channels/alerts.ts` | Custom channel: Resend Inbound and other inbound-email webhooks, plus JSON, with cross-channel hand-off to Telegram |
| `agent/schedules/check-listings.ts` | Cron schedule every hour (Europe/Copenhagen) |
| `agent/schedules/daily-digest.ts` | Cron schedule at 20:00: top-10 digest |
| `agent/tools/*` | `search_listings`, `get_listing`, `top_deals`, `market_stats`, `get/update_preferences`, `check_now`, `my_telegram_chat_id` |
| `agent/skills/judge-a-listing.md` | On-demand procedure for "is this a good deal?" |
| `agent/agent.ts` | Model `anthropic/claude-haiku-5.5` through the Vercel AI Gateway |
| `agent/instructions.md` | Persona (English only), alert and digest formats, safety rules |
| `agent/lib/*` | Pipeline, scoring, Redis store, Resend email, ElevenLabs voice notes (`voice.ts`) |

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
6. **Model access:** the agent uses `anthropic/claude-haiku-5.5` through the Vercel AI Gateway. That model isn't in the gateway's free tier, so add AI Gateway credit to your Vercel team (pay-as-you-go). The background pipeline's model can be changed with `BOLIGVAGT_PIPELINE_MODEL`.
7. **Voice notes (optional):** create an [ElevenLabs](https://elevenlabs.io) API key with Text to Speech access and set `ELEVENLABS_API_KEY`. Optional: `ELEVENLABS_VOICE_ID` (a voice from your library) and `ELEVENLABS_MODEL_ID` (default `eleven_flash_v2_5`). Send yourself a sample with:
   ```bash
   npx tsx --env-file=.env.local scripts/voice-test.mts
   ```
   Then tell the bot "turn on voice alerts".
8. **Deploy:** run `npx eve deploy`.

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

- **Why this exists:** four cards on what makes renting hard for a newcomer (Danish-only listings, speed, scams, fair prices), each with a live number from the last 30 days
- **Top 10** for any day, linked to the portals, with English titles (Danish original below) and scam-flagged listings hidden
- **Median rent per m²** by week for the five busiest areas
- **New listings per day** for the last 60 days, plus three headline numbers
- **Danish rental terms, explained:** depositum, aconto, vær., fremleje and more

```bash
cd web && npm install
npm run dev     # reads ../.data/store.json locally, or Redis when KV_REST_API_* is set
npm test        # checks the dashboard math
```

Deploy it as a second Vercel project with **Root Directory `web`**. Connect the same Upstash for Redis store and set `DASHBOARD_PASSWORD`; the browser then asks for it (any username). Without that variable the deployed page refuses to load. Give it its own hostname (e.g. `boligvagt.yourdomain.dev`): the inbound-email subdomain has an MX record, and DNS does not allow the CNAME a Vercel domain needs alongside it.

## Limits and next steps

- Prices are judged against listings Boligvagt has seen, so the first days are less precise. Setting `referenceRentPerM2` helps during that period.
- The free Resend plan allows 100 emails a day, sent and received together. One saved search per portal stays well under that.
- Voice notes are notifications, not calls: they don't ring through silent mode. A real phone call would need Twilio's outbound calls API playing the same ElevenLabs clip.
- No Facebook groups or Marketplace: Meta's terms forbid automated collection, and the posts contain private people's data. Paste a post into the bot to have it judged instead.
- Ideas: one-tap "apply" drafts sent as Telegram buttons, commute time to work, and photo checks for reused stock images.

Built for the [eve Builder Challenge](https://eve.dev/challenge).
