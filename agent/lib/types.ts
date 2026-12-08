import { z } from "zod";

/** One rental listing, as extracted from an alert email or sent as JSON. */
export const ListingInput = z.object({
  title: z.string().describe("Short title, e.g. '3-room apartment in Nørrebro'"),
  titleEn: z.string().nullable().describe("The title in English (translate Danish; copy it if already English)"),
  url: z.string().nullable().describe("Link to the listing, if present"),
  source: z.string().nullable().describe("Portal or sender, e.g. 'BoligPortal'"),
  address: z.string().nullable(),
  area: z.string().nullable().describe("City district or town, e.g. 'Nørrebro', 'Aarhus C'"),
  postcode: z.string().nullable().describe("4-digit Danish postcode"),
  rentDkk: z.number().nullable().describe("Monthly rent in DKK, excluding utilities (aconto)"),
  utilitiesDkk: z.number().nullable().describe("Monthly aconto for heating/water etc., if stated"),
  sizeM2: z.number().nullable(),
  rooms: z.number().nullable(),
  depositDkk: z.number().nullable(),
  prepaidRentDkk: z.number().nullable(),
  availableFrom: z.string().nullable().describe("ISO date (YYYY-MM-DD) or null"),
  rentalPeriod: z.enum(["unlimited", "limited", "unknown"]),
  furnished: z.boolean().nullable(),
  petsAllowed: z.boolean().nullable(),
  description: z.string().nullable().describe("Listing text, max ~800 characters"),
});
export type ListingInput = z.infer<typeof ListingInput>;

/** Lenient shape for JSON imports: only `title` is required; missing fields become null. */
export const ListingImport = ListingInput.partial()
  .extend({ title: z.string().min(1) })
  .transform(
    (r): ListingInput => ({
      titleEn: null,
      url: null,
      source: null,
      address: null,
      area: null,
      postcode: null,
      rentDkk: null,
      utilitiesDkk: null,
      sizeM2: null,
      rooms: null,
      depositDkk: null,
      prepaidRentDkk: null,
      availableFrom: null,
      furnished: null,
      petsAllowed: null,
      description: null,
      ...r,
      rentalPeriod: r.rentalPeriod ?? "unknown",
    }),
  );

export type Assessment = {
  summary: string;
  redFlags: string[];
  verdict: "great_deal" | "good_deal" | "fair" | "suspicious";
};

export type Listing = ListingInput & {
  id: string;
  firstSeenAt: string; // ISO timestamp
  firstSeenDay: string; // YYYY-MM-DD in Europe/Copenhagen
  score?: number; // 0-100
  rentPerM2?: number | null;
  medianRentPerM2?: number | null;
  medianBasis?: string | null;
  discountPct?: number | null; // positive = cheaper than median
  matchesPreferences?: boolean;
  mismatchReasons?: string[];
  reasons?: string[];
  scamFlags?: string[];
  assessment?: Assessment;
};

export const Preferences = z.object({
  maxRentDkk: z.number().nullable().describe("Max monthly rent excl. utilities"),
  minSizeM2: z.number().nullable(),
  minRooms: z.number().nullable(),
  areas: z.array(z.string()).describe("Districts, towns or postcodes. Empty = anywhere"),
  moveInBy: z.string().nullable().describe("Latest acceptable move-in date, YYYY-MM-DD"),
  requireUnlimitedPeriod: z.boolean(),
  furnished: z.enum(["any", "yes", "no"]),
  needsPets: z.boolean(),
  alertThreshold: z.number().min(0).max(100).describe("Minimum score for an instant alert"),
  referenceRentPerM2: z
    .number()
    .nullable()
    .describe("Fallback DKK/m² used before enough listings have been seen to compute a median"),
  voiceAlerts: z
    .boolean()
    .describe("Opt-in: send an ElevenLabs voice note on Telegram for exceptional deals (max 3/day)"),
});
export type Preferences = z.infer<typeof Preferences>;

export const DEFAULT_PREFERENCES: Preferences = {
  maxRentDkk: null,
  minSizeM2: null,
  minRooms: null,
  areas: [],
  moveInBy: null,
  requireUnlimitedPeriod: false,
  furnished: "any",
  needsPets: false,
  alertThreshold: 70,
  referenceRentPerM2: null,
  voiceAlerts: false,
};

/** An alert email (or JSON batch) waiting to be processed. */
export type InboxItem = {
  id: string;
  receivedAt: string;
  from?: string;
  subject?: string;
  text?: string;
  html?: string;
  listings?: ListingInput[];
  attempts?: number;
};
