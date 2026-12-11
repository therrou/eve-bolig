/**
 * "Jackpot" voice notes: an ElevenLabs text-to-speech clip sent to Telegram for
 * exceptional deals, when the person opted in (preferences.voiceAlerts).
 * The script is a template over listing data: no model call, nothing invented.
 */
import { KEYS, store } from "./store";
import type { Listing, Preferences } from "./types";
import { copenhagenDay } from "./util";

const MAX_PER_DAY = 3;

/** Exceptional, not just good: high score, well under the area median, clean. */
export function isJackpot(l: Listing, prefs: Preferences): boolean {
  return (
    prefs.voiceAlerts &&
    !!l.matchesPreferences &&
    (l.score ?? 0) >= 90 &&
    (l.discountPct ?? 0) >= 25 &&
    (l.scamFlags?.length ?? 0) === 0 &&
    l.assessment?.verdict !== "suspicious"
  );
}

export function voiceScript(l: Listing): string {
  const where = l.area ?? l.postcode ?? "Copenhagen";
  const what = [l.rooms && `${l.rooms}-room`, "apartment"].filter(Boolean).join(" ");
  const parts = [
    `Heads up! An exceptional rental just came in: a ${what} in ${where}`,
    l.sizeM2 ? `, ${l.sizeM2} square meters` : "",
    l.rentDkk ? `, for ${Math.round(l.rentDkk).toLocaleString("en-US")} kroner a month` : "",
    ".",
    l.discountPct ? ` That's about ${Math.round(l.discountPct)} percent under the area median.` : "",
    l.availableFrom ? ` Available from ${new Date(`${l.availableFrom}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.` : "",
    " The link is in the chat. Good ones go fast!",
  ];
  return parts.join("");
}

async function tts(text: string, format: "opus_48000_64" | "mp3_44100_64"): Promise<Uint8Array<ArrayBuffer>> {
  const voice = process.env.ELEVENLABS_VOICE_ID || "JBFqnCBsd6RMkjVDRZzb";
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=${format}`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL_ID || "eleven_flash_v2_5" }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS failed: ${res.status} ${await res.text()}`);
  return new Uint8Array(await res.arrayBuffer());
}

const isOgg = (b: Uint8Array) => b.length > 4 && String.fromCharCode(...b.slice(0, 4)) === "OggS";

/** Sends one voice note. Telegram only shows a voice bubble for OGG/Opus; otherwise MP3 as audio. */
export async function sendVoiceNote(text: string, caption: string): Promise<"voice" | "audio"> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId || !process.env.ELEVENLABS_API_KEY) throw new Error("voice notes need TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID and ELEVENLABS_API_KEY");
  let audio = await tts(text, "opus_48000_64");
  const kind = isOgg(audio) ? "voice" : "audio";
  if (kind === "audio") audio = await tts(text, "mp3_44100_64");
  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("caption", caption.slice(0, 1000));
  form.set(kind, new Blob([audio], { type: kind === "voice" ? "audio/ogg" : "audio/mpeg" }), kind === "voice" ? "deal.ogg" : "deal.mp3");
  const res = await fetch(`https://api.telegram.org/bot${token}/send${kind === "voice" ? "Voice" : "Audio"}`, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Telegram send${kind} failed: ${res.status} ${await res.text()}`);
  return kind;
}

/** Voice notes for jackpot deals, capped per Copenhagen day. Errors are logged, never thrown. */
export async function voiceAlerts(deals: Listing[], prefs: Preferences) {
  let sent = 0;
  for (const l of deals.filter((d) => isJackpot(d, prefs))) {
    // shortcut: setOnce slots as a counter (store has no INCR); fine at 3/day.
    let slot = false;
    for (let i = 1; i <= MAX_PER_DAY && !slot; i++) slot = await store.setOnce(KEYS.voice(copenhagenDay(), i), l.id, 60 * 60 * 48);
    if (!slot) break;
    try {
      await sendVoiceNote(voiceScript(l), `🚨 ${l.titleEn || l.title}${l.url ? `\n${l.url}` : ""}`);
      sent++;
    } catch (err) {
      console.error("[boligvagt] voice alert failed", l.id, err);
    }
  }
  return sent;
}
