/** Decodes file bytes: UTF-8 (BOM stripped) or, if invalid, Windows-1252 (common in OFX). */
export function decodeFile(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}
