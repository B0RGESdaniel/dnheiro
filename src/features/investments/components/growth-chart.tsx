"use client";

import { Bar, BarChart, Cell, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { GrowthBar } from "../investments";

const config = {
  base: { label: "Aportes líquidos", color: "var(--bar)" },
  gain: { label: "Rendimento", color: "var(--positive-strong)" },
  loss: { label: "Perda", color: "var(--negative-strong)" },
} satisfies ChartConfig;

type Point = GrowthBar & { label: string; base: number; gain: number; loss: number };

/** Bars per month: money put in at the bottom, what it earned on top (a loss shows in red above the balance). */
export function GrowthChart({ bars }: { bars: GrowthBar[] }) {
  const data: Point[] = bars.map((b) => ({
    ...b,
    label: formatYearMonth(b.month).slice(0, 3),
    base: Math.min(b.contributed, b.total),
    gain: Math.max(0, b.growth),
    loss: Math.max(0, -b.growth),
  }));
  return (
    <ChartContainer config={config} className="aspect-auto h-48 w-full" initialDimension={{ width: 640, height: 192 }}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} fontSize={11} interval="preserveStartEnd" />
        <ChartTooltip
          cursor={{ fill: "var(--sunken)" }}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined;
            if (!point) return null;
            return (
              <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                <p className="font-medium capitalize">{formatYearMonth(point.month)}</p>
                <p>{formatBRL(point.total)}</p>
                {point.rebuilt ? (
                  <p className="text-muted-foreground">reconstruído pelas compras e vendas</p>
                ) : (
                  <p className="text-muted-foreground">
                    aportes {formatBRL(point.contributed)} · rendimento {formatBRL(point.growth)}
                  </p>
                )}
              </div>
            );
          }}
        />
        <Bar dataKey="base" stackId="total" isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.month} fill={d.rebuilt ? "var(--bar-soft)" : "var(--color-base)"} />
          ))}
        </Bar>
        <Bar dataKey="gain" stackId="total" fill="var(--color-gain)" isAnimationActive={false} />
        <Bar dataKey="loss" stackId="total" fill="var(--color-loss)" fillOpacity={0.4} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}
