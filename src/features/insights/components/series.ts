// Plain data shared by the server views and the client charts: values exported from a "use client"
// module reach the server only as client references.

export type ChartSeries = { key: string; name: string; color: string };

/** The spending's kinds, in the order they stack. */
export const COMPOSITION: ChartSeries[] = [
  { key: "installments", name: "Parcelas", color: "var(--chart-5)" },
  { key: "recurring", name: "Recorrentes", color: "var(--chart-4)" },
  { key: "other", name: "Demais", color: "var(--bar-muted)" },
];
