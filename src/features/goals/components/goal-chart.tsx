"use client";

import { usePrivacy } from "@/features/privacy/use-privacy";
import { maskMoney } from "@/features/privacy/privacy";
import { ComposedChart, Line, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatBRL } from "@/lib/money";
import { Money } from "@/features/privacy/components/money";

export type GoalChartPoint = {
  month: string;
  /** "nov/26". */
  label: string;
  /** What it had (past and current month). */
  saved: number | null;
  /** The path from today to the target (current month on). */
  plan: number | null;
};

/** Saved per month as a solid line, then a dashed line from today to the target at the end. */
export function GoalChart({ data, target, color }: { data: GoalChartPoint[]; target: number; color: string }) {
  const config = {
    saved: { label: "Guardado", color },
    plan: { label: "Caminho", color },
  } satisfies ChartConfig;
  const hidden = usePrivacy();
  return (
    <ChartContainer config={config} className="aspect-auto h-36 w-full" initialDimension={{ width: 320, height: 144 }}>
      <ComposedChart data={data} margin={{ top: 14, right: 6, bottom: 0, left: 6 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} fontSize={11} interval="preserveStartEnd" minTickGap={24} />
        <YAxis hide domain={[0, target]} />
        <ReferenceLine
          y={target}
          stroke="var(--border)"
          label={{ value: hidden ? maskMoney(target, "brl") : formatBRL(target), position: "insideTopRight", fontSize: 10, fill: "var(--muted-foreground)", dy: -12 }}
        />
        <ChartTooltip
          cursor={{ stroke: "var(--border)" }}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as GoalChartPoint | undefined) : undefined;
            if (!point) return null;
            return (
              <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                <p className="font-medium">{point.label}</p>
                {point.saved !== null && <p>guardado <Money cents={point.saved} /></p>}
                {point.saved === null && point.plan !== null && <p className="text-muted-foreground">no caminho <Money cents={point.plan} /></p>}
              </div>
            );
          }}
        />
        <Line dataKey="plan" stroke="var(--color-plan)" strokeDasharray="4 4" strokeWidth={1.5} strokeOpacity={0.8} dot={false} isAnimationActive={false} />
        <Line dataKey="saved" stroke="var(--color-saved)" strokeWidth={2.2} dot={data.filter((d) => d.saved !== null).length === 1} isAnimationActive={false} />
      </ComposedChart>
    </ChartContainer>
  );
}
