import type { RuleAction } from "./engine";

type GroupableRule = {
  pattern: string;
  priority: number;
  action: RuleAction;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
};

export type RuleGroup<R extends GroupableRule> = {
  key: string;
  name: string;
  /** The category's color; null for transfer and income. */
  color: string | null;
  rules: R[];
};

const KIND_NAMES = { transfer: "Transferência", income: "Renda" } as const;

/** Lower case, no accents: what the search compares. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Rules grouped by what they set: transfer, income, then each category by name. Keeps the given order inside a
 * group (listRules returns evaluation order). `query` keeps the rules whose pattern or destination contains it,
 * ignoring case and accents; groups left empty are dropped.
 */
export function groupRules<R extends GroupableRule>(rules: R[], query = ""): RuleGroup<R>[] {
  const q = fold(query.trim());
  const groups = new Map<string, RuleGroup<R>>();
  for (const rule of rules) {
    const kind = rule.action === "categorize" ? null : rule.action;
    const key = kind ?? rule.categoryId ?? "";
    const name = kind ? KIND_NAMES[kind] : (rule.categoryName ?? "");
    if (q && !fold(rule.pattern).includes(q) && !fold(name).includes(q)) continue;
    const group = groups.get(key) ?? { key, name, color: kind ? null : rule.categoryColor, rules: [] };
    group.rules.push(rule);
    groups.set(key, group);
  }
  const rank = (g: RuleGroup<R>) => (g.key === "transfer" ? 0 : g.key === "income" ? 1 : 2);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "pt-BR"));
}
