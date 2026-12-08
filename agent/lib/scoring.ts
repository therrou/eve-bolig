import type { Listing, Preferences } from "./types";
import { median } from "./util";

const COMPARABLE_DAYS = 60;
const MIN_COMPARABLES = 5;

// Danish rent law caps both deposit and prepaid rent at 3 months' rent.
const MAX_MONTHS_DEPOSIT = 3;
const MAX_MONTHS_PREPAID = 3;

const SCAM_PATTERNS: [RegExp, string][] = [
  [/western union|moneygram|bitcoin|crypto|gift ?card/i, "Asks for an untraceable payment method"],
  [/\b(i udlandet|abroad|out of the country|working overseas|missionary)\b/i, "Landlord says they are abroad"],
  [/(nøgle|keys?)\b.{0,40}\b(post|mail|courier|sendes|shipped)/i, "Offers to send the keys by post"],
  [/airbnb.{0,40}(betal|pay|payment)|(betal|pay).{0,40}airbnb/i, "Wants payment through a fake Airbnb/booking flow"],
  [/(ingen|no)\s+(fremvisning|viewing)|can(no|')t show/i, "No viewing possible"],
  [/(depositum|deposit).{0,60}(før|before).{0,30}(fremvisning|viewing|se\b|see\b)/i, "Wants the deposit before a viewing"],
  [/whatsapp only|kun whatsapp|contact me on whatsapp/i, "Pushes contact off-platform"],
];

function norm(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().normalize("NFC").trim();
}

export function rentPerM2(l: Listing): number | null {
  return l.rentDkk && l.sizeM2 && l.sizeM2 > 5 ? l.rentDkk / l.sizeM2 : null;
}

function sameArea(a: Listing, b: Listing): boolean {
  if (a.postcode && b.postcode) return a.postcode === b.postcode;
  return !!a.area && norm(a.area) === norm(b.area);
}

export function checkPreferences(l: Listing, p: Preferences): string[] {
  const misses: string[] = [];
  if (p.maxRentDkk != null && l.rentDkk != null && l.rentDkk > p.maxRentDkk) misses.push("over budget");
  if (p.minSizeM2 != null && l.sizeM2 != null && l.sizeM2 < p.minSizeM2) misses.push("too small");
  if (p.minRooms != null && l.rooms != null && l.rooms < p.minRooms) misses.push("too few rooms");
  if (p.areas.length > 0) {
    const hay = norm([l.area, l.postcode, l.address, l.title].join(" "));
    if (!p.areas.some((a) => hay.includes(norm(a)))) misses.push("outside your areas");
  }
  if (p.moveInBy && l.availableFrom && l.availableFrom > p.moveInBy) misses.push("available too late");
  if (p.requireUnlimitedPeriod && l.rentalPeriod === "limited") misses.push("time-limited lease");
  if (p.furnished === "yes" && l.furnished === false) misses.push("not furnished");
  if (p.furnished === "no" && l.furnished === true) misses.push("furnished");
  if (p.needsPets && l.petsAllowed === false) misses.push("no pets");
  return misses;
}

/** Scores one listing against the market seen so far and the user's preferences. */
export function scoreListing(l: Listing, all: Listing[], p: Preferences): Listing {
  const now = Date.now();
  const ppm = rentPerM2(l);
  const recent = all.filter(
    (o) =>
      o.id !== l.id &&
      rentPerM2(o) != null &&
      now - Date.parse(o.firstSeenAt) < COMPARABLE_DAYS * 86_400_000,
  );

  let med: number | null = null;
  let basis: string | null = null;
  const areaComps = recent.filter((o) => sameArea(o, l)).map((o) => rentPerM2(o)!);
  if (areaComps.length >= MIN_COMPARABLES) {
    med = median(areaComps);
    basis = `median of ${areaComps.length} listings in ${l.postcode ?? l.area} (last ${COMPARABLE_DAYS} days)`;
  } else if (recent.length >= MIN_COMPARABLES) {
    med = median(recent.map((o) => rentPerM2(o)!));
    basis = `median of all ${recent.length} listings seen (not enough in this area yet)`;
  } else if (p.referenceRentPerM2) {
    med = p.referenceRentPerM2;
    basis = "your reference rent per m²";
  }

  const reasons: string[] = [];
  const scamFlags: string[] = [];
  let score = 50;
  let discount: number | null = null;

  if (ppm != null && med != null) {
    discount = (med - ppm) / med;
    // Cap the bonus: beyond ~40% below market, cheaper is a warning sign, not a better deal.
    score += Math.min(discount, 0.4) * 150;
    const pct = Math.round(Math.abs(discount) * 100);
    reasons.push(
      discount >= 0
        ? `${pct}% cheaper per m² than the ${basis}`
        : `${pct}% more expensive per m² than the ${basis}`,
    );
    if (discount > 0.45) scamFlags.push("Price is far below the market, which is common in rental scams");
  } else {
    reasons.push("Not enough market data yet to judge the price");
  }

  if (l.rentalPeriod === "unlimited") {
    score += 5;
    reasons.push("Unlimited lease");
  } else if (l.rentalPeriod === "limited") {
    score -= 5;
    reasons.push("Time-limited lease");
  }

  if (l.rentDkk) {
    if (l.depositDkk && l.depositDkk > l.rentDkk * MAX_MONTHS_DEPOSIT + 1)
      scamFlags.push("Deposit is above the legal maximum of 3 months' rent");
    if (l.prepaidRentDkk && l.prepaidRentDkk > l.rentDkk * MAX_MONTHS_PREPAID + 1)
      scamFlags.push("Prepaid rent is above the legal maximum of 3 months' rent");
  }

  const text = [l.title, l.description].join("\n");
  for (const [re, flag] of SCAM_PATTERNS) if (re.test(text)) scamFlags.push(flag);

  score -= scamFlags.length * 20;
  if (scamFlags.length >= 2) score = Math.min(score, 20);
  const mismatchReasons = checkPreferences(l, p);

  return {
    ...l,
    score: Math.max(0, Math.min(100, Math.round(score))),
    rentPerM2: ppm == null ? null : Math.round(ppm),
    medianRentPerM2: med == null ? null : Math.round(med),
    medianBasis: basis,
    discountPct: discount == null ? null : Math.round(discount * 100),
    matchesPreferences: mismatchReasons.length === 0,
    mismatchReasons,
    reasons,
    scamFlags,
  };
}
