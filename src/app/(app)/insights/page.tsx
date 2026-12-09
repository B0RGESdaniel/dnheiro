import { Suspense } from "react";
import { PageStyle } from "@/components/page-style";
import { HistoryView, type HistoryState } from "@/features/insights/components/history-view";
import { ProjectionsView } from "@/features/insights/components/projections-view";
import { Segmented } from "@/features/insights/components/segmented";
import { comparisonWindow, customWindow, isHistoryPreset, presetWindow, type HistoryComparison } from "@/features/insights/history";
import { getFirstMonth } from "@/features/insights/queries";
import { currentYearMonth, isValidYearMonth } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { InsightsSkeleton } from "@/components/page-skeleton";

export default function InsightsPage({ searchParams }: PageProps<"/insights">) {
  return (
    <div className="mx-auto max-w-[1600px]">
      <PageStyle css={`[data-slot="sidebar-inset"] > main { max-width: none; }`} />
      <Suspense fallback={<InsightsSkeleton />}>
        <InsightsView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function InsightsView({ searchParams }: Pick<PageProps<"/insights">, "searchParams">) {
  await requireSession();
  const params = await searchParams;
  const current = currentYearMonth();
  const projections = first(params.tab) === "projections";
  const tabs = (
    <Segmented
      label="Aba"
      items={[
        { key: "history", label: "Histórico", href: "/insights", selected: !projections },
        { key: "projections", label: "Projeções", href: "/insights?tab=projections", selected: projections },
      ]}
    />
  );
  if (projections) return <ProjectionsView tabs={tabs} />;
  const p = first(params.p);
  const from = first(params.from);
  const to = first(params.to);
  const custom = p === "custom" && isValidYearMonth(from) && isValidYearMonth(to);
  const preset = custom ? "custom" : isHistoryPreset(p) ? p : "6m";
  const window = preset === "custom" ? customWindow(from, to, current) : presetWindow(preset, current);

  // A comparison is offered only when its window starts after the oldest transaction.
  const firstMonth = await getFirstMonth();
  const has = (kind: HistoryComparison) => !!window && !!firstMonth && comparisonWindow(window, kind).from >= firstMonth;
  const available = { prev: has("prev"), yoy: has("yoy") };
  const asked: HistoryComparison = first(params.cmp) === "yoy" ? "yoy" : "prev";
  const kind = available[asked] ? asked : available.prev ? "prev" : null;
  const state: HistoryState = {
    preset,
    window,
    comparison: window && kind ? { kind, window: comparisonWindow(window, kind) } : null,
    available,
  };
  return <HistoryView state={state} current={current} tabs={tabs} />;
}
