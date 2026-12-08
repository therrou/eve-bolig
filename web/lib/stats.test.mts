// Run: node lib/stats.test.mts
import assert from "node:assert/strict";
import { kpis, listingsPerDay, storyStats, topForDay, weekStart, weeklyMedianByArea, type Listing } from "./stats.ts";

const l = (id: string, day: string, extra: Partial<Listing> = {}): Listing => ({
  id, title: id, url: null, source: null, area: "Nørrebro", postcode: "2200", rentDkk: 10000, sizeM2: 50, rooms: 2,
  firstSeenDay: day, rentPerM2: 200, matchesPreferences: true, score: 50, ...extra,
});
const data = [
  l("a", "2026-12-07", { score: 90 }),
  l("b", "2026-12-07", { score: 95, scamFlags: ["x", "y"] }), // scam → hidden
  l("c", "2026-12-07", { score: 80, matchesPreferences: false }),
  l("d", "2026-12-01", { rentPerM2: 300, area: "Østerbro" }),
];
assert.equal(weekStart("2026-12-07"), "2026-12-07"); // Monday
assert.equal(weekStart("2026-12-13"), "2026-12-07"); // Sunday
const t = topForDay(data, "2026-12-07");
assert.deepEqual([t.seen, t.matched, t.top.map((x) => x.id)], [3, 1, ["a"]]);
const perDay = listingsPerDay(data, "2026-12-07", 7);
assert.deepEqual([perDay.length, perDay.at(-1), perDay[0]], [7, { day: "2026-12-07", count: 3 }, { day: "2026-12-01", count: 1 }]);
const w = weeklyMedianByArea(data, "2026-12-07", 5, 2);
assert.deepEqual(w.areas, ["Nørrebro", "Østerbro"]);
assert.deepEqual(w.rows, [{ week: "2026-11-30", Nørrebro: null, Østerbro: 300 }, { week: "2026-12-07", Nørrebro: 200, Østerbro: null }]);
assert.deepEqual(kpis(data, new Set(["a", "d"]), "2026-12-07"), { listingsThisWeek: 4, medianRentPerM2: 200, dealsThisWeek: 2 });
const st = storyStats(
  [...data, l("e", "2026-12-07", { titleEn: "3-room flat", title: "3 vær. lejlighed", discountPct: -10, scamFlags: ["Keys sent by post"] }), l("f", "2026-12-07", { discountPct: 20 }), l("old", "2026-10-01")],
  new Set(["a"]), "2026-12-07",
);
assert.deepEqual(st, { seen: 6, translated: 1, alerted: 1, flagged: 2, topFlags: [["x", 1], ["y", 1], ["Keys sent by post", 1]], abovePct: 50 });
console.log("stats: ok");
