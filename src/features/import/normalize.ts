const INSTALLMENT_PATTERNS = [
  // "PARC 3/10", "PARCELA 03/10", "PARC. 3 DE 10", "- Parcela 2/10"
  /\s*-?\s*\bPARC(?:ELA)?\.?\s*\d{1,2}\s*(?:\/|DE)\s*\d{1,2}\b/g,
  // trailing bare "3/10"
  /\s+\d{1,2}\/\d{1,2}$/,
];

// Nubank appends counterpart documents and bank details:
// " - •••.919.227-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 720 Conta: 75414-2"
// " - 31.872.495/0001-72 - BCO C6 S.A. (0336) Agência: 1 Conta: 14897781-2"
const COUNTERPART_DETAILS = [
  /\s+-\s+[•*.\d]*\.\d{3}\.\d{3}-[•*\d]+.*$/,
  /\s+-\s+\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}.*$/,
];

export function stripDiacritics(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

/** Uppercase, no accents, no installment markers or counterpart bank details. */
export function normalizeDescription(description: string): string {
  let s = stripDiacritics(description).toUpperCase();
  for (const pattern of COUNTERPART_DETAILS) s = s.replace(pattern, "");
  for (const pattern of INSTALLMENT_PATTERNS) s = s.replace(pattern, "");
  return s.replace(/\s+/g, " ").trim();
}
