import { normalizeDescription } from "@/features/import/normalize";
import type { TransactionKind } from "@/features/transactions/kind";

export type MatchType = "contains" | "regex";
/** A rule either puts the transaction in a category or sets its kind (transfer, income). */
export type RuleAction = "categorize" | "transfer" | "income";

export type RuleInput = {
  id: string;
  matchType: MatchType;
  pattern: string;
  action: RuleAction;
  /** Set for "categorize", null otherwise. */
  categoryId: string | null;
  priority: number;
  createdAt: Date;
};

export type RuleOutcome = { categoryId: string | null; kind: TransactionKind };

export type CompiledRule = RuleInput & { test: (normalizedDescription: string) => boolean };

export type PatternValidation = { ok: true } | { ok: false; error: string };

const MAX_PATTERN_LENGTH = 200;

export function validatePattern(matchType: MatchType, pattern: string): PatternValidation {
  if (pattern.trim() === "") return { ok: false, error: "Padrão vazio" };
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return { ok: false, error: `Padrão maior que ${MAX_PATTERN_LENGTH} caracteres` };
  }
  if (matchType === "contains") {
    return normalizeDescription(pattern) === "" ? { ok: false, error: "Padrão vazio" } : { ok: true };
  }
  try {
    new RegExp(pattern, "i");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: `Regex inválida: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** A tester for normalized descriptions, or null when the pattern is invalid. Also used by fixed expenses. */
export function compilePattern(matchType: MatchType, pattern: string): ((normalizedDescription: string) => boolean) | null {
  if (!validatePattern(matchType, pattern).ok) return null;
  if (matchType === "contains") {
    // Same normalization as the descriptions, so "Padaria São José" matches "PADARIA SAO JOSE".
    const needle = normalizeDescription(pattern);
    return (d) => d.includes(needle);
  }
  const regex = new RegExp(pattern, "i");
  return (d) => regex.test(d);
}

function compile(rule: RuleInput): CompiledRule | null {
  const test = compilePattern(rule.matchType, rule.pattern);
  return test ? { ...rule, test } : null;
}

/** Sorts by priority (higher first), then oldest first; drops invalid rules. */
export function compileRules(rules: RuleInput[]): CompiledRule[] {
  return [...rules]
    .sort((a, b) => b.priority - a.priority || a.createdAt.getTime() - b.createdAt.getTime())
    .map(compile)
    .filter((r): r is CompiledRule => r !== null);
}

/** Returns the winning rule for a description, or null (stays "Sem categoria"). */
export function matchRule(normalizedDescription: string, rules: CompiledRule[]): CompiledRule | null {
  return rules.find((rule) => rule.test(normalizedDescription)) ?? null;
}

/**
 * The winning rule decides: a category, a transfer or income (no category), or nothing (regular,
 * no category). Income is only for inflows: on an outflow an income rule decides nothing.
 */
export function applyRules(normalizedDescription: string, amount: number, rules: CompiledRule[]): RuleOutcome {
  const rule = matchRule(normalizedDescription, rules);
  if (!rule || (rule.action === "income" && amount <= 0)) return { categoryId: null, kind: "regular" };
  return rule.action === "categorize" ? { categoryId: rule.categoryId, kind: "regular" } : { categoryId: null, kind: rule.action };
}

export function categorize(normalizedDescription: string, rules: CompiledRule[]): string | null {
  const rule = matchRule(normalizedDescription, rules);
  return rule?.action === "categorize" ? rule.categoryId : null;
}
