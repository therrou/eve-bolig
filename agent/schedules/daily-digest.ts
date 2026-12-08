import { defineSchedule } from "eve/schedules";
import telegram from "../channels/telegram";
import { sendDailyDigest, telegramChatId } from "../lib/notify";
import { processInbox } from "../lib/pipeline";

/** Every evening at 20:00 Copenhagen time: the day's top 10 listings. */
export default defineSchedule({
  cron: "0 20 * * *",
  timezone: "Europe/Copenhagen",
  async run({ to, waitUntil, appAuth }) {
    waitUntil(
      (async () => {
        await processInbox(); // include anything still queued
        const chatId = telegramChatId();
        const result = await sendDailyDigest(
          chatId ? (prompt) => to(telegram, { chatId }).send(prompt, { auth: appAuth }) : null,
        );
        console.log("[boligvagt] daily-digest", result);
      })(),
    );
  },
});
