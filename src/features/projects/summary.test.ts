import { describe, expect, it } from "vitest";
import { summarizeProjects } from "./summary";

describe("summarizeProjects", () => {
  it("adds up months per project, newest month first", () => {
    const result = summarizeProjects([
      { projectId: "a", month: "2026-09", income: 150000, expense: 0, count: 1 },
      { projectId: "a", month: "2026-11", income: 80000, expense: -20000, count: 3 },
      { projectId: "b", month: "2026-10", income: 0, expense: -500000, count: 4 },
    ]);

    expect(result.get("a")).toEqual({
      income: 230000,
      expense: -20000,
      net: 210000,
      count: 4,
      first: "2026-09",
      last: "2026-11",
      months: [
        { month: "2026-11", income: 80000, expense: -20000, net: 60000, count: 3 },
        { month: "2026-09", income: 150000, expense: 0, net: 150000, count: 1 },
      ],
    });
    expect(result.get("b")?.net).toBe(-500000);
  });

  it("leaves out projects without transactions", () => {
    expect(summarizeProjects([]).size).toBe(0);
  });
});
