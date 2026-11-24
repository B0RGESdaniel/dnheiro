import { isValidIsoDate } from "@/lib/dates";
import { parseMoney } from "@/lib/money";
import type { ParsedFile, RawTransaction } from "../types";

export class OfxFormatError extends Error {}

export function looksLikeOfx(text: string): boolean {
  return /OFXHEADER|<OFX>/i.test(text.slice(0, 2000));
}

/**
 * Reads a tag value in both OFX 1.x SGML (`<TRNAMT>-10.00` with no closing tag)
 * and OFX 2.x XML (`<TRNAMT>-10.00</TRNAMT>`).
 */
function tag(block: string, name: string): string | null {
  const m = new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(block);
  const value = m?.[1]?.trim();
  return value ? decodeEntities(value) : null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** "20261003120000[-3:BRT]" → "2026-10-03". The date part is already local to the bank. */
function parseOfxDate(value: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(value);
  const iso = m ? `${m[1]}-${m[2]}-${m[3]}` : "";
  if (!isValidIsoDate(iso)) throw new OfxFormatError(`Data inválida: "${value}"`);
  return iso;
}

/** Brazilian banks sometimes emit "-12,90" instead of "-12.90". */
function parseOfxAmount(value: string): number {
  return parseMoney(value, value.includes(",") && !value.includes(".") ? "," : ".");
}

export function parseOfx(text: string): ParsedFile {
  if (!looksLikeOfx(text)) throw new OfxFormatError("Arquivo não é OFX");

  const kind = /<CCSTMTRS>/i.test(text) ? "bill" : "statement";
  const blocks = text.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0] ?? b);

  const transactions: RawTransaction[] = blocks.map((block, i) => {
    const posted = tag(block, "DTPOSTED");
    const amount = tag(block, "TRNAMT");
    const description = tag(block, "MEMO") ?? tag(block, "NAME");
    if (!posted || !amount || !description) {
      throw new OfxFormatError(`Transação ${i + 1}: faltando DTPOSTED, TRNAMT ou MEMO/NAME`);
    }
    return {
      externalId: tag(block, "FITID"),
      date: parseOfxDate(posted),
      amount: parseOfxAmount(amount),
      description,
      installment: null,
    };
  });

  return { format: "ofx", bank: "generic", kind, transactions };
}
