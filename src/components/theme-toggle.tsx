"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

/**
 * Follows the system until clicked, then flips between light and dark.
 * The icon and label come from the `.dark` class (CSS), so the server render
 * never depends on the theme and there is nothing to hydrate differently.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="outline"
      size="xs"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon className="size-3.5 dark:hidden" aria-hidden />
      <Sun className="hidden size-3.5 dark:block" aria-hidden />
      <span className="dark:hidden">Tema escuro</span>
      <span className="hidden dark:inline">Tema claro</span>
    </Button>
  );
}
