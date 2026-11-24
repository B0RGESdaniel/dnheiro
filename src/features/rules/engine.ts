import { normalizeDescription } from "@/features/import/normalize";

export type MatchType = "contains" | "regex";

export type RuleInput = {
  id: string;
  matchType: MatchType;
  pattern: string;
  categoryId: string;
  priority: number;
  createdAt: Date;
};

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

function compile(rule: RuleInput): CompiledRule | null {
  if (!validatePattern(rule.matchType, rule.pattern).ok) return null;

  if (rule.matchType === "contains") {
    // Same normalization as the descriptions, so "Padaria São José" matches "PADARIA SAO JOSE".
    const needle = normalizeDescription(rule.pattern);
    return { ...rule, test: (d) => d.includes(needle) };
  }
  const regex = new RegExp(rule.pattern, "i");
  return { ...rule, test: (d) => regex.test(d) };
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

export function categorize(normalizedDescription: string, rules: CompiledRule[]): string | null {
  return matchRule(normalizedDescription, rules)?.categoryId ?? null;
}
