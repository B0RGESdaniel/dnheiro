import { describe, expect, it } from "vitest";
import { stalePendingIds, syncWindowStart } from "./reconcile";

describe("stalePendingIds", () => {
  const stored = [
    { id: "1", externalId: "pluggy:a", date: "2026-11-05" },
    { id: "2", externalId: "pluggy:b", date: "2026-11-10" },
    { id: "3", externalId: "pluggy:old", date: "2026-09-01" },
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
