import {
  currentYearMonth,
  isValidIsoDate,
  isValidYearMonth,
  monthRange,
  shiftYearMonth,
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

/** Periods longer than a month. A single month (this one, the last one) is browsed with `m`. */
export const PERIOD_PRESETS = ["last-3-months", "this-year", "last-year"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

function isPeriodPreset(value: string): value is PeriodPreset {
  return (PERIOD_PRESETS as readonly string[]).includes(value);
}

/** Half-open range [from, to) of a preset, relative to the current month. */
export function presetRange(preset: PeriodPreset, current: YearMonth): { from: IsoDate; to: IsoDate } {
  const year = Number(current.slice(0, 4));
  switch (preset) {
    case "last-3-months":
      return { from: monthRange(shiftYearMonth(current, -2)).start, to: monthRange(current).end };
    case "this-year":
      return { from: `${year}-01-01`, to: `${year + 1}-01-01` };
    case "last-year":
      return { from: `${year - 1}-01-01`, to: `${year}-01-01` };
  }
}

/** Every transaction, or the ones waiting for review (unreviewed or with an open question). */
export type TransactionTab = "all" | "review";
/** `recurring`: any occurrence of a recurring item. */
export const ANY_RECURRING = "any";
export const REVIEW_STATUSES = ["pending", "reviewed"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

function isReviewStatus(value: string): value is ReviewStatus {
  return (REVIEW_STATUSES as readonly string[]).includes(value);
}

export type TransactionFilters = {
  tab: TransactionTab;
  /** Set when browsing a whole month (the default); null for a preset or a custom range. */
  month: YearMonth | null;
  /** Set for a preset; null for a month or a custom range. */
  period: PeriodPreset | null;
  from: IsoDate;
  /** Exclusive. */
  to: IsoDate;
  accountId: string | null;
  /** A category id, UNCATEGORIZED, or null for all. */
  categoryId: string | null;
  projectId: string | null;
  kind: TransactionKind | null;
  /** A recurring item's id, ANY_RECURRING, or null for all. */
  recurring: string | null;
  /** Only in the "all" tab: the review tab is its own list. */
  review: ReviewStatus | null;
  /** Card bill, or OPEN_BILL for the account's open one: shows its purchases regardless of the period (installments span months). */
  billId: string | null;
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
  const period = first(params.period);
  const recurring = first(params.recurring);
  const review = first(params.review);
  const page = Number(first(params.page));
  // `review=1` was the old "A revisar" tab.
  const tab: TransactionTab = first(params.tab) === "review" || review === "1" ? "review" : "all";

  const base = {
    tab,
    period: null,
    accountId: UUID.test(account) ? account : null,
    categoryId: category === UNCATEGORIZED || UUID.test(category) ? category : null,
    projectId: UUID.test(project) ? project : null,
    kind: isTransactionKind(kind) ? kind : null,
    recurring: recurring === ANY_RECURRING || UUID.test(recurring) ? recurring : null,
    review: tab === "all" && isReviewStatus(review) ? review : null,
    billId: UUID.test(bill) || (bill === OPEN_BILL && UUID.test(account)) ? bill : null,
    q: first(params.q).slice(0, 100),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };

  // Custom range: both ends given, valid and ordered. `to` is inclusive in the URL.
  if (isValidIsoDate(from) && isValidIsoDate(to) && from <= to) {
    return { ...base, month: null, from, to: nextDay(to) };
  }

  if (isPeriodPreset(period)) {
    return { ...base, month: null, period, ...presetRange(period, currentYearMonth(now)) };
  }

  const month = isValidYearMonth(m) ? m : currentYearMonth(now);
  const range = monthRange(month);
  return { ...base, month, from: range.start, to: range.end };
}

/** Builds a query string, dropping defaults. `to` is written back as inclusive. */
export function filtersToSearch(filters: TransactionFilters, overrides: Partial<TransactionFilters> = {}): string {
  const f = { ...filters, ...overrides };
  const params = new URLSearchParams();
  if (f.tab === "review") params.set("tab", "review");
  if (f.month) {
    params.set("m", f.month);
  } else if (f.period) {
    params.set("period", f.period);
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
  if (f.recurring) params.set("recurring", f.recurring);
  if (f.review) params.set("review", f.review);
  if (f.billId) params.set("bill", f.billId);
  if (f.q) params.set("q", f.q);
  if (f.page > 1) params.set("page", String(f.page));
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** Anything narrowing the list beyond the period (picked apart, beside the title). */
export function hasActiveFilters(f: TransactionFilters): boolean {
  return !!(f.accountId || f.categoryId || f.projectId || f.kind || f.recurring || f.review || f.billId || f.q);
}

/** Escapes LIKE wildcards so user input matches literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
