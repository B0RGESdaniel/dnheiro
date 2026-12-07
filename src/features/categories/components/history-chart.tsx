"use client";

import { Bar, Cell, ComposedChart, Line, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Money } from "@/features/privacy/components/money";

export type HistoryBar = {
  month: string;
  /** "nov". */
  label: string;
  /** Cents. */
  spent: number;
  budget: number | null;
};

const config = {
  spent: { label: "Gasto", color: "var(--bar)" },
  budget: { label: "Orçamento", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

/** Spending per month as bars, the month on screen highlighted, against the budget as a dashed step line. */
export function HistoryChart({ data, selected }: { data: HistoryBar[]; selected: string }) {
  return (
    <ChartContainer config={config} className="aspect-auto h-36 w-full" initialDimension={{ width: 320, height: 144 }}>
      <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} fontSize={11} interval="preserveStartEnd" />
        <ChartTooltip
          cursor={{ fill: "var(--sunken)" }}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as HistoryBar | undefined) : undefined;
            if (!point) return null;
            return (
              <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                <p className="font-medium">{point.label}</p>
                <p>gasto <Money cents={point.spent} /></p>
                {point.budget !== null && <p className="text-muted-foreground">orçado <Money cents={point.budget} /></p>}
              </div>
            );
          }}
        />
        <Bar dataKey="spent" radius={4} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.month} fill={d.month === selected ? "var(--color-spent)" : "var(--bar-soft)"} />
          ))}
        </Bar>
        <Line dataKey="budget" type="step" stroke="var(--color-budget)" strokeDasharray="4 4" strokeWidth={1.25} dot={false} connectNulls={false} isAnimationActive={false} />
      </ComposedChart>
    </ChartContainer>
  );
}
