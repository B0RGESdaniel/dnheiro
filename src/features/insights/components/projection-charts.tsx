"use client";

import { Bar, BarChart, ComposedChart, Line, ReferenceDot, ReferenceLine, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Money } from "@/features/privacy/components/money";
import { Box } from "./chart-box";
import { ChartTable } from "./chart-table";

const AXIS = { tickLine: false, axisLine: { stroke: "var(--border)" }, tickMargin: 8, fontSize: 12 } as const;
const BAR = 22;

export type BalanceRow = { date: string; label: string; past: number | null; scenario: number | null };
export type BalanceLow = { date: string; balance: number; tone: "negative" | "warning" | "plain"; label: string };

const LOW_FILL = { negative: "var(--negative)", warning: "var(--warning)", plain: "var(--card)" } as const;

/** The real checking balance (solid) up to today, then the scenario (dashed); each month's lowest point marked. */
export function BalanceChart({ data, lows, ticks, today }: { data: BalanceRow[]; lows: BalanceLow[]; ticks: string[]; today: string }) {
  const config = { past: { label: "Saldo", color: "var(--primary)" }, scenario: { label: "Cenário", color: "var(--primary)" } } satisfies ChartConfig;
  const todayRow = data.find((d) => d.date === today);
  return (
    <ChartContainer config={config} className="aspect-auto h-[200px] w-full lg:h-[240px]" initialDimension={{ width: 1200, height: 240 }}>
      <ComposedChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: 8 }}>
        <XAxis dataKey="date" {...AXIS} ticks={ticks} interval={0} tickFormatter={(d: string) => data.find((r) => r.date === d)?.label ?? ""} />
        <YAxis hide domain={["auto", "auto"]} />
        <ReferenceLine y={0} stroke="var(--input)" />
        <ChartTooltip
          cursor={{ stroke: "var(--border)" }}
          content={({ active, payload }: TooltipContentProps) => {
            const p = active ? (payload?.[0]?.payload as BalanceRow | undefined) : undefined;
            if (!p) return null;
            const v = p.past ?? p.scenario;
            if (v === null) return null;
            return (
              <Box
                title={new Date(`${p.date}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" })}
                rows={[{ color: "var(--primary)", dashed: p.past === null, name: p.past === null ? "Cenário" : "Saldo", value: <Money cents={v} /> }]}
              />
            );
          }}
        />
        <Line dataKey="past" type="linear" stroke="var(--color-past)" strokeWidth={1.75} dot={false} connectNulls={false} isAnimationActive={false} />
        <Line dataKey="scenario" type="linear" stroke="var(--color-scenario)" strokeWidth={1.75} strokeDasharray="5 4" strokeOpacity={0.85} dot={false} connectNulls={false} isAnimationActive={false} />
        {lows.map((l) => (
          <ReferenceDot key={l.date} x={l.date} y={l.balance} r={4} fill={LOW_FILL[l.tone]} stroke={l.tone === "plain" ? "var(--soft)" : "none"} strokeWidth={1.5} />
        ))}
        {todayRow && todayRow.scenario !== null && <ReferenceDot x={today} y={todayRow.scenario} r={8} fill="var(--primary)" fillOpacity={0.18} stroke="none" />}
        {todayRow && todayRow.scenario !== null && <ReferenceDot x={today} y={todayRow.scenario} r={3.5} fill="var(--primary)" stroke="none" />}
      </ComposedChart>
    </ChartContainer>
  );
}

export type MonthlyRow = {
  label: string;
  incomeReal: number;
  incomeEst: number;
  spentReal: number;
  spentKnown: number;
  spentEst: number;
  current: boolean;
};

/** Income and spending per month: realized solid, known commitments faded, estimates dashed. */
export function MonthlyChart({ data }: { data: MonthlyRow[] }) {
  const config = {
    incomeReal: { label: "Renda", color: "var(--positive)" },
    incomeEst: { label: "Renda estimada", color: "var(--positive)" },
    spentReal: { label: "Gasto realizado", color: "var(--soft)" },
    spentKnown: { label: "Compromissos", color: "var(--bar-muted)" },
    spentEst: { label: "Gasto estimado", color: "var(--soft)" },
  } satisfies ChartConfig;
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[200px] w-full" initialDimension={{ width: 600, height: 200 }}>
        <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }} barGap={3}>
          <XAxis dataKey="label" {...AXIS} interval={0} />
          <YAxis hide />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }: TooltipContentProps) => {
              const p = active ? (payload?.[0]?.payload as MonthlyRow | undefined) : undefined;
              if (!p) return null;
              const rows = [
                { color: "var(--positive)", name: "Renda", value: <Money cents={p.incomeReal} /> },
                { color: "var(--positive)", dashed: true, name: "Renda estimada", value: <Money cents={p.incomeEst} /> },
                { color: "var(--soft)", name: "Gasto realizado", value: <Money cents={p.spentReal} /> },
                { color: "var(--bar-muted)", name: "Compromissos", value: <Money cents={p.spentKnown} /> },
                { color: "var(--soft)", dashed: true, name: "Gasto estimado", value: <Money cents={p.spentEst} /> },
              ].filter((_, i) => [p.incomeReal, p.incomeEst, p.spentReal, p.spentKnown, p.spentEst][i]! > 0);
              return <Box title={label} rows={rows} />;
            }}
          />
          <Bar dataKey="incomeReal" stackId="income" fill="var(--color-incomeReal)" barSize={BAR / 2} isAnimationActive={false} />
          <Bar dataKey="incomeEst" stackId="income" fill="var(--color-incomeEst)" fillOpacity={0.08} stroke="var(--color-incomeEst)" strokeDasharray="3 3" barSize={BAR / 2} isAnimationActive={false} />
          <Bar dataKey="spentReal" stackId="spent" fill="var(--color-spentReal)" barSize={BAR / 2} isAnimationActive={false} />
          <Bar dataKey="spentKnown" stackId="spent" fill="var(--color-spentKnown)" barSize={BAR / 2} isAnimationActive={false} />
          <Bar dataKey="spentEst" stackId="spent" fill="var(--color-spentEst)" fillOpacity={0.06} stroke="var(--color-spentEst)" strokeDasharray="3 3" barSize={BAR / 2} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <ChartTable caption="Renda e gasto por mês" rows={data} columns={[{ label: "Renda", value: (d) => <Money cents={d.incomeReal} /> }, { label: "Renda estimada", value: (d) => <Money cents={d.incomeEst} /> }, { label: "Gasto realizado", value: (d) => <Money cents={d.spentReal} /> }, { label: "Compromissos", value: (d) => <Money cents={d.spentKnown} /> }, { label: "Gasto estimado", value: (d) => <Money cents={d.spentEst} /> }]} />
    </>
  );
}

export type CommitRow = { label: string; recurring: number; installments: number; share: number | null };

/** Each month's recurring items and installments, stacked; the share of the estimated income in the tooltip. */
export function CommitChart({ data }: { data: CommitRow[] }) {
  const config = { recurring: { label: "Recorrentes", color: "var(--chart-4)" }, installments: { label: "Parcelas", color: "var(--chart-5)" } } satisfies ChartConfig;
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[170px] w-full" initialDimension={{ width: 600, height: 170 }}>
        <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis dataKey="label" {...AXIS} interval={0} />
          <YAxis hide />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }: TooltipContentProps) => {
              const p = active ? (payload?.[0]?.payload as CommitRow | undefined) : undefined;
              if (!p) return null;
              return (
                <Box
                  title={label}
                  rows={[
                    { color: "var(--chart-5)", name: "Parcelas", value: <Money cents={p.installments} /> },
                    { color: "var(--chart-4)", name: "Recorrentes", value: <Money cents={p.recurring} /> },
                    { name: "Da renda estimada", value: p.share === null ? "—" : `${Math.round(p.share)}%` },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="recurring" stackId="c" fill="var(--color-recurring)" barSize={BAR} isAnimationActive={false} />
          <Bar dataKey="installments" stackId="c" fill="var(--color-installments)" barSize={BAR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <ChartTable caption="Renda comprometida por mês" rows={data} columns={[{ label: "Recorrentes", value: (d) => <Money cents={d.recurring} /> }, { label: "Parcelas", value: (d) => <Money cents={d.installments} /> }, { label: "Da renda estimada", value: (d) => (d.share === null ? "—" : `${Math.round(d.share)}%`) }]} />
    </>
  );
}

export type CapacityRow = { label: string; capacity: number; need: number };

/** What can be set aside each month (bars) against what the goals ask together (dashed line). */
export function CapacityChart({ data }: { data: CapacityRow[] }) {
  const config = { capacity: { label: "Capacidade", color: "var(--primary)" }, need: { label: "Metas", color: "var(--soft)" } } satisfies ChartConfig;
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[170px] w-full" initialDimension={{ width: 600, height: 170 }}>
        <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis dataKey="label" {...AXIS} interval={0} />
          <YAxis hide domain={[(min: number) => Math.min(0, min), "auto"]} />
          <ReferenceLine y={0} stroke="var(--border)" />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }: TooltipContentProps) => {
              const p = active ? (payload?.[0]?.payload as CapacityRow | undefined) : undefined;
              if (!p) return null;
              const gap = p.capacity - p.need;
              return (
                <Box
                  title={label}
                  rows={[
                    { color: "var(--primary)", name: "Capacidade", value: <Money cents={p.capacity} /> },
                    { color: "var(--soft)", dashed: true, name: "Metas pedem", value: <Money cents={p.need} /> },
                    { name: gap < 0 ? "Falta" : "Sobra", value: <span className={gap < 0 ? "text-negative" : "text-positive"}><Money cents={Math.abs(gap)} /></span> },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="capacity" fill="var(--color-capacity)" barSize={BAR} radius={4} isAnimationActive={false} />
          <Line dataKey="need" type="step" stroke="var(--color-need)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ChartContainer>
      <ChartTable caption="Capacidade e metas por mês" rows={data} columns={[{ label: "Capacidade", value: (d) => <Money cents={d.capacity} /> }, { label: "Metas pedem", value: (d) => <Money cents={d.need} /> }]} />
    </>
  );
}
