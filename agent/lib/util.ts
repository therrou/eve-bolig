import { createHash } from "node:crypto";
import { KEYS, store } from "./store";
import { DEFAULT_PREFERENCES, type Listing, type Preferences } from "./types";

export const TZ = "Europe/Copenhagen";

/** YYYY-MM-DD for a date in Copenhagen time. */
export function copenhagenDay(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(date);
}

export function sha1(input: string): string {
  return createHash("sha1").update(input).digest("hex").slice(0, 16);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function dkk(n: number | null | undefined): string {
  return n == null ? "?" : `${Math.round(n).toLocaleString("da-DK")} kr.`;
}

/** Turns alert-email HTML into readable text, keeping link targets. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, text) => `${text} (${href})`)
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export async function getPreferences(): Promise<Preferences> {
  const raw = await store.get(KEYS.prefs);
  return { ...DEFAULT_PREFERENCES, ...(raw ? JSON.parse(raw) : {}) };
}

export async function savePreferences(prefs: Preferences): Promise<void> {
  await store.set(KEYS.prefs, JSON.stringify(prefs));
}

export async function allListings(): Promise<Listing[]> {
  return (await store.hvals(KEYS.listings)).map((v) => JSON.parse(v) as Listing);
}

export async function getListing(id: string): Promise<Listing | null> {
  const raw = await store.hget(KEYS.listings, id);
  return raw ? (JSON.parse(raw) as Listing) : null;
}

export async function saveListing(listing: Listing): Promise<void> {
  await store.hset(KEYS.listings, listing.id, JSON.stringify(listing));
}

/** Compact view of a listing for the model and for messages. */
export function brief(l: Listing) {
  return {
    id: l.id,
    title: l.title,
    titleEn: l.titleEn,
    url: l.url,
    address: l.address,
    area: l.area,
    rent: l.rentDkk,
    utilities: l.utilitiesDkk,
    sizeM2: l.sizeM2,
    rooms: l.rooms,
    rentPerM2: l.rentPerM2,
    areaMedianRentPerM2: l.medianRentPerM2,
    medianBasis: l.medianBasis,
    discountPct: l.discountPct,
    availableFrom: l.availableFrom,
    rentalPeriod: l.rentalPeriod,
    deposit: l.depositDkk,
    score: l.score,
    matchesPreferences: l.matchesPreferences,
    reasons: l.reasons,
    scamFlags: l.scamFlags,
    assessment: l.assessment,
    firstSeenAt: l.firstSeenAt,
  };
}

/** Links in an email, for forwarding: http(s) only, images skipped, deduped. */
export function emailLinks(text = "", html = ""): string[] {
  const hrefs = [...html.matchAll(/href=["']([^"']+)["']/gi)].map((m) => m[1]!);
  const bare = (text.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? []).map((u) => u.replace(/[.,;:!?]+$/, ""));
  const links = [...hrefs, ...bare]
    .map((u) => u.replace(/&amp;/g, "&"))
    .filter((u) => /^https?:\/\//i.test(u) && !/\.(png|jpe?g|gif|svg|webp)(\?|$)/i.test(u));
  return [...new Set(links)];
}

/**
 * Forwards an email with no listings (sign-up confirmations, expiry notices) to
 * Telegram as plain text via the Bot API. Deliberately not through the agent,
 * so text in a stranger's email can't steer the model or its tools.
 */
export async function forwardNonListing(item: { from?: string; subject?: string; text?: string; html?: string }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return;
  const links = emailLinks(item.text, item.html).slice(0, 8);
  const body = (item.text?.trim() || htmlToText(item.html ?? "")).slice(0, 1200);
  const text = [
    "📬 Email without listings (confirm sign-ups yourself):",
    `From: ${item.from ?? "?"}`,
    `Subject: ${item.subject ?? "?"}`,
    "",
    body,
    ...(links.length ? ["", "Links:", ...links] : []),
  ].join("\n").slice(0, 4000);
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
  });
  if (!res.ok) throw new Error(`Telegram sendMessage failed: ${res.status} ${await res.text()}`);
}
