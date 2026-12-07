"use client";

import { Area, AreaChart, Bar, BarChart, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatIsoDate, formatShortDate, formatYearMonth } from "@/lib/dates";
import type { BucketUnit, EarningsBucket, PerformancePoint } from "../investments";
import { Money } from "@/features/privacy/components/money";

export type PerformanceMode = "balance" | "earned";

const config = {
  total: { label: "Saldo", color: "var(--primary)" },
  earned: { label: "Rendimento", color: "var(--positive-strong)" },
} satisfies ChartConfig;

const signed = (cents: number) => (
  <>
    {cents > 0 && "+"}
    <Money cents={cents} />
  </>
);
const percent = (ratio: number) =>
  `${ratio > 0 ? "+" : ratio < 0 ? "−" : ""}${Math.abs(ratio * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const toneOf = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "");

const TOOLTIP = "rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums";
const SIZE = { className: "aspect-auto h-44 w-full", initialDimension: { width: 640, height: 176 } };

/** The holdings' total per recorded day, as an area. */
export function InvestedChart({ data }: { data: PerformancePoint[] }) {
  return (
    <ChartContainer config={config} {...SIZE}>
      <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <defs>
          <linearGradient id="performance-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-total)" stopOpacity={0.18} />
            <stop offset="100%" stopColor="var(--color-total)" stopOpacity={0.02} />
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
        <YAxis hide domain={["auto", "auto"]} />
        <ChartTooltip
          cursor={{ stroke: "var(--border)" }}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as PerformancePoint | undefined) : undefined;
            if (!point) return null;
            return (
              <div className={TOOLTIP}>
                <p className="font-medium">{formatIsoDate(point.date)}</p>
                <p><Money cents={point.total} /></p>
                <p className={toneOf(point.earned)}>
                  rendimento {signed(point.earned)} · {percent(point.twr)}
                </p>
              </div>
            );
          }}
        />
        <Area
          dataKey="total"
          type="monotone"
          stroke="var(--color-total)"
          strokeWidth={2}
          fill="url(#performance-fill)"
          dot={data.length === 1}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}

function bucketLabel(start: string, unit: BucketUnit): string {
  if (unit === "day") return formatIsoDate(start);
  if (unit === "week") return `semana de ${formatShortDate(start)}`;
  return formatYearMonth(start.slice(0, 7));
}

/** What each day, week or month earned: green up, red down; the running one lighter. */
export function EarningsChart({ data, unit }: { data: EarningsBucket[]; unit: BucketUnit }) {
  return (
    <ChartContainer config={config} {...SIZE}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <XAxis
          dataKey="start"
          tickFormatter={(start: string) => (unit === "month" ? formatYearMonth(start.slice(0, 7)).slice(0, 3) : formatShortDate(start))}
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          fontSize={11}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis hide domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
        <ReferenceLine y={0} stroke="var(--border)" />
        <ChartTooltip
          cursor={{ fill: "var(--sunken)" }}
          content={({ active, payload }) => {
            const bucket = active ? (payload?.[0]?.payload as EarningsBucket | undefined) : undefined;
            if (!bucket) return null;
            return (
              <div className={TOOLTIP}>
                <p className="font-medium capitalize">{bucketLabel(bucket.start, unit)}</p>
                <p>
                  <span className={toneOf(bucket.earned)}>rendeu {signed(bucket.earned)}</span> · {percent(bucket.ret)}
                </p>
                {bucket.ongoing && <p className="text-muted-foreground">até hoje</p>}
              </div>
            );
          }}
        />
        <Bar dataKey="earned" radius={2} maxBarSize={36} isAnimationActive={false}>
          {data.map((b) => (
            <Cell
              key={b.start}
              fill={b.earned < 0 ? "var(--negative-strong)" : "var(--color-earned)"}
              fillOpacity={b.ongoing && unit !== "day" ? 0.45 : 1}
            />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
