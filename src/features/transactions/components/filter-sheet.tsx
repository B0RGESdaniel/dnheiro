"use client";

import { Calendar, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BottomSheet, SheetBar, SheetOptionList, SheetScroll } from "@/components/bottom-sheet";
import { MORE_ROW } from "@/components/more-row";
import { Button } from "@/components/ui/button";
import type { YearMonth } from "@/lib/dates";
import { activeFilterCount } from "../filters";
import { CustomPeriodForm, filterLists, NO_LIST_FILTERS, periodLabel, periodOptions, selectionSummary, type FilterOptions, type useFilterNav } from "./filter-bar";

type Props = FilterOptions & {
  current: YearMonth;
  nav: ReturnType<typeof useFilterNav>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
};

/**
 * The filters on the phone: a sheet with one row per filter and what it's set to; a row opens its list (back on
 * top). Applied as they change, like the desktop menu.
 */
export function FilterSheet({ current, nav, open, onOpenChange, trigger, ...options }: Props) {
  const { shown, go, toggle } = nav;
  const [view, setView] = useState<string | null>(null);
  const lists = filterLists(options);
  const list = lists.find((l) => l.key === view);
  const back = () => setView(null);

  function onOpen(next: boolean) {
    onOpenChange(next);
    if (!next) setView(null);
  }

  let body: ReactNode;
  if (view === "period") {
    const { value, options: periods, choose } = periodOptions(shown, current, go);
    body = (
      <>
        <SheetBar title="Período" onBack={back} />
        <SheetScroll>
          <div role="radiogroup" aria-label="Período">
            {periods.map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => choose(o.value)} className={MORE_ROW}>
                <span className="flex-1">{o.label}</span>
                <Radio on={o.value === value} />
              </button>
            ))}
          </div>
          <div className="mx-5 my-1.5 h-px bg-input" />
          <CustomPeriodForm filters={shown} custom={value === "custom"} className="space-y-2 px-5 py-2" />
        </SheetScroll>
      </>
    );
  } else if (list) {
    const selected = shown[list.key];
    body = (
      <>
        <SheetBar
          title={list.label}
          onBack={back}
          action={
            selected.length > 0 && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => go({ ...shown, [list.key]: [] })}>
                Limpar
              </Button>
            )
          }
        />
        <SheetOptionList label={list.label} options={list.options} extra={list.extra} pill={list.pill} selected={selected} multiple onPick={(id) => toggle(list.key, id)} />
      </>
    );
  } else {
    body = (
      <>
        <SheetBar
          title="Filtros"
          action={
            activeFilterCount(shown) > 0 && (
              <Button variant="ghost" size="sm" className="text-primary" onClick={() => go({ ...shown, ...NO_LIST_FILTERS })}>
                Limpar tudo
              </Button>
            )
          }
        />
        <SheetScroll>
          <Row icon={<Calendar aria-hidden />} label="Período" value={periodLabel(shown)} onClick={() => setView("period")} />
          {lists.map(({ key, label, icon: Icon, options: values, extra }) => (
            <Row key={key} icon={<Icon aria-hidden />} label={label} value={selectionSummary([...values, ...(extra ?? [])], shown[key])} onClick={() => setView(key)} />
          ))}
        </SheetScroll>
      </>
    );
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpen} title="Filtros" trigger={trigger}>
      {body}
    </BottomSheet>
  );
}

function Row({ icon, label, value, onClick }: { icon: ReactNode; label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={MORE_ROW}>
      {icon}
      <span className="shrink-0">{label}</span>
      <span className={`ml-auto truncate text-sm first-letter:uppercase ${value ? "text-primary" : "text-faint"}`}>{value ?? "Todos"}</span>
      <ChevronRight className="size-4! text-faint!" aria-hidden />
    </button>
  );
}

function Radio({ on }: { on: boolean }) {
  return <span aria-hidden className={`size-5 shrink-0 rounded-full ${on ? "border-[6px] border-primary" : "border-[1.5px] border-faint"}`} />;
}
