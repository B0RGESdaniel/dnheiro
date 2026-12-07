"use client";

import { Area, ComposedChart, Line, ReferenceDot, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Money } from "@/features/privacy/components/money";

type SpendPoint = { day: number; spent: number | null; pace: number | null };

const config = {
  spent: { label: "Gasto", color: "var(--primary)" },
} satisfies ChartConfig;

/**
 * Spending accumulated through the month; hovering a day tells how far it is from an even pace over the budget.
 * `daily` runs to the last day shown (today in the current month); `days` is the month's length; `monthShort`
 * names the month on the first tick ("1 dez"). The dashed line is the even pace over the budget.
 */
export function SpendChart({ daily, days, budget, monthShort }: { daily: number[]; days: number; budget: number; monthShort: string }) {
  const last = daily.length;
  const spent = daily.at(-1) ?? 0;
  const data: SpendPoint[] = Array.from({ length: days }, (_, i) => ({
    day: i + 1,
    spent: i < last ? daily[i]! : null,
    pace: budget > 0 ? Math.round((budget * (i + 1)) / days) : null,
  }));

  return (
    <figure className="mt-3 lg:mt-7">
      <ChartContainer config={config} className="aspect-auto h-[124px] w-full lg:h-[228px]" initialDimension={{ width: 960, height: 228 }}>
        <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            tickMargin={10}
            fontSize={12}
            interval={0}
            ticks={[1, 8, 16, 24, days]}
            tickFormatter={(day: number) => (day === 1 ? `1 ${monthShort}` : String(day))}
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
            strokeWidth={1.75}
            fill="var(--color-spent)"
            fillOpacity={0.1}
            connectNulls={false}
            isAnimationActive={false}
          />
          {budget > 0 && (
            <Line
              dataKey="pace"
              type="linear"
              stroke="var(--chart-3)"
              strokeWidth={1}
              strokeDasharray="3 4"
              dot={false}
              activeDot={false}
              tooltipType="none"
              isAnimationActive={false}
            />
          )}
          {/* Today, with a soft halo. */}
          {last > 0 && <ReferenceDot x={last} y={spent} r={8} fill="var(--color-spent)" fillOpacity={0.18} stroke="none" />}
          {last > 0 && <ReferenceDot x={last} y={spent} r={4} fill="var(--color-spent)" stroke="none" />}
        </ComposedChart>
      </ChartContainer>
    </figure>
  );
}
