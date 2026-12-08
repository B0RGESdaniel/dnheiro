import type { ReactNode } from "react";
import { ColorDot } from "@/components/color-dot";

/**
 * A category as a pill tinted with its color: faint fill, thin outline, the name in a lightened tint.
 * Mixed with transparent so it sits on any background (a selected row, a menu). Without a color it falls back to
 * a hollow dot and the name, like "Sem categoria".
 */
export function ColorPill({ color, children }: { color: string | null | undefined; children: ReactNode }) {
  if (!color) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <ColorDot color={null} className="size-2" />
        <span className="truncate">{children}</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex max-w-full min-w-0 items-center rounded-full border px-2 leading-5"
      style={{
        backgroundColor: `color-mix(in oklab, ${color} 10%, transparent)`,
        borderColor: `color-mix(in oklab, ${color} 35%, transparent)`,
        color: `color-mix(in oklab, ${color} 62%, white)`,
      }}
    >
      <span className="truncate">{children}</span>
    </span>
  );
}
