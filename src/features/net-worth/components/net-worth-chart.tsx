"use client";

import { Area, AreaChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatIsoDate, formatShortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { NetWorthPoint } from "../net-worth";

const config = { netWorth: { label: "Patrimônio", color: "var(--primary)" } } satisfies ChartConfig;

/** Net worth per recorded day as an area, with assets and debts in the tooltip. */
export function NetWorthChart({ data }: { data: NetWorthPoint[] }) {
  return (
    <ChartContainer config={config} className="aspect-auto h-44 w-full" initialDimension={{ width: 640, height: 176 }}>
      <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <defs>
          <linearGradient id="net-worth-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-netWorth)" stopOpacity={0.18} />
            <stop offset="100%" stopColor="var(--color-netWorth)" stopOpacity={0.02} />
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
            const point = active ? (payload?.[0]?.payload as NetWorthPoint | undefined) : undefined;
            if (!point) return null;
            return (
              <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                <p className="font-medium">{formatIsoDate(point.date)}</p>
                <p>patrimônio {formatBRL(point.netWorth)}</p>
                <p className="text-muted-foreground">
                  ativos {formatBRL(point.assets)} · dívidas {formatBRL(point.debts)}
                </p>
              </div>
            );
          }}
        />
        <Area
          dataKey="netWorth"
          type="monotone"
          stroke="var(--color-netWorth)"
          strokeWidth={2}
          fill="url(#net-worth-fill)"
          dot={data.length === 1}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}
