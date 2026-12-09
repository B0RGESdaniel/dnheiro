import "server-only";
import { createHash } from "node:crypto";
import { revalidateTag, updateTag } from "next/cache";
import { cache } from "react";
import { todayInSaoPaulo, type IsoDate } from "./dates";
import { requireSession } from "./session";

/**
 * Two coarse tags for everything cached across requests (`"use cache"`):
 * - `setup` is on every cached read, so invalidating it clears them all. Any write to categories,
 *   groups, rules, tags, goals, accounts, recurring items, budget or splits invalidates it.
 * - `finance` is also on every cached read that touches transactions or their links. A write to
 *   transactions, links or rejections alone invalidates only it, keeping the setup lists cached.
 * When in doubt, a write invalidates `setup`.
 */
export const FINANCE = "finance";
export const SETUP = "setup";
export type CacheTag = typeof FINANCE | typeof SETUP;

/** Ceiling for any cached read, in case an invalidation is ever missing. */
export const CACHE_LIFE = "hours";

/**
 * The first argument of every cached read. `owner` keeps two identities from ever sharing an
 * entry (hashed: keys are stored in plain text). `today` (São Paulo) rolls every entry over at
 * midnight, so a read may use the date inside without being invalidated by a write.
 */
export type CacheKey = { owner: string; today: IsoDate };

const cacheKey = cache(async (): Promise<CacheKey> => {
  const session = await requireSession();
  const owner = createHash("sha256").update(session.user!.email!.toLowerCase()).digest("hex").slice(0, 16);
  return { owner, today: todayInSaoPaulo() };
});

/**
 * A read cached across requests: `read` starts with `"use cache"`, its tags and CACHE_LIFE, and
 * takes the CacheKey first; callers pass only the rest. Deduped per request too. The key comes
 * from the session, so a cached read must never call another one: compose them outside.
 */
export function cached<A extends unknown[], R>(read: (key: CacheKey, ...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return cache(async (...args: A) => read(await cacheKey(), ...args));
}

/** After a write in a server action: the next render waits for fresh data (read-your-own-writes). */
export function invalidate(...tags: CacheTag[]): void {
  for (const tag of tags) updateTag(tag);
}

/** After a write outside a server action (sync from a route handler or the cron). */
export function expireTags(...tags: CacheTag[]): void {
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
}
