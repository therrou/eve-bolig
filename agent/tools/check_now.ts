import { defineTool } from "eve/tools";
import { z } from "zod";
import { notifyDeals } from "../lib/notify";
import { processInbox } from "../lib/pipeline";
import { brief } from "../lib/util";

export default defineTool({
  description:
    "Process any queued listing alerts right now instead of waiting for the next scheduled check. " +
    "Emails new deals and returns them so you can present them in this conversation.",
  inputSchema: z.object({}),
  async execute() {
    const r = await processInbox();
    const sent = await notifyDeals(r.deals, null);
    return {
      ...("skipped" in r ? { skipped: r.skipped } : {}),
      processedAlerts: r.processed,
      newListings: r.newListings.length,
      emailed: sent.emailed,
      deals: r.deals.map(brief),
    };
  },
});
