"use client";

import { createColumnHelper, rowSelectionFeature, tableFeatures, type Row } from "@tanstack/react-table";
import type { TransactionListItem } from "../queries";

export type CategoryOption = {
  id: string;
  /** "Alimentação › Mercado" for a subcategory. */
  name: string;
  color: string;
  /** The own name ("Mercado"), where there is no room for the full label. */
  shortName?: string;
};

// The list is grouped by day, not a grid: the table only keeps the selection (shift+click ranges).
export const features = tableFeatures({ rowSelectionFeature });
export type Features = typeof features;
export type TransactionTableRow = Row<Features, TransactionListItem>;

const helper = createColumnHelper<Features, TransactionListItem>();

export const columns = helper.columns([helper.accessor("description", { header: "Descrição" })]);

const DAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** "ter., 25 de nov." */
export function dayLabel(date: string): string {
  return DAY.format(new Date(`${date}T00:00:00Z`));
}
