// Pure dashboard math over the listings the agent stores. No imports, so `node lib/stats.test.mts` can run it.

export type Listing = {
  id: string;
  title: string;
  titleEn?: string | null;
  url: string | null;
  source: string | null;
  area: string | null;
  postcode: string | null;
  rentDkk: number | null;
  sizeM2: number | null;
  rooms: number | null;
  firstSeenDay: string; // YYYY-MM-DD, Copenhagen
  score?: number;
  rentPerM2?: number | null;
  discountPct?: number | null;
  matchesPreferences?: boolean;
  scamFlags?: string[];
  assessment?: { verdict: "great_deal" | "good_deal" | "fair" | "suspicious"; summary: string };
};

export function copenhagenDay(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" }).format(date);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the ISO week containing `day`. */
export function weekStart(day: string): string {
  const dow = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -dow);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const safe = (l: Listing) => l.assessment?.verdict !== "suspicious" && (l.scamFlags?.length ?? 0) < 2;

/** Same rule as the agent's topForDay: matching, not scam-flagged, best score first. */
export function topForDay(listings: Listing[], day: string, limit = 10) {
  const todays = listings.filter((l) => l.firstSeenDay === day);
  const matched = todays.filter((l) => l.matchesPreferences && safe(l));
  const top = [...matched].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, limit);
  return { seen: todays.length, matched: matched.length, top };
}

export const areaOf = (l: Listing) => l.area?.trim() || l.postcode || "Unknown";

/** Weekly median kr/m² for the `n` areas with the most listings, last `weeks` weeks. */
export function weeklyMedianByArea(listings: Listing[], today: string, n = 5, weeks = 26) {
  const from = weekStart(addDays(today, -7 * (weeks - 1)));
  const priced = listings.filter((l) => l.rentPerM2 && l.firstSeenDay >= from && safe(l));
  const counts = new Map<string, number>();
  for (const l of priced) counts.set(areaOf(l), (counts.get(areaOf(l)) ?? 0) + 1);
  // Sorted by name after picking, so a colour stays with its area rather than its rank.
  const areas = [...counts].sort((a, b) => b[1] - a[1]).slice(0, n).map(([a]) => a).sort();
  const rows: Record<string, string | number | null>[] = [];
  for (let w = from; w <= today; w = addDays(w, 7)) {
    const row: Record<string, string | number | null> = { week: w };
    for (const a of areas) {
      const v = median(priced.filter((l) => areaOf(l) === a && weekStart(l.firstSeenDay) === w).map((l) => l.rentPerM2!));
      row[a] = v === null ? null : Math.round(v);
    }
    rows.push(row);
  }
  return { areas, rows };
}

/** New listings per day for the last `days` days, zero-filled. */
export function listingsPerDay(listings: Listing[], today: string, days = 60) {
  const counts = new Map<string, number>();
  for (const l of listings) counts.set(l.firstSeenDay, (counts.get(l.firstSeenDay) ?? 0) + 1);
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - days + 1);
    return { day, count: counts.get(day) ?? 0 };
  });
}

export function kpis(listings: Listing[], notified: Set<string>, today: string) {
  const weekAgo = addDays(today, -6);
  const thisWeek = listings.filter((l) => l.firstSeenDay >= weekAgo && l.firstSeenDay <= today);
  const last30 = listings.filter((l) => l.firstSeenDay >= addDays(today, -29) && l.rentPerM2 && safe(l));
  return {
    listingsThisWeek: thisWeek.length,
    medianRentPerM2: median(last30.map((l) => l.rentPerM2!)),
    dealsThisWeek: thisWeek.filter((l) => notified.has(l.id)).length,
  };
}

/** Live numbers for the "why this exists" cards, over the last `days` days. */
export function storyStats(listings: Listing[], notified: Set<string>, today: string, days = 30) {
  const from = addDays(today, -(days - 1));
  const recent = listings.filter((l) => l.firstSeenDay >= from && l.firstSeenDay <= today);
  const flagged = recent.filter((l) => (l.scamFlags?.length ?? 0) > 0 || l.assessment?.verdict === "suspicious");
  const counts = new Map<string, number>();
  for (const l of flagged) for (const f of l.scamFlags ?? []) counts.set(f, (counts.get(f) ?? 0) + 1);
  const priced = recent.filter((l) => l.discountPct != null);
  return {
    seen: recent.length,
    translated: recent.filter((l) => l.titleEn && l.titleEn !== l.title).length,
    alerted: recent.filter((l) => notified.has(l.id)).length,
    flagged: flagged.length,
    topFlags: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3),
    abovePct: priced.length ? Math.round((100 * priced.filter((l) => l.discountPct! < 0).length) / priced.length) : null,
  };
}
