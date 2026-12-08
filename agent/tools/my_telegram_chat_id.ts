import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Return the Telegram chat id of the current conversation, so the user can set TELEGRAM_CHAT_ID and TELEGRAM_ALLOWED_CHAT_IDS.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    const meta = (ctx.channel?.metadata ?? {}) as { chatId?: string | null };
    return { channel: ctx.channel?.kind ?? null, chatId: meta.chatId ?? null };
  },
});
