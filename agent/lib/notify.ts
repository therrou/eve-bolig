import { dealEmail, digestEmail, sendEmail } from "./email";
import { topForDay } from "./pipeline";
import { KEYS, store } from "./store";
import type { Listing } from "./types";
import { brief, copenhagenDay, getPreferences } from "./util";
import { voiceAlerts } from "./voice";

/** Starts an agent session in the user's Telegram chat with this prompt. */
export type TelegramSend = (prompt: string) => Promise<unknown>;

export function telegramChatId(): string | null {
  return process.env.TELEGRAM_CHAT_ID?.trim() || null;
}

/** Email + Telegram alert for new deals. Marks them notified afterwards. */
export async function notifyDeals(deals: Listing[], telegram: TelegramSend | null) {
  if (deals.length === 0) return { emailed: false, telegram: false };
  const key = `deals:${deals.map((d) => d.id).sort().join(",")}`;

  let emailed = false;
  try {
    emailed = await sendEmail({ ...dealEmail(deals), idempotencyKey: key });
  } catch (err) {
    console.error("[boligvagt] deal email failed", err);
  }

  let telegramSent = false;
  if (telegram) {
    try {
      await telegram(
        `[Automated alert from the listing checker]\n` +
          `${deals.length} new deal(s) just came in. Present them to me using the "deal alert" format in your instructions. ` +
          `Use only this data:\n\`\`\`json\n${JSON.stringify(deals.map(brief), null, 2)}\n\`\`\``,
      );
      telegramSent = true;
    } catch (err) {
      console.error("[boligvagt] telegram alert failed", err);
    }
  }

  if (emailed || telegramSent) for (const d of deals) await store.sadd(KEYS.notified, d.id);
  const voice = telegram ? await voiceAlerts(deals, await getPreferences()) : 0;
  return { emailed, telegram: telegramSent, voice };
}

/** Sends the daily top-10 digest once per day. */
export async function sendDailyDigest(telegram: TelegramSend | null, day = copenhagenDay()) {
  if (!(await store.setOnce(KEYS.digestSent(day), "1", 60 * 60 * 48))) return { skipped: "already sent" };
  const { seen, matched, top } = await topForDay(day, 10);

  let emailed = false;
  try {
    emailed = await sendEmail({ ...digestEmail(day, top, seen, matched), idempotencyKey: `digest:${day}` });
  } catch (err) {
    console.error("[boligvagt] digest email failed", err);
  }

  if (telegram) {
    await telegram(
      `[Automated daily digest for ${day}]\n` +
        `${seen} new listings arrived today and ${matched} matched my search. ` +
        `Present the top ${top.length} using the "daily digest" format in your instructions` +
        (top.length === 0 ? " (say it was a quiet day and suggest loosening a filter if that seems useful)" : "") +
        `. Use only this data:\n\`\`\`json\n${JSON.stringify(top.map(brief), null, 2)}\n\`\`\``,
    );
  }
  return { emailed, seen, matched, top: top.length };
}
