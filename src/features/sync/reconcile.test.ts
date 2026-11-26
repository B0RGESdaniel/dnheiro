import { describe, expect, it } from "vitest";
import { pairPostedWithPending, stalePendingIds, syncWindowStart, type StoredPending } from "./reconcile";

describe("stalePendingIds", () => {
  const row = { amount: -100, normalizedDescription: "X" };
  const stored = [
    { id: "1", externalId: "pluggy:a", date: "2026-11-05", ...row },
    { id: "2", externalId: "pluggy:b", date: "2026-11-10", ...row },
    { id: "3", externalId: "pluggy:old", date: "2026-09-01", ...row },
  ];

  it("removes pending rows the provider stopped returning", () => {
    expect(stalePendingIds(stored, new Set(["pluggy:a"]), "2026-10-01")).toEqual(["2"]);
  });

  it("keeps everything still returned", () => {
    expect(stalePendingIds(stored, new Set(["pluggy:a", "pluggy:b"]), "2026-10-01")).toEqual([]);
  });

  it("leaves rows outside the fetched window alone", () => {
    expect(stalePendingIds(stored, new Set(), "2026-10-01")).toEqual(["1", "2"]);
  });
});

describe("syncWindowStart", () => {
  const base = { firstSyncFrom: "2025-11-24", overlapDays: 30 };

  it("fetches the full history on the first sync", () => {
    expect(syncWindowStart({ ...base, lastSynced: null, oldestPending: null })).toBe("2025-11-24");
  });

  it("overlaps the last synced date", () => {
    expect(syncWindowStart({ ...base, lastSynced: "2026-11-22", oldestPending: null })).toBe("2026-10-23");
  });

  it("reaches back to the oldest pending row", () => {
    expect(syncWindowStart({ ...base, lastSynced: "2026-11-22", oldestPending: "2026-10-01" })).toBe("2026-10-01");
    expect(syncWindowStart({ ...base, lastSynced: "2026-11-22", oldestPending: "2026-11-04" })).toBe("2026-10-23");
  });
});

describe("pairPostedWithPending", () => {
  const pending = (id: string, date: string, amount: number, normalizedDescription: string): StoredPending => ({
    id,
    externalId: `pluggy:p${id}`,
    date,
    amount,
    normalizedDescription,
  });
  const posted = (id: string, date: string, amount: number, normalizedDescription: string) => ({
    externalId: `pluggy:${id}`,
    date,
    amount,
    normalizedDescription,
  });

  it("pairs a purchase the bank posted under a new id and description", () => {
    expect(
      pairPostedWithPending(
        [pending("1", "2026-11-20", -3494, "UBER UBER * PENDING SAO PAULO BRA")],
        [posted("x", "2026-11-21", -3494, "UBER UBER *TRIP HELP.U SAO PAULO BRA")],
      ),
    ).toEqual([{ pendingId: "1", externalId: "pluggy:x" }]);
  });

  it("pairs when one description contains the other", () => {
    expect(
      pairPostedWithPending([pending("1", "2026-11-10", -4090, "PG *CIENA")], [posted("x", "2026-11-10", -4090, "PG *CIENA COMERCIO DE")]),
    ).toHaveLength(1);
  });

  it("requires the same amount, a close date and a similar description", () => {
    const stale = [pending("1", "2026-11-10", -4755, "RAIA277 NITEROI BRA")];
    expect(pairPostedWithPending(stale, [posted("x", "2026-11-10", -4756, "RAIA277 NITEROI BRA")])).toEqual([]);
    expect(pairPostedWithPending(stale, [posted("x", "2026-11-14", -4755, "RAIA277 NITEROI BRA")])).toEqual([]);
    expect(pairPostedWithPending(stale, [posted("x", "2026-11-07", -4755, "RAIA277 NITEROI BRA")])).toHaveLength(1);
    expect(pairPostedWithPending(stale, [posted("x", "2026-11-10", -4755, "DROGASIL NITEROI BRA")])).toEqual([]);
  });

  it("leaves ambiguous cases alone", () => {
    const twoPending = [pending("1", "2026-11-08", -1990, "APPLE.COM/BILL"), pending("2", "2026-11-09", -1990, "APPLE.COM/BILL")];
    expect(pairPostedWithPending(twoPending, [posted("x", "2026-11-09", -1990, "APPLE.COM/BILL")])).toEqual([]);
    const twoPosted = [posted("x", "2026-11-08", -1990, "APPLE.COM/BILL"), posted("y", "2026-11-09", -1990, "APPLE.COM/BILL")];
    expect(pairPostedWithPending([pending("1", "2026-11-08", -1990, "APPLE.COM/BILL")], twoPosted)).toEqual([]);
  });
});
