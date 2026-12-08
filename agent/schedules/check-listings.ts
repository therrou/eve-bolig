import { defineSchedule } from "eve/schedules";
import telegram from "../channels/telegram";
import { notifyDeals, telegramChatId } from "../lib/notify";
import { processInbox } from "../lib/pipeline";

/**
 * Every hour: process any queued alert emails and push new deals to
 * Telegram and email. With instant mode on (the default), alerts are usually
 * handled the moment they arrive and this run is a safety sweep.
 */
export default defineSchedule({
  cron: "0 * * * *",
  timezone: "Europe/Copenhagen",
  async run({ to, waitUntil, appAuth }) {
    waitUntil(
      (async () => {
        const result = await processInbox();
        const chatId = telegramChatId();
        const sent = await notifyDeals(
          result.deals,
          chatId ? (prompt) => to(telegram, { chatId }).send(prompt, { auth: appAuth }) : null,
        );
        console.log("[boligvagt] check-listings", {
          processed: result.processed,
          newListings: result.newListings.length,
          deals: result.deals.length,
          ...sent,
        });
      })(),
    );
  },
});
