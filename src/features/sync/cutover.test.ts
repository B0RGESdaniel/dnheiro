import { describe, expect, it } from "vitest";
import { splitByCutover } from "./cutover";

const rows = [{ date: "2026-10-30" }, { date: "2026-10-31" }, { date: "2026-11-01" }];

describe("splitByCutover", () => {
  it("keeps everything without a cutover", () => {
    expect(splitByCutover(rows, null)).toEqual({ kept: rows, skipped: 0 });
  });

  it("drops rows on or before the cutover day", () => {
    expect(splitByCutover(rows, "2026-10-31")).toEqual({ kept: [{ date: "2026-11-01" }], skipped: 2 });
  });
});
