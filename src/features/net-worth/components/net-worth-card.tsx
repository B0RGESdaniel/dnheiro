"use client";

import { Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type PointerEvent, type ReactNode } from "react";
import { Area, AreaChart, ReferenceDot, ReferenceLine, XAxis, YAxis } from "recharts";
import { BigAmount } from "@/components/detail-panel";
import { ColorDot } from "@/components/color-dot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { formatIsoDate, formatShortDate } from "@/lib/dates";
import type { NetWorthPoint, NetWorthView } from "../net-worth";
import { Money } from "@/features/privacy/components/money";

const config = {
  netWorth: { label: "Patrimônio", color: "var(--primary)" },
  assets: { label: "Ativos", color: "var(--primary)" },
  debts: { label: "Dívidas", color: "var(--negative)" },
} satisfies ChartConfig;

const signed = (cents: number) => (
  <>
    {cents > 0 && "+"}
    <Money cents={cents} />
  </>
);
const tone = (cents: number) => (cents < 0 ? "text-negative" : cents > 0 ? "text-positive" : "text-muted-foreground");
const percent = (change: number, base: number) =>
  base === 0
    ? ""
    : ` (${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs((change / Math.abs(base)) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`;

/**
 * Net worth on top of its chart: the big number follows the cursor (the day's value and the change since the
 * period's start); without it, today's value and the period's change. `split` shows assets and debts as two lines.
 */
export function NetWorthCard({
  data,
  view,
  now,
  period,
}: {
  data: NetWorthPoint[];
  view: NetWorthView;
  now: { assets: number; debts: number };
  /** "nos últimos 3 meses". */
  period: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const first = data[0];
  const point = hover !== null ? data[hover] : undefined;
  const current = point ?? { assets: now.assets, debts: now.debts, netWorth: now.assets - now.debts };
  const when = point ? `desde ${formatShortDate(first!.date)}` : period;

  return (
    <>
      {view === "net" ? (
        <>
          <BigAmount cents={current.netWorth} className={current.netWorth < 0 ? "text-negative" : ""} />
          <p className="t-caption min-h-5 text-soft">
            {point && <span className="text-soft">{formatIsoDate(point.date)} · </span>}
            {first && data.length > 1 && (
              <>
                <span className={tone(current.netWorth - first.netWorth)}>
                  {signed(current.netWorth - first.netWorth)}
                  {percent(current.netWorth - first.netWorth, first.netWorth)}
                </span>{" "}
                {when}
              </>
            )}
          </p>
        </>
      ) : (
        <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
          <Figure label="Ativos" color="var(--primary)" cents={current.assets}>
            {first && data.length > 1 && <span className={tone(current.assets - first.assets)}>{signed(current.assets - first.assets)}</span>}
          </Figure>
          <Figure label="Dívidas" color="var(--negative)" cents={current.debts}>
            {first && data.length > 1 && <span className={tone(first.debts - current.debts)}>{signed(current.debts - first.debts)}</span>}
          </Figure>
          <div className="ml-auto text-right">
            <p className="text-xs text-muted-foreground">Líquido</p>
            <p className="t-figure-sm mt-1.5 text-soft"><Money cents={current.netWorth} /></p>
            <p className="min-h-5 text-caption text-muted-foreground">{point ? formatIsoDate(point.date) : period}</p>
          </div>
        </div>
      )}
      {data.length > 1 ? (
        <div className="mt-3">
          <Chart data={data} view={view} hover={hover} onHover={setHover} />
        </div>
      ) : (
        <p className="mt-3 rounded-lg bg-sunken px-3 py-6 text-center text-caption text-muted-foreground">
          O histórico é gravado a cada sincronização e começa na primeira depois desta versão. Volte depois de alguns dias.
        </p>
      )}
    </>
  );
}

function Figure({ label, color, cents, children }: { label: string; color: string; cents: number; children: ReactNode }) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ColorDot color={color} className="size-2" />
        {label}
      </p>
      <p className="t-figure-sm mt-1.5"><Money cents={cents} /></p>
      <p className="t-caption mt-1 min-h-5">{children}</p>
    </div>
  );
}

/** The chart's side margins: the points run from the left one to the right one (the X axis is a point scale). */
const SIDE = 4;

/**
 * The point under the pointer. A mouse follows the cursor; a finger shows the value while it is down and lets go
 * on release. `pan-y` leaves vertical scrolling to the page, so only a sideways drag scrubs.
 */
function Chart({ data, view, hover, onHover }: { data: NetWorthPoint[]; view: NetWorthView; hover: number | null; onHover: (index: number | null) => void }) {
  const lines = view === "net" ? (["netWorth"] as const) : (["assets", "debts"] as const);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left - SIDE) / Math.max(1, box.width - 2 * SIDE);
    onHover(Math.min(data.length - 1, Math.max(0, Math.round(ratio * (data.length - 1)))));
  };
  const point = hover !== null ? data[hover] : undefined;
  return (
    <div
      className="touch-pan-y select-none"
      onPointerDown={(event) => event.pointerType !== "mouse" && pick(event)}
      onPointerMove={(event) => (event.pointerType === "mouse" || event.buttons > 0) && pick(event)}
      onPointerUp={(event) => event.pointerType !== "mouse" && onHover(null)}
      onPointerCancel={() => onHover(null)}
      onPointerLeave={() => onHover(null)}
    >
      <ChartContainer config={config} className="aspect-auto h-48 w-full" initialDimension={{ width: 640, height: 192 }}>
        <AreaChart data={data} margin={{ top: 8, right: SIDE, bottom: 0, left: SIDE }}>
          <defs>
            <linearGradient id="net-worth-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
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
          {view === "net" && <ReferenceLine y={data[0]!.netWorth} stroke="var(--faint)" strokeDasharray="3 4" />}
          {lines.map((key) => (
            <Area
              key={key}
              dataKey={key}
              type="monotone"
              stroke={`var(--color-${key})`}
              strokeWidth={2}
              fill={key === "debts" ? "none" : "url(#net-worth-fill)"}
              activeDot={false}
              isAnimationActive={false}
            />
          ))}
          {/* The cursor: the values show in the header above. */}
          {point && <ReferenceLine x={point.date} stroke="var(--border)" />}
          {point &&
            lines.map((key) => (
              <ReferenceDot key={key} x={point.date} y={point[key]} r={4} fill="var(--card)" stroke={`var(--color-${key})`} strokeWidth={2} />
            ))}
        </AreaChart>
      </ChartContainer>
    </div>
  );
}

export type NetWorthSettingsItem = { key: string; name: string; color: string; now: number; shown: boolean; href: string };

/** The gear: one line or assets and debts, and which accounts count (each choice is a link the page built). */
export function NetWorthSettings({ view, viewHrefs, items }: { view: NetWorthView; viewHrefs: Record<NetWorthView, string>; items: NetWorthSettingsItem[] }) {
  const router = useRouter();
  const go = (href: string) => router.push(href, { scroll: false });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Ajustar gráfico" title="Ajustar gráfico" className="text-muted-foreground">
          <Settings aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Mostrar</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={view} onValueChange={(next) => go(viewHrefs[next as NetWorthView])}>
          <DropdownMenuRadioItem value="net" onSelect={(e) => e.preventDefault()}>
            Líquido (uma linha)
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="split" onSelect={(e) => e.preventDefault()}>
            Ativos e dívidas (duas linhas)
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Contas no patrimônio</DropdownMenuLabel>
        {items.map((item) => (
          <DropdownMenuCheckboxItem key={item.key} checked={item.shown} onCheckedChange={() => go(item.href)} onSelect={(e) => e.preventDefault()}>
            <ColorDot color={item.color} />
            <span className="truncate">{item.name}</span>
            <span className="ml-auto text-xs text-muted-foreground tabular-nums"><Money cents={item.now} /></span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
