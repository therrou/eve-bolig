import type { Listing } from "./types";
import { dkk } from "./util";

/**
 * Sends an email through Resend's REST API (https://resend.com).
 * Needs RESEND_API_KEY, BOLIGVAGT_EMAIL_FROM and BOLIGVAGT_EMAIL_TO.
 * Returns false (and logs) when email isn't configured.
 */
export async function sendEmail(opts: {
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.BOLIGVAGT_EMAIL_FROM;
  const to = process.env.BOLIGVAGT_EMAIL_TO;
  if (!key || !from || !to) {
    console.warn("[boligvagt] Email not configured; skipping:", opts.subject);
    return false;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      // Resend dedupes retries with the same key for 24 hours.
      "idempotency-key": opts.idempotencyKey.slice(0, 256),
    },
    body: JSON.stringify({
      from,
      to: to.split(",").map((s) => s.trim()),
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    }),
  });
  if (!res.ok) throw new Error(`Resend failed (${res.status}): ${await res.text()}`);
  return true;
}

function esc(s: string | null | undefined): string {
  return (s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function line(l: Listing): string {
  const parts = [
    dkk(l.rentDkk) + "/md",
    l.sizeM2 ? `${l.sizeM2} m²` : null,
    l.rooms ? `${l.rooms} rooms` : null,
    l.area ?? l.postcode,
    l.availableFrom ? `from ${l.availableFrom}` : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

function card(l: Listing, rank?: number): string {
  const flags = [...(l.scamFlags ?? []), ...(l.assessment?.redFlags ?? [])];
  return `
  <div style="border:1px solid #e5e5e5;border-radius:10px;padding:14px 16px;margin:0 0 12px">
    <div style="font-size:12px;color:#666">${rank ? `#${rank} · ` : ""}Score ${l.score ?? "?"}/100${
      l.discountPct != null ? ` · ${l.discountPct >= 0 ? l.discountPct + "% below" : -l.discountPct + "% above"} area median` : ""
    }</div>
    <div style="font-size:16px;font-weight:600;margin:4px 0">${
      l.url ? `<a href="${esc(l.url)}" style="color:#0b57d0;text-decoration:none">${esc(l.titleEn || l.title)}</a>` : esc(l.titleEn || l.title)
    }</div>
    <div style="font-size:14px;color:#333">${esc(line(l))}</div>
    ${l.assessment ? `<p style="font-size:14px;color:#333;margin:8px 0 0">${esc(l.assessment.summary)}</p>` : ""}
    ${
      flags.length
        ? `<p style="font-size:13px;color:#b3261e;margin:8px 0 0">⚠️ ${flags.map(esc).join("<br>⚠️ ")}</p>`
        : ""
    }
  </div>`;
}

function wrap(title: string, intro: string, body: string): string {
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:16px">
  <h2 style="margin:0 0 4px">${esc(title)}</h2>
  <p style="color:#555;margin:0 0 16px">${esc(intro)}</p>
  ${body}
  <p style="font-size:12px;color:#888">Sent by Boligvagt. Reply in Telegram to ask follow-up questions.</p>
  </body></html>`;
}

function textList(ls: Listing[]): string {
  return ls
    .map((l, i) => `${i + 1}. ${l.titleEn || l.title} (score ${l.score})\n   ${line(l)}\n   ${l.url ?? ""}`)
    .join("\n\n");
}

export function dealEmail(deals: Listing[]) {
  const subject =
    deals.length === 1
      ? `🏠 New deal: ${deals[0]!.titleEn || deals[0]!.title} – ${dkk(deals[0]!.rentDkk)}`
      : `🏠 ${deals.length} new housing deals`;
  return {
    subject,
    html: wrap("New deals found", "These new listings match your search and look well priced.", deals.map((d) => card(d)).join("")),
    text: textList(deals),
  };
}

export function digestEmail(date: string, top: Listing[], seen: number, matched: number) {
  return {
    subject: `📋 Boligvagt daily top ${top.length} – ${date}`,
    html: wrap(
      `Today's top ${top.length}`,
      `${seen} new listings today, ${matched} matched your search.`,
      top.map((l, i) => card(l, i + 1)).join("") || "<p>No matching listings today.</p>",
    ),
    text: `${seen} new listings today, ${matched} matched.\n\n${textList(top)}`,
  };
}
