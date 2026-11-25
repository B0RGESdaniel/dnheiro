"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatIsoDate, type IsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { Projection } from "../projection";

const WIDTH = 720;
const HEIGHT = 220;
const PAD = { top: 12, right: 16, bottom: 24, left: 16 };

/**
 * The checking balance day by day if nothing comes in: a step line (it only moves on the
 * days something is paid) in the app's neutral ink, with zero always in range and marked,
 * since the distance to it is the point. The event list below is the non-hover view.
 */
export function CashFlowChart({ days, events }: Pick<Projection, "days" | "events">) {
  const [active, setActive] = useState<number | null>(null);
  if (days.length === 0) return null;

  const values = days.map((d) => d.balance);
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const yMin = lo - span * 0.08;
  const yMax = hi + span * 0.08;

  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (days.length === 1 ? innerW / 2 : (i / (days.length - 1)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
  const path = days
    .map((d, i) => (i === 0 ? `M${x(0).toFixed(1)},${y(d.balance).toFixed(1)}` : `H${x(i).toFixed(1)}V${y(d.balance).toFixed(1)}`))
    .join("");

  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const i = Math.round(((px - PAD.left) / innerW) * (days.length - 1));
    setActive(Math.min(Math.max(i, 0), days.length - 1));
  }

  function onKeyDown(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = e.key === "ArrowLeft" ? -1 : 1;
    setActive((i) => Math.min(Math.max((i ?? 0) + step, 0), days.length - 1));
  }

  const day = active === null ? null : days[active]!;
  const dayEvents = (date: IsoDate) => events.filter((e) => e.date === date);
  const last = days[days.length - 1]!;

  return (
    <figure className="relative">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-zinc-300"
        role="img"
        aria-label={`Saldo projetado de ${formatIsoDate(days[0]!.date)} a ${formatIsoDate(last.date)}, se nada entrar: ${formatBRL(last.balance)} no fim`}
        tabIndex={0}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive(0)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        <rect x={PAD.left} y={y(0)} width={innerW} height={Math.max(0, y(yMin) - y(0))} className="fill-red-50" />
        <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} className="stroke-zinc-300" strokeDasharray="3 3" />
        <path d={path} fill="none" className="stroke-zinc-700" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {day && active !== null && (
          <>
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-zinc-300" />
            <circle cx={x(active)} cy={y(day.balance)} r={4} className="fill-zinc-700 stroke-white" strokeWidth={2} />
          </>
        )}
        <text x={PAD.left} y={HEIGHT - 6} className="fill-zinc-500 text-[11px]">
          Hoje
        </text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 6} textAnchor="end" className="fill-zinc-500 text-[11px]">
          {formatIsoDate(last.date)}
        </text>
      </svg>
      {day && active !== null && (
        <div
          className="pointer-events-none absolute top-2 max-w-72 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs shadow-sm"
          style={
            x(active) > WIDTH / 2
              ? { right: `${100 - (x(active) / WIDTH) * 100 + 2}%` }
              : { left: `${(x(active) / WIDTH) * 100 + 2}%` }
          }
          aria-live="polite"
        >
          <p className="font-medium">{formatIsoDate(day.date)}</p>
          <p className={`tabular-nums ${day.balance < 0 ? "text-red-700" : ""}`}>Saldo {formatBRL(day.balance)}</p>
          {dayEvents(day.date).map((e, i) => (
            <p key={i} className="truncate text-zinc-500 tabular-nums">
              {e.label} {formatBRL(e.amount)}
            </p>
          ))}
        </div>
      )}
    </figure>
  );
}
