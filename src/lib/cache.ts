import "server-only";
import { createHash } from "node:crypto";
import { revalidateTag, updateTag } from "next/cache";
import { cache } from "react";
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
 * Who the cached data belongs to. Every cached read takes it as an argument, so it is part of the
 * key and two identities never share an entry. Hashed: keys are stored in plain text.
 */
export const requireOwner = cache(async (): Promise<string> => {
  const session = await requireSession();
  return createHash("sha256").update(session.user!.email!.toLowerCase()).digest("hex").slice(0, 16);
});

/** After a write in a server action: the next render waits for fresh data (read-your-own-writes). */
export function invalidate(...tags: CacheTag[]): void {
  for (const tag of tags) updateTag(tag);
}

/** After a write outside a server action (sync from a route handler or the cron). */
export function expireTags(...tags: CacheTag[]): void {
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
}
