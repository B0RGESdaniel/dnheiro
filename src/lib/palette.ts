/** The colors offered for accounts, categories, tags and goals: eight hues, dark tone then light tone. */
export const PALETTE = [
  { name: "Vermelho", hex: "#dc2626" },
  { name: "Laranja", hex: "#ea580c" },
  { name: "Âmbar", hex: "#d97706" },
  { name: "Verde", hex: "#16a34a" },
  { name: "Turquesa", hex: "#0d9488" },
  { name: "Azul", hex: "#0284c7" },
  { name: "Violeta", hex: "#7c3aed" },
  { name: "Rosa", hex: "#db2777" },
  { name: "Vermelho claro", hex: "#fca5a5" },
  { name: "Laranja claro", hex: "#fdba74" },
  { name: "Âmbar claro", hex: "#fcd34d" },
  { name: "Verde claro", hex: "#86efac" },
  { name: "Turquesa claro", hex: "#5eead4" },
  { name: "Azul claro", hex: "#7dd3fc" },
  { name: "Violeta claro", hex: "#c4b5fd" },
  { name: "Rosa claro", hex: "#f9a8d4" },
] as const;

/** What a new account, category, tag or goal starts with. */
export const DEFAULT_COLOR = "#0284c7";

export function inPalette(color: string): boolean {
  const lower = color.toLowerCase();
  return PALETTE.some((c) => c.hex === lower);
}
