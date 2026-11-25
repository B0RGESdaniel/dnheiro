import { describe, expect, it } from "vitest";
import { upcomingCycles } from "./cycles";

describe("upcomingCycles", () => {
  it("starts at the open cycle and stops at the horizon", () => {
    const card = { closingDay: 3, dueDay: 10, expectedClose: "2026-12-03" };
    expect(upcomingCycles(card, "2026-11-24", "2027-02-10")).toEqual([
      { close: "2026-12-03", due: "2026-12-10" },
      { close: "2027-01-03", due: "2027-01-10" },
      { close: "2027-02-03", due: "2027-02-10" },
    ]);
  });

  it("pays next month when the due day comes before the closing day", () => {
    const card = { closingDay: 28, dueDay: 5, expectedClose: null };
    expect(upcomingCycles(card, "2026-11-28", "2027-01-05")).toEqual([
      { close: "2026-11-28", due: "2026-12-05" },
      { close: "2026-12-28", due: "2027-01-05" },
    ]);
  });

  it("clamps closing days past the month's end", () => {
    const card = { closingDay: 31, dueDay: 8, expectedClose: "2027-01-31" };
    expect(upcomingCycles(card, "2027-01-20", "2027-04-08").map((c) => c.close)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
    ]);
  });
});
