import { z } from "zod";
import { ListingInput, type Assessment, type InboxItem, type Listing } from "./types";
import { linkedListingPages } from "./portal";
import { brief, htmlToText } from "./util";

/** Model for the background pipeline (extraction and deal write-ups). */
const MODEL = process.env.BOLIGVAGT_PIPELINE_MODEL ?? "anthropic/claude-haiku-5.5";

/** Pulls every rental listing out of one alert email. */
export async function extractListings(item: InboxItem): Promise<ListingInput[]> {
  const { generateText, Output } = await import("ai");
  const body = (await linkedListingPages(item)) ?? (item.text?.trim() || htmlToText(item.html ?? "")).slice(0, 20_000);
  if (!body) return [];

  const { output } = await generateText({
    model: MODEL,
    output: Output.object({ schema: z.object({ listings: z.array(ListingInput) }) }),
    system:
      "You extract Danish rental listings from saved-search alert emails (BoligPortal, Lejebolig, DBA, housing associations and similar). " +
      "Instead of the email body you may get the listing pages it linked to, each starting with 'Listing page: <url>'; copy that url as the listing's url. " +
      "Return one entry per distinct listing. Copy numbers exactly; use null when a value is not stated. " +
      "Rent is the monthly rent excluding aconto/utilities. Never invent listings. " +
      "If the email contains no listings (e.g. a newsletter or a confirmation), return an empty list.",
    prompt: `From: ${item.from ?? "?"}\nSubject: ${item.subject ?? "?"}\n\n${body}`,
  });
  return output.listings;
}

/** Writes a short, honest assessment of a candidate deal. */
export async function assessDeal(l: Listing): Promise<Assessment> {
  const { generateText, Output } = await import("ai");
  const { output } = await generateText({
    model: MODEL,
    output: Output.object({
      schema: z.object({
        summary: z.string().describe("2-3 sentences: why this is or isn't a good deal"),
        redFlags: z.array(z.string()).describe("Concrete scam or quality red flags; empty if none"),
        verdict: z.enum(["great_deal", "good_deal", "fair", "suspicious"]),
      }),
    }),
    system:
      "You help a home seeker in Denmark judge rental listings. Always write in English, even when the listing is in Danish. Be concise and concrete. " +
      "Base price judgments only on the numbers given (rent per m² vs. the stated median). " +
      "Common Danish rental scams: landlord abroad, keys sent by post, deposit before viewing, fake Airbnb payment, price far below market. " +
      "Deposit and prepaid rent are each capped at 3 months' rent by Danish law. Mark as suspicious only when there are real red flags.",
    prompt: JSON.stringify({ ...brief(l), description: l.description }, null, 2),
  });
  return output;
}
