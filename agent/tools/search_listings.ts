import { defineTool } from "eve/tools";
import { z } from "zod";
import { allListings, brief } from "../lib/util";

export default defineTool({
  description:
    "Search the rental listings Boligvagt has collected. Use it to answer questions like 'anything under 9,000 in Nørrebro this week?'.",
  inputSchema: z.object({
    text: z.string().optional().describe("Matches title, address, area, postcode or description"),
    maxRentDkk: z.number().optional(),
    minSizeM2: z.number().optional(),
    minRooms: z.number().optional(),
    sinceDays: z.number().default(7).describe("Only listings first seen in the last N days"),
    onlyMatches: z.boolean().default(false).describe("Only listings that match the saved preferences"),
    sort: z.enum(["score", "rent", "newest", "rentPerM2"]).default("score"),
    limit: z.number().min(1).max(25).default(10),
  }),
  async execute(q) {
    const since = Date.now() - q.sinceDays * 86_400_000;
    const needle = q.text?.toLowerCase();
    let rows = (await allListings()).filter(
      (l) =>
        Date.parse(l.firstSeenAt) >= since &&
        (q.maxRentDkk == null || (l.rentDkk ?? Infinity) <= q.maxRentDkk) &&
        (q.minSizeM2 == null || (l.sizeM2 ?? 0) >= q.minSizeM2) &&
        (q.minRooms == null || (l.rooms ?? 0) >= q.minRooms) &&
        (!q.onlyMatches || l.matchesPreferences) &&
        (!needle ||
          [l.title, l.address, l.area, l.postcode, l.description].join(" ").toLowerCase().includes(needle)),
    );
    const by = {
      score: (a: typeof rows[0], b: typeof rows[0]) => (b.score ?? 0) - (a.score ?? 0),
      rent: (a: typeof rows[0], b: typeof rows[0]) => (a.rentDkk ?? Infinity) - (b.rentDkk ?? Infinity),
      newest: (a: typeof rows[0], b: typeof rows[0]) => b.firstSeenAt.localeCompare(a.firstSeenAt),
      rentPerM2: (a: typeof rows[0], b: typeof rows[0]) => (a.rentPerM2 ?? Infinity) - (b.rentPerM2 ?? Infinity),
    }[q.sort];
    rows = rows.sort(by);
    return { total: rows.length, listings: rows.slice(0, q.limit).map(brief) };
  },
});
