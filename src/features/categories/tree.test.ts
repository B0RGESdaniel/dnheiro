import { describe, expect, it } from "vitest";
import { labeledTree, parentProblem, rollUp, rootResolver, sortAsTree } from "./tree";

const food = { id: "food", name: "Alimentação", parentId: null };
const grocery = { id: "grocery", name: "Mercado", parentId: "food" };
const meals = { id: "meals", name: "Refeições", parentId: "food" };
const transport = { id: "transport", name: "Transporte", parentId: null };
const fuel = { id: "fuel", name: "Combustível", parentId: "transport" };
const leisure = { id: "leisure", name: "Lazer", parentId: null };
const all = [transport, meals, leisure, fuel, grocery, food];

describe("sortAsTree", () => {
  it("lists each top-level category by name followed by its subcategories", () => {
    expect(sortAsTree(all).map((c) => c.id)).toEqual(["food", "grocery", "meals", "leisure", "transport", "fuel"]);
  });

  it("keeps a subcategory whose parent is missing, as top-level", () => {
    expect(sortAsTree([fuel, leisure]).map((c) => c.id)).toEqual(["fuel", "leisure"]);
  });
});

describe("labeledTree", () => {
  it("prefixes subcategories with their parent", () => {
    expect(labeledTree(all).map((c) => c.name)).toEqual([
      "Alimentação",
      "Alimentação › Mercado",
      "Alimentação › Refeições",
      "Lazer",
      "Transporte",
      "Transporte › Combustível",
    ]);
  });
});

describe("rollUp", () => {
  it("adds subcategories into their parent, keeping uncategorized apart", () => {
    const rootOf = rootResolver(all);
    const totals = new Map<string | null, number>([
      ["grocery", 100],
      ["food", 50],
      ["meals", 25],
      ["fuel", 10],
      [null, 7],
    ]);
    expect(rollUp(totals, rootOf, (a, b) => a + b)).toEqual(
      new Map<string | null, number>([
        ["food", 175],
        ["transport", 10],
        [null, 7],
      ]),
    );
  });
});

describe("parentProblem", () => {
  it("accepts a top-level parent", () => {
    expect(parentProblem(null, "food", all)).toBeNull();
    expect(parentProblem("leisure", "food", all)).toBeNull();
  });

  it.each([
    ["food", "food"],
    ["leisure", "grocery"],
    ["food", "transport"],
    ["leisure", "missing"],
  ])("refuses %s inside %s", (id, parent) => {
    expect(parentProblem(id, parent, all)).not.toBeNull();
  });
});
