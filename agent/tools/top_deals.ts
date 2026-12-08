import { defineTool } from "eve/tools";
import { z } from "zod";
import { topForDay } from "../lib/pipeline";
import { brief, copenhagenDay } from "../lib/util";

export default defineTool({
  description: "The best matching listings first seen on a given day (default today), best first.",
  inputSchema: z.object({
    day: z.string().optional().describe("YYYY-MM-DD in Copenhagen time; default today"),
    limit: z.number().min(1).max(25).default(10),
  }),
  async execute({ day, limit }) {
    const r = await topForDay(day ?? copenhagenDay(), limit);
    return { ...r, top: r.top.map(brief) };
  },
});
