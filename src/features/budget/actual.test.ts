import { describe, expect, it } from "vitest";
import { actualByGroup, rowsByGroup } from "./actual";

const groupOf = (id: string | null) => (id === "food" || id === "car" ? "essential" : "lifestyle");

describe("actualByGroup", () => {
  it("adds each spending category's net to its own group, leaving out the income side", () => {
    const nets = new Map([
      ["food", -50000],
      ["car", -20000],
      ["uber", -15000],
      ["salary", 400000],
    ]);
    expect(actualByGroup({ fixedPosted: 90000, nets, groupOf })).toEqual({ fixed: 90000, essential: 70000, lifestyle: 15000 });
  });
});

describe("rowsByGroup", () => {
  const cap = (categoryId: string, group: "essential" | "lifestyle", actual: number) => ({
    categoryId,
    name: categoryId,
    color: "#000",
    group,
    progress: { actual },
  });

  it("lists every cap, then uncapped categories that spent, biggest first", () => {
    const rows = rowsByGroup({
      caps: [cap("food", "essential", 0), cap("fun", "lifestyle", 25000)],
      uncapped: [
        { id: "car", name: "car", color: "#111", group: "essential", average: 30000 },
        { id: "uber", name: "uber", color: "#222", group: "lifestyle", average: 10000 },
        { id: "gifts", name: "gifts", color: "#333", group: "lifestyle", average: 5000 },
        { id: "salary", name: "salary", color: "#444", group: "lifestyle", average: 0 },
      ],
      nets: new Map([
        ["car", -20000],
        ["uber", -5000],
        ["gifts", -9000],
        ["salary", 400000],
      ]),
    });
    expect(rows.essential.map((r) => [r.categoryId, r.actual, r.cap !== null])).toEqual([
      ["food", 0, true],
      ["car", 20000, false],
    ]);
    expect(rows.lifestyle.map((r) => r.categoryId)).toEqual(["fun", "gifts", "uber"]);
  });
});
