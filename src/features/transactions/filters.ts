import {
  currentYearMonth,
  isValidIsoDate,
  isValidYearMonth,
  monthRange,
  type IsoDate,
  type YearMonth,
} from "@/lib/dates";

export const PAGE_SIZE = 100;
export const UNCATEGORIZED = "none";
/** `bill` value for a card's open bill: purchases not on any bill yet, after its last closed one. Needs `account`. */
export const OPEN_BILL = "open";

/** Expenses and income leave transfers out, like the totals do. */
export const TRANSACTION_KINDS = ["expense", "income", "transfer"] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

function isTransactionKind(value: string): value is TransactionKind {
  return (TRANSACTION_KINDS as readonly string[]).includes(value);
}

export type TransactionFilters = {
  /** Set when browsing a whole month (the default); null for a custom range. */
  month: YearMonth | null;
  from: IsoDate;
  /** Exclusive. */
  to: IsoDate;
  accountId: string | null;
  /** A category id, UNCATEGORIZED, or null for all. */
  categoryId: string | null;
  projectId: string | null;
  kind: TransactionKind | null;
  /** Card bill, or OPEN_BILL for the account's open one: shows its purchases regardless of the period (installments span months). */
  billId: string | null;
  /** Only the transactions not reviewed yet, from every month (the period is ignored). */
  review: boolean;
  q: string;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function nextDay(date: IsoDate): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Parses URL search params leniently: anything invalid falls back to the default. */
export function parseFilters(params: RawParams, now: Date = new Date()): TransactionFilters {
  const from = first(params.from);
  const to = first(params.to);
  const m = first(params.m);
  const account = first(params.account);
  const category = first(params.category);
  const bill = first(params.bill);
  const project = first(params.project);
  const kind = first(params.kind);
  const page = Number(first(params.page));

  const base = {
    accountId: UUID.test(account) ? account : null,
    categoryId: category === UNCATEGORIZED || UUID.test(category) ? category : null,
    projectId: UUID.test(project) ? project : null,
    kind: isTransactionKind(kind) ? kind : null,
    billId: UUID.test(bill) || (bill === OPEN_BILL && UUID.test(account)) ? bill : null,
    review: first(params.review) === "1",
    q: first(params.q).slice(0, 100),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };

  // Custom range: both ends given, valid and ordered. `to` is inclusive in the URL.
  if (isValidIsoDate(from) && isValidIsoDate(to) && from <= to) {
    return { ...base, month: null, from, to: nextDay(to) };
  }

  const month = isValidYearMonth(m) ? m : currentYearMonth(now);
  const range = monthRange(month);
  return { ...base, month, from: range.start, to: range.end };
}

/** Builds a query string, dropping defaults. `to` is written back as inclusive. */
export function filtersToSearch(filters: TransactionFilters, overrides: Partial<TransactionFilters> = {}): string {
  const f = { ...filters, ...overrides };
  const params = new URLSearchParams();
  if (f.month) {
    params.set("m", f.month);
  } else {
    const inclusiveTo = new Date(`${f.to}T00:00:00Z`);
    inclusiveTo.setUTCDate(inclusiveTo.getUTCDate() - 1);
    params.set("from", f.from);
    params.set("to", inclusiveTo.toISOString().slice(0, 10));
  }
  if (f.accountId) params.set("account", f.accountId);
  if (f.categoryId) params.set("category", f.categoryId);
  if (f.projectId) params.set("project", f.projectId);
  if (f.kind) params.set("kind", f.kind);
  if (f.billId) params.set("bill", f.billId);
  if (f.review) params.set("review", "1");
  if (f.q) params.set("q", f.q);
  if (f.page > 1) params.set("page", String(f.page));
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** Anything narrowing the list beyond browsing a month (a custom range counts; the review tab doesn't). */
export function hasActiveFilters(f: TransactionFilters): boolean {
  return !f.month || !!(f.accountId || f.categoryId || f.projectId || f.kind || f.billId || f.q);
}

/** Escapes LIKE wildcards so user input matches literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
