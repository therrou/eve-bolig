// Sends one sample voice note to your Telegram chat (fictional listing).
// Run: npx tsx --env-file=.env.local scripts/voice-test.mts
import { sendVoiceNote, voiceScript } from "../agent/lib/voice";

const sample = { id: "test", title: "Sample: 3-room apartment in Nørrebro", rooms: 3, area: "Nørrebro", sizeM2: 72, rentDkk: 9800, discountPct: 31, availableFrom: "2027-03-01" } as any;
console.log("sent as", await sendVoiceNote(voiceScript(sample), "🧪 Boligvagt voice-note test (fictional listing)"));
