import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Listing } from "./stats";

// Reads the same keys the agent writes (agent/lib/store.ts): bv:listings hash, bv:notified set.
async function redis<T>(cmd: string[]): Promise<T> {
  const url = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL)!.replace(/\/$/, "");
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  const body = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || body.error) throw new Error(`Redis ${cmd[0]} failed: ${body.error ?? res.status}`);
  return body.result as T;
}

export async function loadData(): Promise<{ listings: Listing[]; notified: Set<string> }> {
  if (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) {
    const [flat, notified] = await Promise.all([
      redis<string[]>(["HGETALL", "bv:listings"]),
      redis<string[]>(["SMEMBERS", "bv:notified"]),
    ]);
    const listings = flat.filter((_, i) => i % 2 === 1).map((v) => JSON.parse(v) as Listing);
    return { listings, notified: new Set(notified) };
  }
  if (process.env.VERCEL) throw new Error("No Redis configured: connect the same Upstash for Redis store as the agent.");
  // Local dev: the agent's file store, written by `npm run dev` / smoke runs in the repo root.
  try {
    const db = JSON.parse(await fs.readFile(path.join(process.cwd(), "..", ".data", "store.json"), "utf8"));
    const listings = Object.values(db.hashes?.["bv:listings"] ?? {}).map((v) => JSON.parse(v as string) as Listing);
    return { listings, notified: new Set(db.sets?.["bv:notified"] ?? []) };
  } catch {
    return { listings: [], notified: new Set() };
  }
}
