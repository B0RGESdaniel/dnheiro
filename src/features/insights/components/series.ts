// Plain data shared by the server views and the client charts: values exported from a "use client"
// module reach the server only as client references.

import { formatYearMonth, type YearMonth } from "@/lib/dates";

export type ChartSeries = { key: string; name: string; color: string };

/** The spending's kinds, in the order they stack. */
export const COMPOSITION: ChartSeries[] = [
  { key: "installments", name: "Parcelas", color: "var(--chart-5)" },
  { key: "recurring", name: "Recorrentes", color: "var(--chart-4)" },
  { key: "other", name: "Demais", color: "var(--bar-muted)" },
];

/** The x axis of every chart of the page. */
export const AXIS = { tickLine: false, axisLine: { stroke: "var(--border)" }, tickMargin: 8, fontSize: 12 } as const;
/** A month's bar width. */
export const BAR = 22;

/** "dez": a month on an axis or in a short label. */
export const shortMonth = (m: YearMonth) => formatYearMonth(m).slice(0, 3);
