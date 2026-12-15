"use client";

import { Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatIsoDate, formatShortDate } from "@/lib/dates";
import type { BalancePoint } from "../net-worth";
import { Money } from "@/features/privacy/components/money";

const config = { balance: { label: "Saldo", color: "var(--primary)" } } satisfies ChartConfig;

/** One balance over time: a bare sparkline in lists, with dates and a tooltip in the panel. */
export function BalanceChart({ data, sparkline = false }: { data: BalancePoint[]; sparkline?: boolean }) {
  if (sparkline) {
    return (
      // Fixed size, no ResponsiveContainer: the row hides it on the phone, where measuring would give 0×0.
      <LineChart width={96} height={28} data={data} margin={{ top: 2, right: 2, bottom: 2, left: 2 }} aria-hidden>
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Line dataKey="balance" type="monotone" stroke="var(--bar-muted)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
      </LineChart>
    );
  }
  return (
    <ChartContainer config={config} className="aspect-auto h-28 w-full" initialDimension={{ width: 320, height: 112 }}>
      <LineChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
        <XAxis
          dataKey="date"
          tickFormatter={formatShortDate}
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          fontSize={11}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis hide domain={["auto", "auto"]} />
        <ChartTooltip
          cursor={{ stroke: "var(--border)" }}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as BalancePoint | undefined) : undefined;
            if (!point) return null;
            return (
              <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                <p className="font-medium">{formatIsoDate(point.date)}</p>
                <p><Money cents={point.balance} /></p>
              </div>
            );
          }}
        />
        <Line dataKey="balance" type="monotone" stroke="var(--color-balance)" strokeWidth={2} dot={data.length === 1} isAnimationActive={false} />
      </LineChart>
    </ChartContainer>
  );
}
