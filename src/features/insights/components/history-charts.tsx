"use client";

import { Area, Bar, BarChart, Cell, ComposedChart, Line, ReferenceLine, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Money } from "@/features/privacy/components/money";

import { Box } from "./chart-box";
import { ChartTable } from "./chart-table";
import { COMPOSITION, type ChartSeries } from "./series";

export type { ChartSeries };

const AXIS = { tickLine: false, axisLine: { stroke: "var(--border)" }, tickMargin: 8, fontSize: 12, interval: 0 } as const;
const BAR = 22;

type Row = { label: string };

const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export type ResultPoint = Row & { result: number; cumulative: number };

/** Each month's result as a bar (green when it was left, red when it was short) and the running total as a dashed line. */
export function ResultChart({ data }: { data: ResultPoint[] }) {
  const config = { result: { label: "Resultado" }, cumulative: { label: "Acumulado", color: "var(--soft)" } } satisfies ChartConfig;
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[180px] w-full lg:h-[220px]" initialDimension={{ width: 960, height: 220 }}>
        <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis dataKey="label" {...AXIS} />
          <YAxis hide domain={["auto", "auto"]} />
          <ReferenceLine y={0} stroke="var(--border)" />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload }: TooltipContentProps) => {
              const p = active ? (payload?.[0]?.payload as ResultPoint | undefined) : undefined;
              if (!p) return null;
              return (
                <Box
                  title={p.label}
                  rows={[
                    { color: p.result < 0 ? "var(--negative)" : "var(--positive)", name: p.result < 0 ? "Faltou" : "Sobrou", value: <Money cents={Math.abs(p.result)} /> },
                    { color: "var(--soft)", dashed: true, name: "Acumulado", value: <Money cents={p.cumulative} /> },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="result" barSize={BAR} radius={4} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.result < 0 ? "var(--negative)" : "var(--positive)"} />
            ))}
          </Bar>
          <Line dataKey="cumulative" type="linear" stroke="var(--color-cumulative)" strokeWidth={1.5} strokeDasharray="4 4" dot={{ r: 2.5, fill: "var(--color-cumulative)", stroke: "none" }} isAnimationActive={false} />
        </ComposedChart>
      </ChartContainer>
      <ChartTable caption="Resultado por mês" rows={data} columns={[{ label: "Resultado", value: (d) => <>{d.result < 0 ? "faltou " : "sobrou "}<Money cents={Math.abs(d.result)} /></> }, { label: "Acumulado", value: (d) => <Money cents={d.cumulative} /> }]} />
    </>
  );
}

/** Spending per month stacked by group. */
export function GroupChart({ data, series }: { data: (Row & Record<string, number | string>)[]; series: ChartSeries[] }) {
  const config = Object.fromEntries(series.map((s) => [s.key, { label: s.name, color: s.color }])) satisfies ChartConfig;
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[180px] w-full" initialDimension={{ width: 600, height: 180 }}>
        <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis dataKey="label" {...AXIS} />
          <YAxis hide />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }: TooltipContentProps) => {
              if (!active || !payload?.length) return null;
              const row = payload[0]!.payload as Record<string, number>;
              const rows = series
                .filter((s) => row[s.key])
                .reverse()
                .map((s) => ({ color: s.color, name: s.name, value: <Money cents={row[s.key]!} /> }));
              const total = series.reduce((sum, s) => sum + (row[s.key] ?? 0), 0);
              return <Box title={label} rows={[...rows, { name: "Total", value: <Money cents={total} /> }]} />;
            }}
          />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} stackId="spent" fill={`var(--color-${s.key})`} stroke="var(--card)" strokeWidth={1} barSize={BAR} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
          ))}
        </BarChart>
      </ChartContainer>
      <ChartTable caption="Gasto por grupo e mês" rows={data} columns={[...series.map((s) => ({ label: s.name, value: (d: (typeof data)[number]) => <Money cents={Number(d[s.key] ?? 0)} /> })), { label: "Total", value: (d) => <Money cents={series.reduce((sum, s) => sum + Number(d[s.key] ?? 0), 0)} /> }]} />
    </>
  );
}

export type IncomePoint = Row & { income: number; before: number | null; beforeLabel: string | null };

/** Income per month (green) beside the same position of the window it is compared with (muted). */
export function IncomeChart({ data }: { data: IncomePoint[] }) {
  const config = { income: { label: "Renda", color: "var(--positive)" }, before: { label: "Antes", color: "var(--bar-muted)" } } satisfies ChartConfig;
  const compared = data.some((d) => d.before !== null);
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[180px] w-full" initialDimension={{ width: 600, height: 180 }}>
        <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }} barGap={3}>
          <XAxis dataKey="label" {...AXIS} />
          <YAxis hide />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload }: TooltipContentProps) => {
              const p = active ? (payload?.[0]?.payload as IncomePoint | undefined) : undefined;
              if (!p) return null;
              const rows = [{ color: "var(--positive)", name: p.label, value: <Money cents={p.income} /> }];
              if (p.before !== null && p.beforeLabel) rows.push({ color: "var(--bar-muted)", name: p.beforeLabel, value: <Money cents={p.before} /> });
              return <Box title="Renda" rows={rows} />;
            }}
          />
          {compared && <Bar dataKey="before" fill="var(--color-before)" barSize={BAR / 2} radius={[3, 3, 0, 0]} isAnimationActive={false} />}
          <Bar dataKey="income" fill="var(--color-income)" barSize={compared ? BAR / 2 + 2 : BAR} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <ChartTable caption="Renda por mês" rows={data} columns={[{ label: "Renda", value: (d) => <Money cents={d.income} /> }, ...(compared ? [{ label: "Comparado", value: (d: IncomePoint) => (d.before === null ? "—" : <Money cents={d.before} />) }] : [])]} />
    </>
  );
}

export type RatePoint = Row & { rate: number | null };

/** The monthly savings rate as a line, the period's rate (cumulative) as the dashed reference. */
export function RateChart({ data, period }: { data: RatePoint[]; period: number | null }) {
  const config = { rate: { label: "Taxa", color: "var(--primary)" } } satisfies ChartConfig;
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[160px] w-full" initialDimension={{ width: 600, height: 160 }}>
        <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis dataKey="label" {...AXIS} />
          <YAxis hide domain={["auto", "auto"]} />
          <ReferenceLine y={0} stroke="var(--border)" />
          {period !== null && <ReferenceLine y={period} stroke="var(--soft)" strokeDasharray="3 4" />}
          <ChartTooltip
            cursor={{ stroke: "var(--border)" }}
            content={({ active, payload }: TooltipContentProps) => {
              const p = active ? (payload?.[0]?.payload as RatePoint | undefined) : undefined;
              if (!p) return null;
              return <Box title={p.label} rows={[{ color: "var(--primary)", name: "Taxa de poupança", value: p.rate === null ? "sem renda" : pct(p.rate) }]} />;
            }}
          />
          <Area dataKey="rate" type="linear" stroke="var(--color-rate)" strokeWidth={1.75} fill="var(--color-rate)" fillOpacity={0.1} dot={{ r: 2.5, fill: "var(--color-rate)", stroke: "none" }} connectNulls={false} isAnimationActive={false} />
        </ComposedChart>
      </ChartContainer>
      <ChartTable caption="Taxa de poupança por mês" rows={data} columns={[{ label: "Taxa", value: (d) => (d.rate === null ? "sem renda" : pct(d.rate)) }]} />
    </>
  );
}

export type CompositionPoint = Row & { installments: number; recurring: number; other: number };

/** Each month's spending split by kind, as shares of the month (100% bars). */
export function CompositionChart({ data }: { data: CompositionPoint[] }) {
  const config = Object.fromEntries(COMPOSITION.map((s) => [s.key, { label: s.name, color: s.color }])) satisfies ChartConfig;
  // A share needs a positive part: a month where refunds outweigh the rest shows that part empty.
  const shown = data.map((d) => ({ ...d, installments: Math.max(0, d.installments), recurring: Math.max(0, d.recurring), other: Math.max(0, d.other) }));
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-[150px] w-full" initialDimension={{ width: 600, height: 150 }}>
        <BarChart data={shown} stackOffset="expand" margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis dataKey="label" {...AXIS} />
          <YAxis hide />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }: TooltipContentProps) => {
              if (!active || !payload?.length) return null;
              const row = payload[0]!.payload as CompositionPoint;
              const total = row.installments + row.recurring + row.other;
              return (
                <Box
                  title={label}
                  rows={[...COMPOSITION].reverse().map((s) => {
                    const v = row[s.key as keyof Omit<CompositionPoint, "label">];
                    return { color: s.color, name: s.name, value: <>{total > 0 ? `${Math.round((v / total) * 100)}% · ` : ""}<Money cents={v} /></> };
                  })}
                />
              );
            }}
          />
          {COMPOSITION.map((s) => (
            <Bar key={s.key} dataKey={s.key} stackId="kind" fill={`var(--color-${s.key})`} barSize={BAR} isAnimationActive={false} />
          ))}
        </BarChart>
      </ChartContainer>
      <ChartTable caption="Composição do gasto por mês" rows={data} columns={COMPOSITION.map((s) => ({ label: s.name, value: (d: CompositionPoint) => <Money cents={d[s.key as keyof Omit<CompositionPoint, "label">]} /> }))} />
    </>
  );
}
