import { describe, expect, it } from "vitest";
import { groupRules } from "./group";
import type { RuleAction } from "./engine";

function rule(pattern: string, action: RuleAction, category?: { id: string; name: string }, priority = 0) {
  return { pattern, priority, action, categoryId: category?.id ?? null, categoryName: category?.name ?? null, categoryColor: category ? "#fff" : null };
}

const transporte = { id: "t", name: "Transporte" };
const alimentacao = { id: "a", name: "Alimentação" };

describe("groupRules", () => {
  const rules = [
    rule("UBER", "categorize", transporte, 5),
    rule("PAGAMENTO FATURA", "transfer"),
    rule("IFOOD", "categorize", alimentacao),
    rule("SALARIO", "income"),
    rule("POSTO", "categorize", transporte),
  ];

  it("orders transfer, income, then categories by name, keeping the order inside a group", () => {
    const groups = groupRules(rules);
    expect(groups.map((g) => g.name)).toEqual(["Transferência", "Renda", "Alimentação", "Transporte"]);
    expect(groups[3]!.rules.map((r) => r.pattern)).toEqual(["UBER", "POSTO"]);
    expect(groups[0]!.color).toBeNull();
    expect(groups[2]!.color).toBe("#fff");
  });

  it("filters by pattern or destination, ignoring case and accents", () => {
    expect(groupRules(rules, "uber").map((g) => [g.name, g.rules.length])).toEqual([["Transporte", 1]]);
    expect(groupRules(rules, "alimentacao").map((g) => g.name)).toEqual(["Alimentação"]);
    expect(groupRules(rules, "transferencia")[0]!.rules).toHaveLength(1);
    expect(groupRules(rules, "nada")).toEqual([]);
  });
});
