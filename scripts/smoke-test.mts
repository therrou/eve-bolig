// Offline smoke test: runs the pipeline on fictional sample data with stubbed model calls.
// Run from an empty folder so it uses its own .data/ store:  mkdir -p /tmp/bv && cd /tmp/bv && npx tsx <repo>/scripts/smoke-test.mts
import { readFileSync } from "node:fs";
import { enqueue, processInbox, topForDay } from "../agent/lib/pipeline";
import { notifyDeals, sendDailyDigest } from "../agent/lib/notify";
import { savePreferences, copenhagenDay, emailLinks } from "../agent/lib/util";
import assert from "node:assert/strict";
import { linkedListingPages } from "../agent/lib/portal";
import { isJackpot, voiceAlerts, voiceScript } from "../agent/lib/voice";
import { dealEmail } from "../agent/lib/email";
import { DEFAULT_PREFERENCES, ListingImport } from "../agent/lib/types";

const sample = JSON.parse(readFileSync(new URL("./sample-listings.json", import.meta.url), "utf8"));
await savePreferences({ ...DEFAULT_PREFERENCES, maxRentDkk: 13000, areas: ["Nørrebro", "2100"], minRooms: 2 });
// first batch = market history (comparables); second batch = the interesting ones
const listings = sample.listings.map((l: unknown) => ListingImport.parse(l));
await enqueue({ listings: listings.slice(0, 11) });
let r = await processInbox({ assess: async () => ({ summary: "stub", redFlags: [], verdict: "good_deal" }) });
console.log("batch1 deals:", r.deals.map((d) => [d.title, d.score]));
await enqueue({ listings: listings.slice(11) });
await enqueue({ listings: listings.slice(11) }); // duplicate → must be skipped
r = await processInbox({ assess: async (l) => ({ summary: "stub", redFlags: [], verdict: (l.scamFlags?.length ?? 0) ? "suspicious" : "great_deal" }) });
for (const l of r.newListings) console.log(l.title, "| score", l.score, "| match", l.matchesPreferences, l.mismatchReasons, "| disc", l.discountPct, "|", l.medianBasis, "| flags", l.scamFlags);
console.log("batch2 deals:", r.deals.map((d) => [d.title, d.score]));
const sent: string[] = [];
console.log(await notifyDeals(r.deals, async (p) => void sent.push(p)));
r = await processInbox();
console.log("rerun deals (expect 0):", r.deals.length, "processed", r.processed);
console.log(await sendDailyDigest(async (p) => void sent.push(p)));
console.log("digest again:", await sendDailyDigest(async (p) => void sent.push(p)));
const t = await topForDay(copenhagenDay());
console.log("top:", t.seen, t.matched, t.top.map((l) => `${l.score} ${l.title} ${l.rentDkk}`));
console.log("--- telegram prompt 1 ---\n" + sent[0]!.slice(0, 700));

// Non-listing emails (sign-up confirmations) are forwarded, listing emails are not.
const forwarded: string[] = [];
await enqueue({ from: "noreply@portal.example", subject: "Confirm your account", html: '<a href="https://portal.example/confirm?t=1&amp;u=2">Confirm</a><img src="https://x.example/logo.png">' });
await processInbox({ extract: async () => [], forward: async (i) => void forwarded.push(i.subject!) });
assert.deepEqual(forwarded, ["Confirm your account"]);
assert.deepEqual(emailLinks("see https://a.example/x.", '<a href="https://portal.example/c?t=1&amp;u=2">x</a><a href="mailto:a@b">m</a><a href="https://x.example/logo.png">'), ["https://portal.example/c?t=1&u=2", "https://a.example/x"]);
console.log("non-listing forwarding: ok");

// Link-only alerts: listing pages are read, "unsubscribe"/"not relevant" destinations are never requested.
const web: Record<string, { location?: string; body?: string }> = {
  "https://click.lejebolig.dk/ls/click?upn=a": { location: "https://en.lejebolig.dk/click?json=a" },
  "https://en.lejebolig.dk/click?json=a": { location: "https://www.lejebolig.dk/lejebolig/1/flat?utm=x" },
  "https://www.lejebolig.dk/lejebolig/1/flat": { body: "<nav>menu</nav><article><h1>V&#230;relse</h1>Husleje 6.000</article>" },
  "https://click.lejebolig.dk/ls/click?upn=b": { location: "https://www.lejebolig.dk/min-konto?cancel=True" },
};
const requested: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string) => {
  requested.push(u);
  const hit = web[u]!;
  return { ok: true, url: u, headers: new Headers(hit.location ? { location: hit.location } : {}), text: async () => hit.body ?? "" };
}) as any;
const linkOnly = { text: "View in browser: http://mail.lejebolig.dk/vis-mail/1", html: '<a href="https://click.lejebolig.dk/ls/click?upn=a">x</a><a href="https://click.lejebolig.dk/ls/click?upn=a">Contact</a><a href="https://click.lejebolig.dk/ls/click?upn=b">Unsubscribe</a>' };
assert.equal(await linkedListingPages(linkOnly), "Listing page: https://www.lejebolig.dk/lejebolig/1/flat\nVærelse\nHusleje 6.000");
assert.ok(!requested.some((u) => u.includes("min-konto")) && !requested.some((u) => u.startsWith("http://")));
assert.equal(await linkedListingPages({ text: "Rent 9000 https://www.boligportal.dk/x" }), null);
globalThis.fetch = realFetch;
console.log("link-only alerts: ok");

// Voice notes: only opted-in, exceptional, clean deals.
const jp = { id: "j", title: "t", rooms: 3, area: "Nørrebro", sizeM2: 72, rentDkk: 9800, discountPct: 31, score: 93, matchesPreferences: true, scamFlags: [], availableFrom: "2027-03-01" } as any;
const on = { ...DEFAULT_PREFERENCES, voiceAlerts: true };
assert.equal(isJackpot(jp, DEFAULT_PREFERENCES), false); // opt-in
assert.equal(isJackpot(jp, on), true);
assert.equal(isJackpot({ ...jp, scamFlags: ["x"] }, on), false);
assert.equal(isJackpot({ ...jp, discountPct: 10 }, on), false);
assert.equal(voiceScript(jp), "Heads up! An exceptional rental just came in: a 3-room apartment in Nørrebro, 72 square meters, for 9,800 kroner a month. That's about 31 percent under the area median. Available from 1 March. The link is in the chat. Good ones go fast!");
// Delivery with ElevenLabs and Telegram stubbed: OGG goes out as a voice bubble, capped at 3 a day.
Object.assign(process.env, { TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ELEVENLABS_API_KEY: "k" });
const calls: string[] = [];
globalThis.fetch = (async (u: string) => (calls.push(u), new Response(u.includes("elevenlabs") ? "OggS-audio" : "{}"))) as any;
assert.equal(await voiceAlerts([1, 2, 3, 4].map((i) => ({ ...jp, id: `v${i}` })), on), 3);
assert.equal(calls.filter((u) => u.includes("elevenlabs")).length, 3);
assert.equal(calls.filter((u) => u.endsWith("/sendVoice")).length, 3);
globalThis.fetch = realFetch;
// Alerts lead with the English title when there is one.
assert.match(dealEmail([{ ...jp, title: "3 vær. lejlighed", titleEn: "3-room flat" }]).subject, /3-room flat/);
console.log("voice: ok");
