"use client";

import { Area, ComposedChart, ReferenceDot, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Money } from "@/features/privacy/components/money";

type SpendPoint = { day: number; spent: number | null; pace: number | null };

const config = {
  spent: { label: "Gasto", color: "var(--primary)" },
} satisfies ChartConfig;

/**
 * Spending accumulated through the month; hovering a day tells how far it is from an even pace over the budget.
 * `daily` runs to the last day shown (today in the current month); `days` is the month's length.
 */
export function SpendChart({ daily, days, budget }: { daily: number[]; days: number; budget: number }) {
  const last = daily.length;
  const spent = daily.at(-1) ?? 0;
  const data: SpendPoint[] = Array.from({ length: days }, (_, i) => ({
    day: i + 1,
    spent: i < last ? daily[i]! : null,
    pace: budget > 0 ? Math.round((budget * (i + 1)) / days) : null,
  }));

  return (
    <figure className="mt-3">
      <ChartContainer config={config} className="aspect-auto h-40 w-full" initialDimension={{ width: 480, height: 160 }}>
        <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            tickMargin={6}
            fontSize={11}
            ticks={[1, Math.ceil(days / 2), days]}
          />
          <ChartTooltip
            cursor={{ stroke: "var(--border)" }}
            content={
              <ChartTooltipContent
                hideLabel
                className="min-w-0"
                formatter={(value, _name, item) => {
                  const { pace } = item.payload as SpendPoint;
                  if (pace === null) return <span className="tabular-nums"><Money cents={Number(value)} /></span>;
                  const diff = Number(value) - pace;
                  return (
                    <span className={`tabular-nums ${diff > 0 ? "text-negative" : ""}`}>
                      <Money cents={Math.abs(diff)} /> {diff > 0 ? "acima" : "abaixo"}
                    </span>
                  );
                }}
              />
            }
          />
          <Area
            dataKey="spent"
            type="linear"
            stroke="var(--color-spent)"
            strokeWidth={2}
            fill="var(--color-spent)"
            fillOpacity={0.08}
            connectNulls={false}
            isAnimationActive={false}
          />
          {last > 0 && <ReferenceDot x={last} y={spent} r={4} fill="var(--color-spent)" stroke="none" />}
        </ComposedChart>
      </ChartContainer>
    </figure>
  );
}
