import { addMonths, parseDmy, parseIsoDate, type IsoDate } from "@/lib/dates";
import { parseMoney } from "@/lib/money";
import type { Bank, FileKind, Installment, ParsedFile, RawTransaction } from "../types";
import { readCsv } from "./csv-reader";

type Preset = {
  bank: Bank;
  kind: FileKind;
  delimiter: string;
  /** Exact header row (column names) used to detect the preset. */
  header: string[];
  toTransaction: (cols: Record<string, string>) => RawTransaction;
};

export class CsvFormatError extends Error {}

/** "12/12" → { 12, 12 }; "Única" / "" → null. */
function parseInstallment(value: string): Installment | null {
  const m = /^(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(value.trim());
  if (!m) return null;
  const number = Number(m[1]);
  const total = Number(m[2]);
  return number >= 1 && number <= total ? { number, total } : null;
}

/** Nubank puts the installment in the title: "Loja - Parcela 2/10". */
function installmentFromTitle(title: string): Installment | null {
  const m = /\bParcela\s+(\d{1,2}\/\d{1,2})\s*$/i.exec(title);
  return m?.[1] ? parseInstallment(m[1]) : null;
}

/** Option 1: each installment counts in the month it falls (purchase date + n - 1 months). */
function installmentDate(purchaseDate: IsoDate, installment: Installment | null): IsoDate {
  return installment ? addMonths(purchaseDate, installment.number - 1) : purchaseDate;
}

function col(cols: Record<string, string>, name: string): string {
  const value = cols[name];
  if (value === undefined) throw new CsvFormatError(`Missing column "${name}"`);
  return value.trim();
}

export const PRESETS: Preset[] = [
  {
    bank: "c6",
    kind: "statement",
    delimiter: ",",
    header: [
      "Data Lançamento",
      "Data Contábil",
      "Título",
      "Descrição",
      "Entrada(R$)",
      "Saída(R$)",
      "Saldo do Dia(R$)",
    ],
    toTransaction: (c) => ({
      externalId: null,
      date: parseDmy(col(c, "Data Lançamento")),
      amount: parseMoney(col(c, "Entrada(R$)"), ".") - parseMoney(col(c, "Saída(R$)"), "."),
      description: col(c, "Título"),
      installment: null,
    }),
  },
  {
    bank: "c6",
    kind: "bill",
    delimiter: ";",
    header: [
      "Data de Compra",
      "Nome no Cartão",
      "Final do Cartão",
      "Categoria",
      "Descrição",
      "Parcela",
      "Valor (em US$)",
      "Cotação (em R$)",
      "Valor (em R$)",
    ],
    toTransaction: (c) => {
      const installment = parseInstallment(col(c, "Parcela"));
      return {
        externalId: null,
        date: installmentDate(parseDmy(col(c, "Data de Compra")), installment),
        // Bill lists purchases as positive.
        amount: -parseMoney(col(c, "Valor (em R$)"), "."),
        description: col(c, "Descrição"),
        installment,
      };
    },
  },
  {
    bank: "nubank",
    kind: "statement",
    delimiter: ",",
    header: ["Data", "Valor", "Identificador", "Descrição"],
    toTransaction: (c) => {
      const amount = parseMoney(col(c, "Valor"), ".");
      return {
        // A reversal ("Estorno") reuses the original purchase's id; the sign keeps them apart.
        externalId: `nu:${col(c, "Identificador")}:${amount < 0 ? "D" : "C"}`,
        date: parseDmy(col(c, "Data")),
        amount,
        description: col(c, "Descrição"),
        installment: null,
      };
    },
  },
  {
    bank: "nubank",
    kind: "bill",
    delimiter: ",",
    header: ["date", "title", "amount"],
    toTransaction: (c) => {
      const title = col(c, "title");
      const installment = installmentFromTitle(title);
      return {
        externalId: null,
        date: installmentDate(parseIsoDate(col(c, "date")), installment),
        // Bill lists purchases as positive.
        amount: -parseMoney(col(c, "amount"), ","),
        description: title,
        installment,
      };
    },
  },
];

function sameHeader(row: string[], header: string[]): boolean {
  return row.length === header.length && row.every((cell, i) => cell.trim() === header[i]);
}

const MAX_PREAMBLE_LINES = 20;

/** Finds the preset by its header row and returns the data rows below it. */
function detect(text: string): { preset: Preset; rows: string[][] } {
  // Some exports (C6 statement) have a free-text preamble before the header.
  const lines = text.split("\n");
  for (const preset of PRESETS) {
    const offset = lines
      .slice(0, MAX_PREAMBLE_LINES)
      .findIndex((line) => sameHeader(readCsv(line, preset.delimiter)[0] ?? [], preset.header));
    if (offset >= 0) {
      return { preset, rows: readCsv(lines.slice(offset + 1).join("\n"), preset.delimiter) };
    }
  }
  throw new CsvFormatError("Formato de CSV não reconhecido");
}

export function parseCsv(text: string): ParsedFile {
  const { preset, rows } = detect(text);
  const transactions = rows.map((row, i) => {
    if (row.length !== preset.header.length) {
      throw new CsvFormatError(`Linha ${i + 1}: esperava ${preset.header.length} colunas, veio ${row.length}`);
    }
    const cols = Object.fromEntries(preset.header.map((name, j) => [name, row[j] ?? ""]));
    try {
      return preset.toTransaction(cols);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new CsvFormatError(`Linha ${i + 1}: ${reason}`);
    }
  });

  return { format: "csv", bank: preset.bank, kind: preset.kind, transactions };
}
