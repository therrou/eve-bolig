/**
 * Tiny key-value store used across schedule runs.
 *
 * - In production: Upstash Redis over its REST API (add "Upstash for Redis" from
 *   the Vercel Marketplace; it sets KV_REST_API_URL / KV_REST_API_TOKEN or
 *   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).
 * - Locally without Redis: a JSON file in .data/store.json.
 *
 * eve's defineState is per session, so data that must survive between
 * schedule runs lives here instead.
 */
import { promises as fs } from "node:fs";
import path from "node:path";

type Cmd = (string | number)[];

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function redis<T = unknown>(cmd: Cmd): Promise<T> {
  const cfg = redisConfig()!;
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
    body: JSON.stringify(cmd.map(String)),
  });
  const body = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || body.error) throw new Error(`Redis ${cmd[0]} failed: ${body.error ?? res.status}`);
  return body.result as T;
}

// ---------- local file fallback ----------

type FileDb = {
  strings: Record<string, string>;
  hashes: Record<string, Record<string, string>>;
  sets: Record<string, string[]>;
  lists: Record<string, string[]>;
};

const FILE = path.join(process.cwd(), ".data", "store.json");
let fileQueue: Promise<unknown> = Promise.resolve();

async function withFile<T>(fn: (db: FileDb) => T): Promise<T> {
  if (process.env.VERCEL) {
    throw new Error(
      "No Redis configured. Add Upstash for Redis from the Vercel Marketplace (sets KV_REST_API_URL / KV_REST_API_TOKEN).",
    );
  }
  const run = fileQueue.then(async () => {
    let db: FileDb;
    try {
      db = JSON.parse(await fs.readFile(FILE, "utf8"));
    } catch {
      db = { strings: {}, hashes: {}, sets: {}, lists: {} };
    }
    const out = fn(db);
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(db, null, 2));
    return out;
  });
  fileQueue = run.catch(() => undefined);
  return run;
}

// ---------- public API ----------

export const store = {
  async get(key: string): Promise<string | null> {
    if (redisConfig()) return redis<string | null>(["GET", key]);
    return withFile((db) => db.strings[key] ?? null);
  },
  async set(key: string, value: string): Promise<void> {
    if (redisConfig()) return void (await redis(["SET", key, value]));
    await withFile((db) => void (db.strings[key] = value));
  },
  /** Sets the key only if it doesn't exist. Returns true when it was set. */
  async setOnce(key: string, value: string, ttlSeconds = 60 * 60 * 24 * 30): Promise<boolean> {
    if (redisConfig()) return (await redis(["SET", key, value, "NX", "EX", ttlSeconds])) === "OK";
    return withFile((db) => {
      if (key in db.strings) return false;
      db.strings[key] = value;
      return true;
    });
  },
  async del(key: string): Promise<void> {
    if (redisConfig()) return void (await redis(["DEL", key]));
    await withFile((db) => {
      delete db.strings[key];
      delete db.hashes[key];
      delete db.sets[key];
      delete db.lists[key];
    });
  },
  async hset(key: string, field: string, value: string): Promise<void> {
    if (redisConfig()) return void (await redis(["HSET", key, field, value]));
    await withFile((db) => void ((db.hashes[key] ??= {})[field] = value));
  },
  async hget(key: string, field: string): Promise<string | null> {
    if (redisConfig()) return redis<string | null>(["HGET", key, field]);
    return withFile((db) => db.hashes[key]?.[field] ?? null);
  },
  async hexists(key: string, field: string): Promise<boolean> {
    if (redisConfig()) return (await redis<number>(["HEXISTS", key, field])) === 1;
    return withFile((db) => field in (db.hashes[key] ?? {}));
  },
  async hvals(key: string): Promise<string[]> {
    if (redisConfig()) return redis<string[]>(["HVALS", key]);
    return withFile((db) => Object.values(db.hashes[key] ?? {}));
  },
  async sadd(key: string, member: string): Promise<boolean> {
    if (redisConfig()) return (await redis<number>(["SADD", key, member])) === 1;
    return withFile((db) => {
      const s = (db.sets[key] ??= []);
      if (s.includes(member)) return false;
      s.push(member);
      return true;
    });
  },
  async sismember(key: string, member: string): Promise<boolean> {
    if (redisConfig()) return (await redis<number>(["SISMEMBER", key, member])) === 1;
    return withFile((db) => (db.sets[key] ?? []).includes(member));
  },
  async smembers(key: string): Promise<string[]> {
    if (redisConfig()) return redis<string[]>(["SMEMBERS", key]);
    return withFile((db) => [...(db.sets[key] ?? [])]);
  },
  async rpush(key: string, value: string): Promise<void> {
    if (redisConfig()) return void (await redis(["RPUSH", key, value]));
    await withFile((db) => void (db.lists[key] ??= []).push(value));
  },
  /** Removes and returns up to `count` items from the head of a list. */
  async lpop(key: string, count: number): Promise<string[]> {
    if (redisConfig()) return (await redis<string[] | null>(["LPOP", key, count])) ?? [];
    return withFile((db) => (db.lists[key] ?? []).splice(0, count));
  },
};

export const KEYS = {
  inbox: "bv:inbox",
  listings: "bv:listings",
  day: (date: string) => `bv:day:${date}`,
  notified: "bv:notified",
  prefs: "bv:prefs",
  digestSent: (date: string) => `bv:digest:${date}`,
  voice: (date: string, n: number) => `bv:voice:${date}:${n}`,
  lock: "bv:lock:pipeline",
};
