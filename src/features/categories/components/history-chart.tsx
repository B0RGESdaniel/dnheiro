"use client";

import { Bar, Cell, ComposedChart, DefaultZIndexes, usePlotArea, useYAxisScale, XAxis, YAxis, ZIndexLayer, type XAxisTickContentProps } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { maskMoney } from "@/features/privacy/privacy";
import { usePrivacy } from "@/features/privacy/use-privacy";
import { formatBRL } from "@/lib/money";
import { budgetStatus, type BudgetStatus } from "../bar";

export type HistoryBar = {
  month: string;
  /** "N". */
  label: string;
  /** Cents. */
  spent: number;
  budget: number | null;
};

const config = {
  spent: { label: "Gasto", color: "var(--bar-muted)" },
  budget: { label: "Orçamento", color: "var(--foreground)" },
} satisfies ChartConfig;

const STATUS_FILL: Record<BudgetStatus, string> = {
  under: "var(--positive)",
  near: "var(--warning)",
  over: "var(--destructive)",
};

const BAR_WIDTH = 14;

/** Room on the right for the budget tag. */
const TAG_ROOM = 88;

/**
 * Spending per month as bars colored against that month's budget (green below, orange from 85%,
 * red past it), the budget as a step line across the whole chart ending in a tag with its latest
 * value. A month without spending is a dash on the baseline. The month on screen is the bold label.
 */
export function HistoryChart({ data, selected }: { data: HistoryBar[]; selected: string }) {
  const hasBudget = data.some((d) => d.budget !== null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.spent, d.budget ?? 0)));
  return (
    <ChartContainer config={config} className="aspect-auto h-36 w-full" initialDimension={{ width: 320, height: 144 }}>
      <ComposedChart data={data} margin={{ top: 10, right: hasBudget ? TAG_ROOM : 4, bottom: 0, left: 4 }}>
        <XAxis
          dataKey="month"
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          interval={0}
          tick={({ x, y, payload }: XAxisTickContentProps) => {
            const isSelected = payload.value === selected;
            return (
              <text x={x} y={y} dy={8} textAnchor="middle" fontSize={11} fontWeight={isSelected ? 600 : 400} fill={isSelected ? "var(--foreground)" : "var(--muted-foreground)"}>
                {data[payload.index]?.label}
              </text>
            );
          }}
        />
        <YAxis hide domain={[0, max]} />
        <Bar dataKey="spent" barSize={BAR_WIDTH} radius={BAR_WIDTH / 2} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.month} fill={d.budget === null ? "var(--color-spent)" : STATUS_FILL[budgetStatus(d.spent, d.budget)]} />
          ))}
        </Bar>
        <EmptyMonths data={data} />
        {hasBudget && <BudgetLine data={data} />}
      </ComposedChart>
    </ChartContainer>
  );
}

/** A dash on the baseline for each month without spending, so the axis keeps its rhythm. */
function EmptyMonths({ data }: { data: HistoryBar[] }) {
  const area = usePlotArea();
  const yScale = useYAxisScale();
  if (!area || !yScale) return null;
  const y = yScale(0);
  if (y === undefined) return null;
  const step = area.width / data.length;
  return (
    <g pointerEvents="none">
      {data.map((d, i) =>
        d.spent > 0 ? null : (
          <line key={d.month} x1={area.x + (i + 0.5) * step - BAR_WIDTH / 2} x2={area.x + (i + 0.5) * step + BAR_WIDTH / 2} y1={y - 1} y2={y - 1} stroke="var(--bar-muted)" strokeOpacity={0.5} strokeWidth={2} strokeLinecap="round" />
        ),
      )}
    </g>
  );
}

/**
 * The budget as a step line: each month's budget spans its whole column, so the line runs from the
 * chart's left edge to its right edge, where a tag points at the latest budget.
 */
function BudgetLine({ data }: { data: HistoryBar[] }) {
  const area = usePlotArea();
  const yScale = useYAxisScale();
  const hidden = usePrivacy();
  if (!area || !yScale) return null;
  const step = area.width / data.length;
  // A month without a budget (before the history starts, or a gap) takes the nearest earlier one,
  // and the months before the first budget take that first one, so the line spans the whole chart.
  let carried = data.find((d) => d.budget !== null)?.budget ?? null;
  const segments: string[] = [];
  for (const [i, d] of data.entries()) {
    if (d.budget !== null) carried = d.budget;
    const y = carried === null ? undefined : yScale(carried);
    if (y === undefined) continue;
    const x0 = area.x + i * step;
    segments.push(`${segments.length === 0 ? "M" : "L"}${x0},${y} L${x0 + step},${y}`);
  }
  const last = data.findLast((d) => d.budget !== null)?.budget;
  const lastY = last == null ? undefined : yScale(last);
  const text = last == null ? "" : hidden ? maskMoney(last, "brl") : formatBRL(last);
  const tagX = area.x + area.width + 2;
  const tagW = text.length * 7 + 14;
  return (
    <ZIndexLayer zIndex={DefaultZIndexes.line}>
      <g pointerEvents="none">
        <path d={segments.join(" ")} fill="none" stroke="var(--foreground)" strokeOpacity={0.8} strokeWidth={1.25} />
        {lastY !== undefined && (
          <g>
            <path
              d={`M${tagX},${lastY} L${tagX + 7},${lastY - 11} H${tagX + 7 + tagW} a3,3 0 0 1 3,3 V${lastY + 8} a3,3 0 0 1 -3,3 H${tagX + 7} Z`}
              fill="var(--foreground)"
            />
            <text x={tagX + 7 + tagW / 2} y={lastY} dy={4} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--background)" className="tabular-nums">
              {text}
            </text>
          </g>
        )}
      </g>
    </ZIndexLayer>
  );
}
