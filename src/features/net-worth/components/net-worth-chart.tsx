"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatIsoDate, type IsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export type NetWorthPoint = { date: IsoDate; netWorth: number; cash: number; investments: number; cardDebt: number };

const WIDTH = 720;
const HEIGHT = 220;
const PAD = { top: 12, right: 16, bottom: 24, left: 16 };

/**
 * One series (net worth over time): a 2px line in the app's neutral ink, recessive
 * guides, and a crosshair that snaps to the nearest day. The history table below the
 * page is the non-hover view of the same data.
 */
export function NetWorthChart({ points }: { points: NetWorthPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length === 0) return null;

  const t = (d: IsoDate) => new Date(`${d}T00:00:00Z`).getTime();
  const t0 = t(points[0]!.date);
  const t1 = t(points[points.length - 1]!.date);
  const values = points.map((p) => p.netWorth);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || Math.max(Math.abs(hi), 1) * 0.1;
  const yMin = lo - span * 0.1;
  const yMax = hi + span * 0.1;

  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (d: IsoDate) => PAD.left + (t1 === t0 ? innerW / 2 : ((t(d) - t0) / (t1 - t0)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.date).toFixed(1)},${y(p.netWorth).toFixed(1)}`).join("");

  function nearest(clientX: number, rect: DOMRect): number {
    const px = ((clientX - rect.left) / rect.width) * WIDTH;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(points[best]!.date) - px)) best = i;
    });
    return best;
  }

  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    setActive(nearest(e.clientX, e.currentTarget.getBoundingClientRect()));
  }

  function onKeyDown(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = e.key === "ArrowLeft" ? -1 : 1;
    setActive((i) => Math.min(Math.max((i ?? points.length - 1) + step, 0), points.length - 1));
  }

  const point = active === null ? null : points[active]!;
  const last = points[points.length - 1]!;

  return (
    <figure className="relative">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-zinc-300"
        role="img"
        aria-label={`Patrimônio líquido de ${formatIsoDate(points[0]!.date)} a ${formatIsoDate(last.date)}: ${formatBRL(last.netWorth)} hoje`}
        tabIndex={0}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive(points.length - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        {[yMax, (yMin + yMax) / 2, yMin].map((v) => (
          <line key={v} x1={PAD.left} x2={WIDTH - PAD.right} y1={y(v)} y2={y(v)} className="stroke-zinc-100" />
        ))}
        {yMin < 0 && yMax > 0 && (
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} className="stroke-zinc-300" strokeDasharray="3 3" />
        )}
        <path d={path} fill="none" className="stroke-zinc-700" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.length === 1 && <circle cx={x(last.date)} cy={y(last.netWorth)} r={4} className="fill-zinc-700" />}
        {point && (
          <>
            <line x1={x(point.date)} x2={x(point.date)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-zinc-300" />
            <circle cx={x(point.date)} cy={y(point.netWorth)} r={4} className="fill-zinc-700 stroke-white" strokeWidth={2} />
          </>
        )}
        <text x={PAD.left} y={HEIGHT - 6} className="fill-zinc-500 text-[11px]">
          {formatIsoDate(points[0]!.date)}
        </text>
        {points.length > 1 && (
          <text x={WIDTH - PAD.right} y={HEIGHT - 6} textAnchor="end" className="fill-zinc-500 text-[11px]">
            {formatIsoDate(last.date)}
          </text>
        )}
      </svg>
      {point && (
        <div
          className="pointer-events-none absolute top-2 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs shadow-sm"
          style={
            x(point.date) > WIDTH / 2
              ? { right: `${100 - (x(point.date) / WIDTH) * 100 + 2}%` }
              : { left: `${(x(point.date) / WIDTH) * 100 + 2}%` }
          }
          aria-live="polite"
        >
          <p className="font-medium">{formatIsoDate(point.date)}</p>
          <p className="tabular-nums">Patrimônio {formatBRL(point.netWorth)}</p>
          <p className="text-zinc-500 tabular-nums">
            Contas {formatBRL(point.cash)} · Investimentos {formatBRL(point.investments)} · Cartões −
            {formatBRL(point.cardDebt)}
          </p>
        </div>
      )}
    </figure>
  );
}
