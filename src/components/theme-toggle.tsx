"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

/**
 * Follows the system until clicked, then flips between light and dark.
 * The icon and label come from the `.dark` class (CSS), so the server render
 * never depends on the theme and there is nothing to hydrate differently.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs"
    >
      <Moon className="size-3.5 dark:hidden" aria-hidden />
      <Sun className="hidden size-3.5 dark:block" aria-hidden />
      <span className="dark:hidden">Tema escuro</span>
      <span className="hidden dark:inline">Tema claro</span>
    </button>
  );
}
