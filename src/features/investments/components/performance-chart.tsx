"use client";

import { Area, AreaChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatIsoDate, formatShortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { PerformancePoint } from "../investments";

export type PerformanceMode = "balance" | "earned";

const config = {
  total: { label: "Saldo", color: "var(--primary)" },
  earned: { label: "Rendimento", color: "var(--positive-strong)" },
} satisfies ChartConfig;

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const percent = (ratio: number) =>
  `${ratio > 0 ? "+" : ratio < 0 ? "−" : ""}${Math.abs(ratio * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/** The holdings' total per recorded day, or what it earned since the range started (green or red by where it ended). */
export function PerformanceChart({ data, mode }: { data: PerformancePoint[]; mode: PerformanceMode }) {
  const key = mode === "balance" ? "total" : "earned";
  const color = mode === "balance" ? "var(--color-total)" : (data.at(-1)?.earned ?? 0) < 0 ? "var(--negative-strong)" : "var(--color-earned)";
  return (
    <ChartContainer config={config} className="aspect-auto h-44 w-full" initialDimension={{ width: 640, height: 176 }}>
      <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <defs>
          <linearGradient id={`performance-fill-${mode}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <XAxis
          dataKey="date"
          tickFormatter={formatShortDate}
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          fontSize={11}
          interval="preserveStartEnd"
          minTickGap={32}
        />
        <YAxis hide domain={mode === "balance" ? ["auto", "auto"] : [(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
        {mode === "earned" && <ReferenceLine y={0} stroke="var(--border)" />}
        <ChartTooltip
          cursor={{ stroke: "var(--border)" }}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as PerformancePoint | undefined) : undefined;
            if (!point) return null;
            return (
              <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                <p className="font-medium">{formatIsoDate(point.date)}</p>
                <p>{formatBRL(point.total)}</p>
                <p className="text-muted-foreground">
                  rendimento {signed(point.earned)} · {percent(point.twr)}
                </p>
              </div>
            );
          }}
        />
        <Area
          dataKey={key}
          type="monotone"
          stroke={color}
          strokeWidth={2}
          fill={`url(#performance-fill-${mode})`}
          baseValue={mode === "earned" ? 0 : undefined}
          dot={data.length === 1}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}
