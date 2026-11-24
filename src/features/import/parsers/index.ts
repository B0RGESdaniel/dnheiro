import type { ParsedFile } from "../types";
import { parseCsv } from "./csv";
import { decodeFile } from "./decode";
import { looksLikeOfx, parseOfx } from "./ofx";

export { CsvFormatError } from "./csv";
export { OfxFormatError } from "./ofx";

/** Detects OFX vs. a known CSV layout and parses it. */
export function parseStatementFile(bytes: Uint8Array): ParsedFile {
  const text = decodeFile(bytes);
  return looksLikeOfx(text) ? parseOfx(text) : parseCsv(text);
}
