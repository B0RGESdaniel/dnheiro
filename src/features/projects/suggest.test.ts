import { describe, expect, it } from "vitest";
import { rejectionKey, suggestProjects, type ProjectRule, type SuggestionCandidate } from "./suggest";

const bernardo: ProjectRule = {
  projectId: "p1",
  matchType: "contains",
  pattern: "recebida - Bernardo Leite",
  direction: "in",
  since: "2026-10-01",
};

const tx = (id: string, date: string, amount: number, normalizedDescription: string): SuggestionCandidate => ({
  id,
  date,
  amount,
  normalizedDescription,
});

const RECEIVED = "TRANSFERENCIA RECEBIDA - BERNARDO LEITE GONCALVES COELHO DE FIGUEIREDO";

describe("suggestProjects", () => {
  it("asks about matching transactions of the rule's sign from its start date", () => {
    const result = suggestProjects(
      [bernardo],
      [
        tx("a", "2026-11-08", 13500, RECEIVED),
        tx("b", "2026-09-20", 5000, RECEIVED), // before the start date
        tx("c", "2026-11-02", -1400, "TRANSFERENCIA ENVIADA - BERNARDO LEITE GONCALVES"), // outflow
        tx("d", "2026-11-03", 9000, "TRANSFERENCIA RECEBIDA - BERNARDO DA COSTA FERREIRA"), // someone else
      ],
      new Set(),
    );
    expect(result).toEqual([{ transactionId: "a", projectIds: ["p1"] }]);
  });

  it("skips transactions turned down for that project only", () => {
    const trip: ProjectRule = { projectId: "p2", matchType: "regex", pattern: "BERNARDO", direction: null, since: "2026-01-01" };
    const result = suggestProjects([bernardo, trip], [tx("a", "2026-11-08", 13500, RECEIVED)], new Set([rejectionKey("a", "p1")]));
    expect(result).toEqual([{ transactionId: "a", projectIds: ["p2"] }]);
  });

  it("ignores rules with an invalid pattern", () => {
    const broken: ProjectRule = { ...bernardo, matchType: "regex", pattern: "(" };
    expect(suggestProjects([broken], [tx("a", "2026-11-08", 13500, RECEIVED)], new Set())).toEqual([]);
  });
});
