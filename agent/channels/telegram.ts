import { defaultTelegramAuth, telegramChannel } from "eve/channels/telegram";

/**
 * Telegram bot channel. Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET_TOKEN
 * (or run `eve add channel/telegram` to use Vercel Connect instead).
 *
 * TELEGRAM_ALLOWED_CHAT_IDS (comma-separated) keeps strangers out of your bot.
 * Leave it empty while you look up your chat id with /id, then fill it in.
 */
const allowed = new Set(
  (process.env.TELEGRAM_ALLOWED_CHAT_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

export default telegramChannel({
  botUsername: process.env.TELEGRAM_BOT_USERNAME,
  onMessage(_ctx, message) {
    if (message.chat.type !== "private") return null;
    if (allowed.size > 0 && !allowed.has(message.chat.id)) return null;
    return { auth: defaultTelegramAuth(message) };
  },
});
