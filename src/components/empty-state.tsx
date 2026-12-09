import type { ReactNode } from "react";

/** A list with nothing in it (DESIGN.md): one muted caption line, a whole sentence that names what is missing. Spacing comes from the caller. */
export function EmptyState({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={`text-caption text-muted-foreground ${className ?? ""}`}>{children}</p>;
}
