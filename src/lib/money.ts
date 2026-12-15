export type DecimalSeparator = "," | ".";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Parses a decimal money string into integer cents without going through floats.
 * Accepts "1.234,56", "- 12,90", "-2715.44", "R$ 10,00", "(5,00)" (negative).
 */
export function parseMoney(input: string, decimal: DecimalSeparator): number {
  const thousands = decimal === "," ? "." : ",";
  let s = input.trim().replace(/^R\$\s*/i, "");

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/\s+/g, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }

  s = s.split(thousands).join("");
  const parts = s.split(decimal);
  const [intPart = "", fracPart = ""] = parts;
  if (parts.length > 2 || !/^\d+$/.test(intPart) || !/^\d{0,2}$/.test(fracPart)) {
    throw new Error(`Invalid money value: "${input}"`);
  }

  const cents = Number(intPart) * 100 + Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Money value out of range: "${input}"`);
  }
  return negative && cents !== 0 ? -cents : cents;
}

export function formatBRL(cents: number): string {
  // `+ 0` turns -0 (a sum of nothing negated) into 0: never "-R$ 0,00".
  return brl.format(cents / 100 + 0);
}

const reais = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Whole reais without the symbol ("1.081"), for a secondary reference next to a full amount. */
export function formatReais(cents: number): string {
  // `+ 0`: a small negative net (-30 cents) rounds to -0, which would show as "-0".
  return reais.format(Math.round(cents / 100) + 0);
}

const amount = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** An amount without the symbol ("1.081,50"), for columns of numbers under a heading that says what they are. */
export function formatAmount(cents: number): string {
  return amount.format(cents / 100 + 0);
}

/** Cents as typed in a money field: "1234,50" (no symbol, no thousands separator). */
export const toReais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
