import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

/** Varied widths, so the rows don't read as a grid. Fixed: no randomness in render. */
const ROWS = [
  { name: "w-44", amount: "w-20" },
  { name: "w-36", amount: "w-16" },
  { name: "w-52", amount: "w-24" },
  { name: "w-40", amount: "w-14" },
  { name: "w-28", amount: "w-20" },
  { name: "w-48", amount: "w-16" },
  { name: "w-32", amount: "w-14" },
  { name: "w-44", amount: "w-20" },
];

/** The summary card on top of a screen: label, big figure, bar and two captions. */
export function SummarySkeleton() {
  return (
    <div className="card flex flex-col gap-3.5" aria-hidden>
      <Skeleton className="h-3.5 w-32" />
      <Skeleton className="h-10 w-64 rounded-lg" />
      <Skeleton className="h-1.5 w-full rounded-full" />
      <div className="flex gap-6">
        <Skeleton className="h-3.5 w-36" />
        <Skeleton className="h-3.5 w-28" />
      </div>
    </div>
  );
}

/** Loose rows of a list: dot, name, value. */
export function RowsSkeleton({ count = ROWS.length, bars = false }: { count?: number; bars?: boolean }) {
  return (
    <div className="flex flex-col" aria-hidden>
      {ROWS.slice(0, count).map((row, i) => (
        <div key={i} className="flex h-12 items-center gap-3 px-1">
          <Skeleton className="size-2.5 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className={`h-3.5 ${row.name} max-w-full`} />
            {bars && <Skeleton className="h-1 w-full rounded-full" />}
          </div>
          <Skeleton className={`h-3.5 ${row.amount} shrink-0`} />
        </div>
      ))}
    </div>
  );
}

/** A screen of the common mold loading: summary card (if it has one) and the list below. */
export function PageSkeleton({ summary = true }: { summary?: boolean }) {
  return (
    <div className="flex flex-col gap-7">
      <span className="sr-only">Carregando…</span>
      {summary && <SummarySkeleton />}
      <div>
        <Skeleton className="mb-2 h-4 w-24" aria-hidden />
        <RowsSkeleton />
      </div>
    </div>
  );
}

function CardSkeleton({ titleWidth, children }: { titleWidth: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 lg:px-7 lg:py-6" aria-hidden>
      <Skeleton className={`mb-3.5 h-4 ${titleWidth}`} />
      {children}
    </div>
  );
}

/** Início loading: the same two columns of cards. */
export function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start xl:grid-cols-[minmax(0,1fr)_500px] 2xl:grid-cols-[minmax(0,1fr)_620px]">
      <span className="sr-only">Carregando…</span>
      <div className="flex flex-col gap-4">
        <CardSkeleton titleWidth="w-28">
          <Skeleton className="h-14 w-72 rounded-xl" />
          <Skeleton className="mt-3.5 h-3.5 w-44" />
          <Skeleton className="mt-5 h-44 w-full rounded-xl" />
        </CardSkeleton>
        <CardSkeleton titleWidth="w-24">
          <RowsSkeleton count={4} />
        </CardSkeleton>
      </div>
      <div className="flex flex-col gap-4">
        <CardSkeleton titleWidth="w-24">
          <RowsSkeleton count={5} bars />
        </CardSkeleton>
        <CardSkeleton titleWidth="w-40">
          <RowsSkeleton count={5} />
        </CardSkeleton>
      </div>
    </div>
  );
}

/** Insights loading: the tabs, then cards in two columns. */
export function InsightsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <span className="sr-only">Carregando…</span>
      <Skeleton className="h-9 w-56 rounded-lg" aria-hidden />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <CardSkeleton key={i} titleWidth="w-32">
            <Skeleton className="h-10 w-48 rounded-lg" />
            <Skeleton className="mt-5 h-40 w-full rounded-xl" />
          </CardSkeleton>
        ))}
      </div>
    </div>
  );
}
