import type { ReactNode } from "react";
import { maskMoney } from "@/features/privacy/privacy";
import { formatBRL } from "@/lib/money";

export type GaugeTone = "brand" | "positive" | "warning" | "negative";

type Side = {
  /** Null shows a dash (nothing to compare against). */
  cents: number | null;
  label: ReactNode;
};

const TONE: Record<GaugeTone, string> = {
  brand: "var(--primary)",
  positive: "var(--positive)",
  warning: "var(--warning)",
  negative: "var(--negative)",
};

const ARC = "M14 64 A48 48 0 0 1 110 64";

/**
 * A summary card's body: the month's figure on the left, a half-circle gauge in the
 * middle and the total on the right, both inset from the card's sides. On the phone the gauge goes
 * on top and the figures under its ends.
 * `fill` is in % (clamped to 0–100); the tone is the accent unless the figure has a status.
 */
export function GaugeSummary({ left, right, fill, tone = "brand", label }: { left: Side; right: Side; fill: number; tone?: GaugeTone; label: string }) {
  const value = Math.max(0, Math.min(100, Number.isFinite(fill) ? fill : 0));
  return (
    <div className="grid grid-cols-2 items-center gap-x-4 gap-y-3.5 tabular-nums sm:grid-cols-[1fr_auto_1fr] sm:gap-x-6 sm:px-[8%]">
      <Figure side={left} className="text-left" />
      <svg viewBox="0 0 124 72" role="img" aria-label={`${label}: ${Math.round(value)}%`} className="order-first col-span-2 w-40 justify-self-center sm:order-none sm:col-span-1 sm:w-[180px]">
        <path d={ARC} fill="none" stroke="var(--bar-soft)" strokeWidth={16} strokeLinecap="round" />
        {value > 0 && <path d={ARC} pathLength={100} fill="none" stroke={TONE[tone]} strokeWidth={16} strokeLinecap="round" strokeDasharray={`${value} 100`} />}
      </svg>
      <Figure side={right} className="text-right" />
    </div>
  );
}

/** "R$ 1.589,41" with the cents smaller, and its label under it. */
function Figure({ side, className }: { side: Side; className: string }) {
  let figure: ReactNode = "—";
  if (side.cents !== null) {
    const text = formatBRL(side.cents);
    const comma = text.lastIndexOf(",");
    figure = (
      <>
        <span className="privacy:hidden">
          {text.slice(0, comma)}
          <span className="text-lg text-muted-foreground">{text.slice(comma)}</span>
        </span>
        <span className="hidden privacy:inline">{maskMoney(side.cents, "brl")}</span>
      </>
    );
  }
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="t-figure-sm max-sm:text-2xl">{figure}</p>
      <p className="mt-1.5 t-caption text-soft">{side.label}</p>
    </div>
  );
}

