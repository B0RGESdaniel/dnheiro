"use client";

import { Area, ComposedChart, Line, ReferenceDot, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatBRL } from "@/lib/money";

type SpendPoint = { day: number; spent: number | null; pace: number | null };

const config = {
  spent: { label: "Gasto", color: "var(--primary)" },
  pace: { label: "Ritmo do orçado", color: "var(--faint)" },
} satisfies ChartConfig;

/**
 * Spending accumulated through the month against an even pace over the budget.
 * `daily` runs to the last day shown (today in the current month); `days` is the month's length.
 */
export function SpendChart({ daily, days, budget }: { daily: number[]; days: number; budget: number }) {
  const last = daily.length;
  const spent = daily.at(-1) ?? 0;
  const paceOf = (day: number) => (budget > 0 ? Math.round((budget * day) / days) : null);
  const data: SpendPoint[] = Array.from({ length: days }, (_, i) => ({
    day: i + 1,
    spent: i < last ? daily[i]! : null,
    pace: paceOf(i + 1),
  }));
  const pace = paceOf(last);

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
            content={({ active, payload }) => {
              const point = active ? (payload?.[0]?.payload as SpendPoint | undefined) : undefined;
              if (!point) return null;
              return (
                <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                  <p className="font-medium">dia {point.day}</p>
                  {point.spent !== null && <p>gasto {formatBRL(point.spent)}</p>}
                  {point.pace !== null && <p className="text-muted-foreground">ritmo {formatBRL(point.pace)}</p>}
                </div>
              );
            }}
          />
          <Line dataKey="pace" type="linear" stroke="var(--color-pace)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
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
      <figcaption className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-3.5 bg-primary" />
          gasto <b className="font-medium text-foreground tabular-nums">{formatBRL(spent)}</b>
        </span>
        {pace !== null && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-3.5 bg-faint" />
            {last < days ? "ritmo do orçado até hoje" : "orçado"} <span className="tabular-nums">{formatBRL(pace)}</span>
          </span>
        )}
      </figcaption>
    </figure>
  );
}
