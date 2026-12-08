import { assessDeal as defaultAssess, extractListings as defaultExtract } from "./llm";
import { scoreListing } from "./scoring";
import { KEYS, store } from "./store";
import type { Assessment, InboxItem, Listing, ListingInput } from "./types";
import { allListings, copenhagenDay, forwardNonListing, getPreferences, saveListing, sha1 } from "./util";

const MAX_ASSESSMENTS_PER_RUN = 10;
const MAX_ATTEMPTS = 5;

export type PipelineDeps = {
  extract?: (item: InboxItem) => Promise<ListingInput[]>;
  assess?: (l: Listing) => Promise<Assessment>;
  forward?: (item: InboxItem) => Promise<void>;
};

export async function enqueue(item: Omit<InboxItem, "id" | "receivedAt">): Promise<InboxItem> {
  const full: InboxItem = {
    ...item,
    id: sha1(JSON.stringify(item) + Date.now()),
    receivedAt: new Date().toISOString(),
  };
  await store.rpush(KEYS.inbox, JSON.stringify(full));
  return full;
}

function listingId(l: ListingInput): string {
  if (l.url) return sha1(l.url.replace(/[?#].*$/, "").toLowerCase());
  return sha1([l.source, l.address, l.rentDkk, l.sizeM2, l.title].join("|").toLowerCase());
}

/** A deal is worth an instant alert. */
export function isDeal(l: Listing, threshold: number): boolean {
  return (
    !!l.matchesPreferences &&
    (l.score ?? 0) >= threshold &&
    (l.scamFlags?.length ?? 0) < 2 &&
    l.assessment?.verdict !== "suspicious"
  );
}

/**
 * Drains the inbox: extracts listings, skips ones already seen, scores the new
 * ones against the market, and writes up the candidate deals.
 * Returns the new deals that haven't been notified yet.
 */
export async function processInbox(deps: PipelineDeps = {}) {
  const extract = deps.extract ?? defaultExtract;
  const assess = deps.assess ?? defaultAssess;
  const forward = deps.forward ?? forwardNonListing;

  if (!(await store.setOnce(KEYS.lock, "1", 600))) {
    return { skipped: "another run is in progress", processed: 0, newListings: [], deals: [] as Listing[] };
  }
  try {
    // Drain everything, including alerts that arrive while this run is busy.
    const items: InboxItem[] = [];
    for (let batch; items.length < 200 && (batch = await store.lpop(KEYS.inbox, 50)).length > 0; ) {
      items.push(...batch.map((s) => JSON.parse(s) as InboxItem));
    }
    const retry: InboxItem[] = [];
    const prefs = await getPreferences();
    const fresh: Listing[] = [];
    const seenThisRun = new Set<string>();

    for (const item of items) {
      let inputs: ListingInput[] = [];
      try {
        inputs = item.listings ?? (await extract(item));
      } catch (err) {
        const attempts = (item.attempts ?? 0) + 1;
        console.error(`[boligvagt] extraction failed (attempt ${attempts}/${MAX_ATTEMPTS})`, item.id, err);
        if (attempts < MAX_ATTEMPTS) retry.push({ ...item, attempts });
        continue;
      }
      if (!item.listings && inputs.length === 0) {
        await forward(item).catch((err) => console.error("[boligvagt] forwarding non-listing email failed", item.id, err));
      }
      for (const input of inputs) {
        const id = listingId(input);
        if (seenThisRun.has(id) || (await store.hexists(KEYS.listings, id))) continue;
        seenThisRun.add(id);
        const listing: Listing = {
          ...input,
          id,
          firstSeenAt: item.receivedAt,
          firstSeenDay: copenhagenDay(new Date(item.receivedAt)),
        };
        await saveListing(listing); // save first so it counts as a comparable
        await store.sadd(KEYS.day(listing.firstSeenDay), id);
        fresh.push(listing);
      }
    }

    for (const item of retry) await store.rpush(KEYS.inbox, JSON.stringify(item));

    const market = await allListings();
    const scored = fresh.map((l) => scoreListing(l, market, prefs));

    // Write up only the strongest candidates, to keep model cost bounded.
    const candidates = scored
      .filter((l) => l.matchesPreferences && (l.score ?? 0) >= prefs.alertThreshold)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, MAX_ASSESSMENTS_PER_RUN);
    for (const c of candidates) {
      try {
        c.assessment = await assess(c);
      } catch (err) {
        console.error("[boligvagt] assessment failed", c.id, err);
      }
    }
    for (const l of scored) await saveListing(l);

    const deals: Listing[] = [];
    for (const l of candidates) {
      if (isDeal(l, prefs.alertThreshold) && !(await store.sismember(KEYS.notified, l.id))) deals.push(l);
    }
    return { processed: items.length, newListings: scored, deals };
  } finally {
    await store.del(KEYS.lock);
  }
}

/** Today's best matching listings, best first. */
export async function topForDay(day: string, limit = 10) {
  const ids = new Set(await store.smembers(KEYS.day(day)));
  const prefs = await getPreferences();
  const todays = (await allListings()).filter((l) => ids.has(l.id));
  const matched = todays.filter((l) => l.matchesPreferences && l.assessment?.verdict !== "suspicious" && (l.scamFlags?.length ?? 0) < 2);
  const top = [...matched].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, limit);
  return { day, seen: todays.length, matched: matched.length, top, threshold: prefs.alertThreshold };
}
