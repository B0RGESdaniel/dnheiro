import { formatAmount, formatBRL, formatReais } from "@/lib/money";

/** `brl` "R$ 1.081,50", `reais` "1.081" (whole reais, no symbol), `amount` "1.081,50" (no symbol). */
export type MoneyFormat = "brl" | "reais" | "amount";

/** The `<html>` class that hides amounts, and the localStorage key that keeps it between visits. */
export const PRIVACY_CLASS = "privacy";
export const PRIVACY_KEY = "privacy";

/** Runs in `<head>` before the first paint, so a hidden amount never flashes on load. */
export const privacyScript = `(function(){try{if(localStorage.getItem("${PRIVACY_KEY}")==="1")document.documentElement.classList.add("${PRIVACY_CLASS}")}catch(e){}})()`;

const MASK = "•••••";

export function formatMoney(cents: number, format: MoneyFormat): string {
  return format === "brl" ? formatBRL(cents) : format === "reais" ? formatReais(cents) : formatAmount(cents);
}

/**
 * The amount as shown in privacy mode: a fixed-width mask that keeps the sign (the color already
 * tells it) and the symbol, but not the size of the number.
 */
export function maskMoney(cents: number, format: MoneyFormat): string {
  const sign = Math.round(format === "reais" ? cents / 100 : cents) < 0 ? "-" : "";
  return `${sign}${format === "brl" ? "R$ " : ""}${MASK}`;
}
