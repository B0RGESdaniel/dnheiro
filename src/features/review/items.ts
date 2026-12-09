import type { Cadence, Period } from "@/features/recurring/schedule";
import type { IsoDate } from "@/lib/dates";

/** The recurring item and the one charge the question is about (its expected amount is the charge's). */
export type ReviewExpense = { id: string; chargeId: string; name: string; expectedAmount: number; cadence: Cadence };
export type ReviewTransaction = {
  id: string;
  date: IsoDate;
  amount: number;
  description: string;
  accountName: string;
  accountColor: string;
  /** Already seen by the user: still listed while it has a question. */
  reviewed: boolean;
};
export type ReviewProject = { id: string; name: string; color: string };
/** An open split the inflow may pay back: the expense and what is still to come back. */
export type ReviewSplit = { id: string; description: string; date: IsoDate; expected: number; remaining: number };

export type ReviewItem =
  | { key: string; kind: "ambiguous"; expense: ReviewExpense; period: Period; transactions: ReviewTransaction[] }
  | { key: string; kind: "check"; reason: "amount" | "date"; expense: ReviewExpense; period: Period; transaction: ReviewTransaction }
  | { key: string; kind: "transfer"; period: Period; outflow: ReviewTransaction; inflows: ReviewTransaction[] }
  | { key: string; kind: "project"; period: Period; transaction: ReviewTransaction; projects: ReviewProject[] }
  | { key: string; kind: "settlement"; period: Period; transaction: ReviewTransaction; splits: ReviewSplit[] }
  /** An unreviewed regular inflow with no category and no link: is it income? */
  | { key: string; kind: "income"; period: Period; transaction: ReviewTransaction };

/** A question about one transaction, asked in its side panel. */
export type ReviewQuestion =
  | {
      key: string;
      kind: "recurring";
      /** "amount"/"date": matched but off; "ambiguous": `others` more transactions match the same period. */
      reason: "amount" | "date" | "ambiguous";
      expense: ReviewExpense;
      period: Period;
      others: number;
    }
  /** The transaction is the outflow; one of `inflows` may be the other leg. */
  | { key: string; kind: "transfer"; inflows: ReviewTransaction[] }
  | { key: string; kind: "project"; projects: ReviewProject[] }
  | { key: string; kind: "settlement"; splits: ReviewSplit[] }
  | { key: string; kind: "income" };

export type ReviewQuestions = Record<string, ReviewQuestion[]>;

/**
 * Revisão's questions, by transaction id, and how many of the asked transactions were already
 * reviewed (A revisar lists them besides the unreviewed ones).
 */
export function splitReview(items: ReviewItem[]): { questions: ReviewQuestions; reviewedAsked: number } {
  const questions: ReviewQuestions = {};
  const reviewed = new Set<string>();
  const ask = (tx: ReviewTransaction, question: ReviewQuestion) => {
    (questions[tx.id] ??= []).push(question);
    if (tx.reviewed) reviewed.add(tx.id);
  };
  for (const item of items) {
    switch (item.kind) {
      case "check":
        ask(item.transaction, { key: item.key, kind: "recurring", reason: item.reason, expense: item.expense, period: item.period, others: 0 });
        break;
      case "ambiguous":
        // Each candidate is asked on its own; linking one settles the period for all of them.
        for (const tx of item.transactions) {
          ask(tx, {
            key: `${item.key}:${tx.id}`,
            kind: "recurring",
            reason: "ambiguous",
            expense: item.expense,
            period: item.period,
            others: item.transactions.length - 1,
          });
        }
        break;
      case "transfer":
        ask(item.outflow, { key: item.key, kind: "transfer", inflows: item.inflows });
        break;
      case "project":
        ask(item.transaction, { key: item.key, kind: "project", projects: item.projects });
        break;
      case "settlement":
        ask(item.transaction, { key: item.key, kind: "settlement", splits: item.splits });
        break;
      case "income":
        ask(item.transaction, { key: item.key, kind: "income" });
        break;
    }
  }
  // An inflow that may pay back a split is asked that first; "é renda?" would only confuse it.
  for (const [id, list] of Object.entries(questions)) {
    if (list.some((q) => q.kind === "settlement")) questions[id] = list.filter((q) => q.kind !== "income");
  }
  return { questions, reviewedAsked: reviewed.size };
}

/** The short tag beside the description in the list ("é o Aluguel?"). */
export function questionLabel(question: ReviewQuestion): string {
  switch (question.kind) {
    case "recurring":
      return `é ${question.expense.name}?`;
    case "transfer":
      return "par de transferência?";
    case "project":
      return question.projects.length === 1 ? `tag ${question.projects[0]?.name}?` : "é de uma tag?";
    case "settlement":
      return "acerto de divisão?";
    case "income":
      return "é renda?";
  }
}
