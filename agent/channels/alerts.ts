import { defineChannel, POST } from "eve/channels";
import { notifyDeals, telegramChatId } from "../lib/notify";
import { enqueue, processInbox } from "../lib/pipeline";
import { ListingImport } from "../lib/types";
import telegram from "./telegram";

/**
 * Inbound routes for listing alerts.
 *
 *   POST /eve/v1/alerts/email     ← inbound-email webhook (one saved-search alert email)
 *   POST /eve/v1/alerts/listings  ← JSON listings, for testing or other official feeds
 *
 * Protect both with BOLIGVAGT_INBOUND_SECRET, sent as the `x-boligvagt-secret`
 * header, a `?secret=` query parameter, or the password of a basic-auth URL.
 *
 * With BOLIGVAGT_INSTANT unset or "true", each request is processed right away
 * and new deals are pushed to Telegram and email within seconds. The
 * check-listings schedule sweeps up anything left over.
 */

const ALERTS_AUTH = {
  authenticator: "boligvagt-alerts",
  principalType: "service",
  principalId: "listing-checker",
  attributes: {},
} as const;

function authorized(req: Request): boolean {
  const secret = process.env.BOLIGVAGT_INBOUND_SECRET;
  if (!secret) return !process.env.VERCEL; // open only in local development
  const url = new URL(req.url);
  const basic = req.headers.get("authorization")?.match(/^Basic (.+)$/i)?.[1];
  const basicPassword = basic ? Buffer.from(basic, "base64").toString().split(":").slice(1).join(":") : null;
  return [req.headers.get("x-boligvagt-secret"), url.searchParams.get("secret"), basicPassword].includes(secret);
}

/** Resend's email.received webhook carries only metadata; the body is fetched from its API. */
async function fetchResendEmail(emailId: string): Promise<Record<string, unknown>> {
  const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}` },
  });
  if (!res.ok) throw new Error(`Resend receiving get failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, unknown>;
}

/** Accepts Resend email.received webhooks, generic JSON, Postmark, Mailgun/SendGrid form posts and Cloudflare Email Worker JSON. */
async function readEmail(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  let f: Record<string, unknown>;
  if (type.includes("json")) {
    f = (await req.json()) as Record<string, unknown>;
    const data = f.data as { email_id?: string } | undefined;
    if (f.type === "email.received" && data?.email_id) f = await fetchResendEmail(data.email_id);
  } else {
    f = Object.fromEntries((await req.formData()).entries());
  }
  const pick = (...keys: string[]) => {
    for (const k of keys) if (typeof f[k] === "string" && f[k]) return f[k] as string;
    return undefined;
  };
  return {
    from: pick("from", "From", "sender"),
    subject: pick("subject", "Subject"),
    text: pick("text", "TextBody", "body-plain", "plain"),
    html: pick("html", "HtmlBody", "body-html"),
  };
}

type RouteCtx = Parameters<Parameters<typeof POST>[1]>[1];

function processSoon(ctx: RouteCtx) {
  if (process.env.BOLIGVAGT_INSTANT === "false") return;
  ctx.waitUntil(
    (async () => {
      const { deals } = await processInbox();
      const chatId = telegramChatId();
      await notifyDeals(
        deals,
        chatId ? (prompt) => ctx.to(telegram, { chatId }).send(prompt, { auth: ALERTS_AUTH }) : null,
      );
    })().catch((err) => console.error("[boligvagt] instant processing failed", err)),
  );
}

export default defineChannel({
  routes: [
    POST("/eve/v1/alerts/email", async (req, ctx) => {
      if (!authorized(req)) return new Response("unauthorized", { status: 401 });
      let email;
      try {
        email = await readEmail(req);
      } catch (err) {
        console.error("[boligvagt] reading inbound email failed", err);
        return Response.json({ ok: false, error: "could not read email" }, { status: 502 }); // provider retries
      }
      if (!email.text && !email.html) return Response.json({ ok: false, error: "empty email" }, { status: 400 });
      const item = await enqueue(email);
      processSoon(ctx);
      return Response.json({ ok: true, queued: item.id }, { status: 202 });
    }),

    POST("/eve/v1/alerts/listings", async (req, ctx) => {
      if (!authorized(req)) return new Response("unauthorized", { status: 401 });
      const body = (await req.json()) as { listings?: unknown[] } | unknown[];
      const raw = Array.isArray(body) ? body : (body.listings ?? [body]);
      const parsed = raw.map((r) => ListingImport.safeParse(r));
      const bad = parsed.findIndex((p) => !p.success);
      if (bad >= 0) {
        return Response.json({ ok: false, index: bad, error: parsed[bad]!.error!.issues }, { status: 400 });
      }
      const item = await enqueue({ subject: "JSON import", listings: parsed.map((p) => p.data!) });
      processSoon(ctx);
      return Response.json({ ok: true, queued: item.id, count: raw.length }, { status: 202 });
    }),
  ],
});
