import { createHash, timingSafeEqual } from "node:crypto";

/** Checks `Authorization: Bearer <secret>` in constant time (hashes equalize lengths). */
export function hasBearerToken(authorization: string | null, secret: string): boolean {
  const match = /^Bearer (.+)$/.exec(authorization ?? "");
  if (!match?.[1] || !secret) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(match[1]), digest(secret));
}
