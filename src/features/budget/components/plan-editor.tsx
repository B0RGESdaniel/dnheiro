"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

type Panel = "carry" | "income" | "fixed";

/**
 * The month strip: the Vindo de, Renda and Fixos tiles look like buttons and open their panel
 * under the tiles, one at a time. The other tiles come from the server as they are.
 */
export function PlanStrip({
  carry,
  income,
  fixed,
  rest,
  bar,
}: {
  /** Absent for months too far ahead to know. */
  carry?: { tile: ReactNode; panel: ReactNode };
  income: { tile: ReactNode; panel: ReactNode };
  fixed: { tile: ReactNode; panel: ReactNode };
  rest: ReactNode;
  bar: ReactNode;
}) {
  const [open, setOpen] = useState<Panel | null>(null);
  const panels: [Panel, ReactNode][] = [
    ["carry", carry?.panel],
    ["income", income.panel],
    ["fixed", fixed.panel],
  ];
  const toggle = (which: Panel, tile: ReactNode) => (
    <button
      type="button"
      aria-expanded={open === which}
      aria-controls={`plan-${which}`}
      onClick={() => setOpen(open === which ? null : which)}
      className="group rounded-lg border border-border bg-sunken px-2.5 py-2 text-left hover:border-[color-mix(in_oklch,var(--primary)_40%,var(--border))] aria-expanded:border-[color-mix(in_oklch,var(--primary)_45%,var(--border))] aria-expanded:bg-brand-soft"
    >
      {tile}
      <span className="mt-1.5 inline-flex items-center gap-0.5 text-xs font-medium text-primary">
        {open === which ? "esconder detalhes" : "ver detalhes"}
        <ChevronDown aria-hidden className="size-3.5 transition-transform group-aria-expanded:rotate-180" />
      </span>
    </button>
  );
  return (
    <section aria-label="Resumo do mês" className="card">
      <div
        className={`grid grid-cols-2 gap-1.5 ${carry ? "lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr]" : "lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]"}`}
      >
        {carry && (
          <>
            {toggle("carry", carry.tile)}
            <Op>+</Op>
          </>
        )}
        {toggle("income", income.tile)}
        <Op>−</Op>
        {toggle("fixed", fixed.tile)}
        {rest}
      </div>
      {bar}
      {panels.map(
        ([key, panel]) =>
          panel && (
            <div key={key} id={`plan-${key}`} hidden={open !== key} className="mt-4 border-t border-divider pt-1">
              {panel}
            </div>
          ),
      )}
    </section>
  );
}

export function Op({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden className="hidden self-center text-lg text-faint lg:block">
      {children}
    </span>
  );
}
