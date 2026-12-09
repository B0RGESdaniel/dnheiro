import type { ReactNode } from "react";

const TONES = {
  brand: "bg-brand-soft",
  warning: "bg-warning-soft",
} as const;

/** A question or warning inside a panel (DESIGN.md, Callout): one shape for all; its buttons are size sm, outline or default, with no overrides. */
export function Callout({ tone = "brand", className, children }: { tone?: keyof typeof TONES; className?: string; children: ReactNode }) {
  return <div className={`space-y-2.5 rounded-xl p-3.5 text-sm ${TONES[tone]} ${className ?? ""}`}>{children}</div>;
}
