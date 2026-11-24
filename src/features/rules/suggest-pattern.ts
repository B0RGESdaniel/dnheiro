/**
 * Suggests a "contains" pattern from a normalized description by dropping the
 * volatile tail (transaction codes, store numbers, timestamps).
 *   "TICKETM*C68E0E128D164"     → "TICKETM*"
 *   "VIVO RJ LJ J176"           → "VIVO RJ LJ"
 *   "99NEGOCIA 02NOV 13H17M"    → "99NEGOCIA"
 *   "COMPRA NO DEBITO - RAIA3326" → "COMPRA NO DEBITO - RAIA"
 */
export function suggestPattern(normalizedDescription: string): string {
  const tokens = normalizedDescription.split(" ").filter(Boolean);
  const [first, ...rest] = tokens;
  if (!first) return "";

  const kept = [first.replace(/(\*)[A-Z0-9]*\d[A-Z0-9]*$/, "$1")];
  for (const token of rest) {
    if (!/\d/.test(token)) {
      kept.push(token);
      continue;
    }
    // "RAIA3326" → "RAIA"; a token that is mostly code ends the pattern.
    const prefix = /^([A-Z]{3,})\d+$/.exec(token)?.[1];
    if (prefix) kept.push(prefix);
    break;
  }
  return kept.join(" ").replace(/[\s-]+$/, "");
}
