import { Redis as UpstashRedis } from "@upstash/redis";
import IORedis from "ioredis";

// ---------------------------------------------------------------------------
// Redis client — thin wrapper that works both locally (TCP) and on Vercel
// (Upstash REST). The rest of the app imports `cache` helpers from here and
// never touches the raw client.
// ---------------------------------------------------------------------------

// --- raw client setup -------------------------------------------------------

const isUpstash = !!(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

// Upstash REST client (production / Vercel)
const upstash = isUpstash
  ? new UpstashRedis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })
  : null;

// ioredis TCP client (local Docker dev)
// Lazy-init so we don't connect when Upstash is available.
let _io: IORedis | null = null;
function getIO(): IORedis {
  if (!_io) {
    _io = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: 2,
      lazyConnect: true,
    });
    _io.on("error", (err) => console.warn("[redis] local connection error:", err.message));
  }
  return _io;
}

// --- unified get / set / del ------------------------------------------------
// These talk to whichever client is active. Values are JSON-serialized.

async function rawGet(key: string): Promise<string | null> {
  if (upstash) {
    return upstash.get<string>(key);
  }
  return getIO().get(key);
}

async function rawSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  if (upstash) {
    await upstash.set(key, value, { ex: ttlSeconds });
    return;
  }
  await getIO().set(key, value, "EX", ttlSeconds);
}

async function rawDel(key: string): Promise<void> {
  if (upstash) {
    await upstash.del(key);
    return;
  }
  await getIO().del(key);
}

// --- public cache helpers ---------------------------------------------------
// These are the functions your API routes will import.

/**
 * Cache-aside: try Redis first, on miss call `fetcher()`, store the result,
 * and return it. If Redis is down, silently falls through to the fetcher.
 */
export async function cacheGet<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>
): Promise<T> {
  try {
    const cached = await rawGet(key);
    if (cached !== null) {
      const parsed = JSON.parse(cached) as T;
      // Skip previously cached null/undefined values — treat as cache miss
      if (parsed != null) return parsed;
    }
  } catch (err) {
    console.warn("[redis] cache read failed, falling through:", (err as Error).message);
  }

  // Cache miss — call the real source
  const fresh = await fetcher();

  // Don't cache null/undefined — a failed lookup should be retried next time
  if (fresh != null) {
    rawSet(key, JSON.stringify(fresh), ttlSeconds).catch((err) =>
      console.warn("[redis] cache write failed:", (err as Error).message)
    );
  }

  return fresh;
}

/**
 * Manually invalidate a cache key (e.g., after a write).
 */
export async function cacheInvalidate(key: string): Promise<void> {
  try {
    await rawDel(key);
  } catch (err) {
    console.warn("[redis] cache invalidate failed:", (err as Error).message);
  }
}

/**
 * Invalidate multiple cache keys in parallel (fire-and-forget).
 */
export async function cacheInvalidateMany(...keys: string[]): Promise<void> {
  await Promise.all(keys.map((k) => cacheInvalidate(k)));
}

// --- atomic counters --------------------------------------------------------
// INCR/DECR with auto-expire. Used for fast count tracking (likes, comments,
// reposts). The counter starts at 0 if the key doesn't exist — callers that
// need absolute values should initialize with counterSet first.

async function rawIncr(key: string): Promise<number> {
  if (upstash) return upstash.incr(key);
  return getIO().incr(key);
}

async function rawDecr(key: string): Promise<number> {
  if (upstash) return upstash.decr(key);
  return getIO().decr(key);
}

async function rawExpire(key: string, ttlSeconds: number): Promise<void> {
  if (upstash) {
    await upstash.expire(key, ttlSeconds);
    return;
  }
  await getIO().expire(key, ttlSeconds);
}

export async function counterIncr(key: string, ttlSeconds = TTL.COUNTER): Promise<void> {
  try {
    await rawIncr(key);
    rawExpire(key, ttlSeconds).catch(() => {});
  } catch (err) {
    console.warn("[redis] counter incr failed:", (err as Error).message);
  }
}

export async function counterDecr(key: string, ttlSeconds = TTL.COUNTER): Promise<void> {
  try {
    await rawDecr(key);
    rawExpire(key, ttlSeconds).catch(() => {});
  } catch (err) {
    console.warn("[redis] counter decr failed:", (err as Error).message);
  }
}

// --- TTL constants (seconds) ------------------------------------------------
// Centralized so every call site uses consistent durations.

export const TTL = {
  SEARCH_RESULTS: 10 * 60,     // 10 minutes — searches go stale slowly
  STREAM_URL: 2 * 60 * 60,     // 2 hours — SoundCloud URLs last ~4h, be safe
  SONG_METADATA: 24 * 60 * 60, // 24 hours — title/artist/art rarely change
  FEED: 60,                     // 1 minute — feeds need to feel fresh
  COUNTER: 5 * 60,              // 5 minutes — interaction counters
  UNREAD: 30,                   // 30 seconds — unread notification count
} as const;
