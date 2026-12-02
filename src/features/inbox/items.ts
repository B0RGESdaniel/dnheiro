import type { Cadence, Direction, Period } from "@/features/recurring/schedule";
import type { IsoDate } from "@/lib/dates";

/** The recurring item and the one charge the question is about (its expected amount is the charge's). */
export type InboxExpense = { id: string; chargeId: string; name: string; direction: Direction; expectedAmount: number; cadence: Cadence };
export type InboxTransaction = {
  id: string;
  date: IsoDate;
  amount: number;
  description: string;
  accountName: string;
  accountColor: string;
};
export type InboxProject = { id: string; name: string; color: string };
/** An open split the inflow may pay back: the expense and what is still to come back. */
export type InboxSplit = { id: string; description: string; date: IsoDate; expected: number; remaining: number };

export type InboxItem =
  | { key: string; kind: "ambiguous"; expense: InboxExpense; period: Period; transactions: InboxTransaction[] }
  | { key: string; kind: "check"; reason: "amount" | "date"; expense: InboxExpense; period: Period; transaction: InboxTransaction }
  | { key: string; kind: "missing"; expense: InboxExpense; period: Period; expected: IsoDate; candidates: InboxTransaction[] }
  | { key: string; kind: "transfer"; period: Period; outflow: InboxTransaction; inflows: InboxTransaction[] }
  | { key: string; kind: "project"; period: Period; transaction: InboxTransaction; projects: InboxProject[] }
  | { key: string; kind: "settlement"; period: Period; transaction: InboxTransaction; splits: InboxSplit[] };

/** Items with no transaction to open: they get a card of their own on top of the Inbox. */
export type StandaloneItem = Extract<InboxItem, { kind: "missing" }>;

/** A question about one transaction, asked in its side panel. */
export type InboxQuestion =
  | {
      key: string;
      kind: "recurring";
      /** "amount"/"date": matched but off; "ambiguous": `others` more transactions match the same period. */
      reason: "amount" | "date" | "ambiguous";
      expense: InboxExpense;
      period: Period;
      others: number;
    }
  /** The transaction is the outflow; one of `inflows` may be the other leg. */
  | { key: string; kind: "transfer"; inflows: InboxTransaction[] }
  | { key: string; kind: "project"; projects: InboxProject[] }
  | { key: string; kind: "settlement"; splits: InboxSplit[] };

export type InboxQuestions = Record<string, InboxQuestion[]>;

/** Splits the Inbox into questions by transaction id and the items with no transaction. */
export function splitInbox(items: InboxItem[]): { questions: InboxQuestions; standalone: StandaloneItem[] } {
  const questions: InboxQuestions = {};
  const standalone: StandaloneItem[] = [];
  const ask = (transactionId: string, question: InboxQuestion) => {
    (questions[transactionId] ??= []).push(question);
  };
  for (const item of items) {
    switch (item.kind) {
      case "missing":
        standalone.push(item);
        break;
      case "check":
        ask(item.transaction.id, { key: item.key, kind: "recurring", reason: item.reason, expense: item.expense, period: item.period, others: 0 });
        break;
      case "ambiguous":
        // Each candidate is asked on its own; linking one settles the period for all of them.
        for (const tx of item.transactions) {
          ask(tx.id, {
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
        ask(item.outflow.id, { key: item.key, kind: "transfer", inflows: item.inflows });
        break;
      case "project":
        ask(item.transaction.id, { key: item.key, kind: "project", projects: item.projects });
        break;
      case "settlement":
        ask(item.transaction.id, { key: item.key, kind: "settlement", splits: item.splits });
        break;
    }
  }
  return { questions, standalone };
}

/** The short tag beside the description in the list ("é o Aluguel?"). */
export function questionLabel(question: InboxQuestion): string {
  switch (question.kind) {
    case "recurring":
      return `é ${question.expense.name}?`;
    case "transfer":
      return "par de transferência?";
    case "project":
      return question.projects.length === 1 ? `tag ${question.projects[0]?.name}?` : "é de uma tag?";
    case "settlement":
      return "acerto de divisão?";
  }
}
