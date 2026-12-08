import { defineTool } from "eve/tools";
import { z } from "zod";
import { rentPerM2 } from "../lib/scoring";
import { allListings, median } from "../lib/util";

export default defineTool({
  description:
    "Rent statistics from the listings Boligvagt has seen: median rent per m², typical rent and count, optionally for one area or postcode.",
  inputSchema: z.object({
    area: z.string().optional().describe("District, town or postcode"),
    sinceDays: z.number().default(60),
  }),
  async execute({ area, sinceDays }) {
    const since = Date.now() - sinceDays * 86_400_000;
    const a = area?.toLowerCase();
    const rows = (await allListings()).filter(
      (l) =>
        Date.parse(l.firstSeenAt) >= since &&
        (!a || [l.area, l.postcode, l.address].join(" ").toLowerCase().includes(a)),
    );
    const ppm = rows.map(rentPerM2).filter((v): v is number => v != null);
    const rents = rows.map((l) => l.rentDkk).filter((v): v is number => v != null);
    return {
      area: area ?? "all areas",
      listings: rows.length,
      medianRentPerM2: ppm.length ? Math.round(median(ppm)!) : null,
      medianRent: rents.length ? Math.round(median(rents)!) : null,
      cheapestRent: rents.length ? Math.min(...rents) : null,
      note: "Based only on listings Boligvagt has received, not official statistics.",
    };
  },
});
