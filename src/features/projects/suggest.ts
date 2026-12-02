import { compilePattern, type MatchType } from "@/features/rules/engine";
import type { IsoDate } from "@/lib/dates";

/** Outflows or inflows. */
export type Direction = "out" | "in";

export type ProjectRule = {
  projectId: string;
  matchType: MatchType;
  pattern: string;
  /** null = inflows and outflows. */
  direction: Direction | null;
  since: IsoDate;
};

/** A transaction without a project, not a transfer. */
export type SuggestionCandidate = { id: string; date: IsoDate; amount: number; normalizedDescription: string };

export type ProjectSuggestion = { transactionId: string; projectIds: string[] };

export const rejectionKey = (transactionId: string, projectId: string) => `${transactionId}:${projectId}`;

/**
 * Transactions the user should be asked about: they match a project's rule (pattern, sign,
 * from its start date) and weren't already turned down for that project. Every matching
 * project is offered; nothing is assigned here.
 */
export function suggestProjects(
  rules: ProjectRule[],
  candidates: SuggestionCandidate[],
  rejected: ReadonlySet<string>,
): ProjectSuggestion[] {
  const compiled = rules.flatMap((r) => {
    const test = compilePattern(r.matchType, r.pattern);
    return test ? [{ ...r, test }] : [];
  });
  return candidates.flatMap((tx) => {
    const projectIds = compiled
      .filter(
        (r) =>
          tx.date >= r.since &&
          tx.amount !== 0 &&
          (r.direction === null || (r.direction === "in") === tx.amount > 0) &&
          !rejected.has(rejectionKey(tx.id, r.projectId)) &&
          r.test(tx.normalizedDescription),
      )
      .map((r) => r.projectId);
    return projectIds.length > 0 ? [{ transactionId: tx.id, projectIds }] : [];
  });
}
