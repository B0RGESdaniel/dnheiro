import { describe, expect, it } from "vitest";
import { normalizeDescription } from "@/features/import/normalize";
import { applyRules, categorize, compileRules, matchRule, validatePattern, type RuleInput } from "./engine";
import { suggestPattern } from "./suggest-pattern";

let seq = 0;
function rule(overrides: Partial<RuleInput>): RuleInput {
  seq++;
  return {
    id: `r${seq}`,
    matchType: "contains",
    pattern: "X",
    action: "categorize",
    categoryId: "cat",
    priority: 0,
    createdAt: new Date(2026, 0, seq),
    ...overrides,
  };
}

const d = normalizeDescription;

describe("categorize", () => {
  it("returns null when nothing matches", () => {
    const rules = compileRules([rule({ pattern: "UBER", categoryId: "transport" })]);
    expect(categorize(d("Compra no débito - MCDONALDS"), rules)).toBeNull();
    expect(categorize(d("anything"), [])).toBeNull();
  });

  it("matches contains patterns ignoring case and accents", () => {
    const rules = compileRules([rule({ pattern: "padaria são josé", categoryId: "food" })]);
    expect(categorize(d("Compra - PADARIA SAO JOSE LTDA"), rules)).toBe("food");
  });

  it("matches regex patterns case-insensitively", () => {
    const rules = compileRules([rule({ matchType: "regex", pattern: "^(uber|99)\\b", categoryId: "transport" })]);
    expect(categorize(d("UBER UBER *TRIP HELP.U"), rules)).toBe("transport");
    expect(categorize(d("99 POP"), rules)).toBe("transport");
    expect(categorize(d("SUPERMERCADO 99"), rules)).toBeNull();
  });

  it("lets the higher priority win", () => {
    const rules = compileRules([
      rule({ pattern: "IFOOD", categoryId: "food", priority: 0 }),
      rule({ pattern: "IFOOD CLUB", categoryId: "subscriptions", priority: 10 }),
    ]);
    expect(categorize(d("Ifd*Ifood Club"), rules)).toBe("subscriptions");
    expect(categorize(d("IFOOD *RESTAURANTE"), rules)).toBe("food");
  });

  it("breaks priority ties by the oldest rule", () => {
    const older = rule({ pattern: "AMAZON", categoryId: "shopping", createdAt: new Date(2026, 0, 1) });
    const newer = rule({ pattern: "AMAZON", categoryId: "books", createdAt: new Date(2026, 5, 1) });
    expect(matchRule(d("AMAZON.COM.BR"), compileRules([newer, older]))?.id).toBe(older.id);
  });

  it("skips invalid rules instead of throwing", () => {
    const rules = compileRules([
      rule({ matchType: "regex", pattern: "([", categoryId: "broken", priority: 99 }),
      rule({ pattern: "NETFLIX", categoryId: "subscriptions" }),
    ]);
    expect(rules).toHaveLength(1);
    expect(categorize(d("NETFLIX.COM"), rules)).toBe("subscriptions");
  });

  it("matches the normalized form, so installment markers don't get in the way", () => {
    const rules = compileRules([rule({ matchType: "regex", pattern: "MAGAZINE LUIZA$", categoryId: "shopping" })]);
    expect(categorize(d("MAGAZINE LUIZA PARC 3/10"), rules)).toBe("shopping");
  });

  it("does not mutate the input order", () => {
    const input = [rule({ priority: 0 }), rule({ priority: 5 })];
    const ids = input.map((r) => r.id);
    compileRules(input);
    expect(input.map((r) => r.id)).toEqual(ids);
  });
});

describe("applyRules", () => {
  it("marks transfers without a category", () => {
    const rules = compileRules([rule({ pattern: "APLICACAO", action: "transfer", categoryId: null })]);
    expect(applyRules(d("Aplicação RDB"), -1000, rules)).toEqual({ categoryId: null, kind: "transfer" });
    expect(categorize(d("Aplicação RDB"), rules)).toBeNull();
  });

  it("lets priority decide between a transfer and a category", () => {
    const rules = compileRules([
      rule({ pattern: "DANIEL LOPES BORGES", action: "transfer", categoryId: null, priority: 0 }),
      rule({ matchType: "regex", pattern: "^TRANSFERENCIA RECEBIDA$", categoryId: "salary", priority: 10 }),
    ]);
    expect(applyRules("TRANSFERENCIA RECEBIDA", 1000, rules)).toEqual({ categoryId: "salary", kind: "regular" });
    expect(applyRules("TRANSFERENCIA RECEBIDA - DANIEL LOPES BORGES", 1000, rules)).toEqual({ categoryId: null, kind: "transfer" });
  });

  it("returns nothing when no rule matches", () => {
    expect(applyRules("X", 1000, [])).toEqual({ categoryId: null, kind: "regular" });
  });

  it("marks inflows as income without a category, and leaves outflows alone", () => {
    const rules = compileRules([rule({ matchType: "regex", pattern: "^TRANSFERENCIA RECEBIDA$", action: "income", categoryId: null })]);
    expect(applyRules("TRANSFERENCIA RECEBIDA", 386868, rules)).toEqual({ categoryId: null, kind: "income" });
    expect(applyRules("TRANSFERENCIA RECEBIDA", -1000, rules)).toEqual({ categoryId: null, kind: "regular" });
  });
});

describe("validatePattern", () => {
  it.each([
    ["contains", "UBER", true],
    ["contains", "   ", false],
    ["regex", "^UBER", true],
    ["regex", "([", false],
    ["contains", "x".repeat(201), false],
  ] as const)("%s %j → %s", (matchType, pattern, ok) => {
    expect(validatePattern(matchType, pattern).ok).toBe(ok);
  });
});

describe("suggestPattern", () => {
  it.each([
    ["TICKETM*C68E0E128D164", "TICKETM*"],
    ["VIVO RJ LJ J176", "VIVO RJ LJ"],
    ["99NEGOCIA 02NOV 13H17M", "99NEGOCIA"],
    ["COMPRA NO DEBITO - RAIA3326", "COMPRA NO DEBITO - RAIA"],
    ["UBER UBER *TRIP HELP.U", "UBER UBER *TRIP HELP.U"],
    ["TRANSFERENCIA ENVIADA PELO PIX - FULANO DE TAL", "TRANSFERENCIA ENVIADA PELO PIX - FULANO DE TAL"],
    ["PAGAMENTO - 123", "PAGAMENTO"],
    ["", ""],
  ])("%j → %j", (input, expected) => {
    expect(suggestPattern(input)).toBe(expected);
  });

  it("produces a pattern that matches the original description", () => {
    for (const desc of ["TICKETM*C68E0E128D164", "COMPRA NO DEBITO - RAIA3326", "VIVO RJ LJ J176"]) {
      const rules = compileRules([rule({ pattern: suggestPattern(desc), categoryId: "ok" })]);
      expect(categorize(desc, rules)).toBe("ok");
    }
  });
});
