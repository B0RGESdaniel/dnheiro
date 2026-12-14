"use client";

import { ArrowLeftRight, Calendar, CalendarRange, CircleCheck, CreditCard, ListFilter, Search, Shapes, Tag, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic, useRef, useState, type KeyboardEventHandler, type Ref } from "react";
import { flushSync } from "react-dom";
import { ColorDot } from "@/components/color-dot";
import { ColorPill } from "@/components/color-pill";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatIsoDate, formatYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { activeFilterCount, ANY_RECURRING, filtersToSearch, UNCATEGORIZED, type PeriodPreset, type TransactionFilters } from "../filters";
import { Button } from "@/components/ui/button";
import { SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { FilterSheet } from "./filter-sheet";

export type Option = { id: string; name: string; color?: string };

type Props = FilterOptions & { filters: TransactionFilters; current: YearMonth };

const PERIOD_PARAMS = ["m", "period", "from", "to"];

/** The current filters as hidden fields, but `omit`: a GET form changes only its own fields. */
function Hidden({ filters, omit }: { filters: TransactionFilters; omit: string[] }) {
  const params = new URLSearchParams(filtersToSearch(filters, { page: 1 }));
  return [...params]
    .filter(([name]) => !omit.includes(name))
    .map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
}

const PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: "last-3-months", label: "Últimos 3 meses" },
  { value: "this-year", label: "Este ano" },
  { value: "last-year", label: "Ano passado" },
];

function inclusiveTo(filters: TransactionFilters): string {
  const d = new Date(`${filters.to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function periodLabel(filters: TransactionFilters): string {
  if (filters.month) return formatYearMonth(filters.month);
  const preset = PRESETS.find((p) => p.value === filters.period);
  if (preset) return preset.label;
  return `${formatIsoDate(filters.from)} – ${formatIsoDate(inclusiveTo(filters))}`;
}

const CUSTOM = "custom";

type ListKey = "accountIds" | "categoryIds" | "projectIds" | "kinds" | "recurring" | "review";

export type FilterOptions = { accounts: Option[]; categories: Option[]; projects: Option[]; recurring: Option[] };

export type FilterList = { key: ListKey; label: string; icon: LucideIcon; options: Option[]; extra?: Option[]; pill?: boolean };

/** The list filters, in menu order. */
export function filterLists({ accounts, categories, projects, recurring }: FilterOptions): FilterList[] {
  return [
    { key: "accountIds", label: "Conta", icon: CreditCard, options: accounts },
    { key: "categoryIds", label: "Categoria", icon: Shapes, options: categories, extra: [{ id: UNCATEGORIZED, name: "Sem categoria" }], pill: true },
    { key: "recurring", label: "Recorrente", icon: CalendarRange, options: recurring, extra: [{ id: ANY_RECURRING, name: "Qualquer recorrente" }] },
    {
      key: "review",
      label: "Revisão",
      icon: CircleCheck,
      options: [
        { id: "pending", name: "Não revisadas" },
        { id: "reviewed", name: "Revisadas" },
      ],
    },
    { key: "projectIds", label: "Tag", icon: Tag, options: projects },
    {
      key: "kinds",
      label: "Tipo",
      icon: ArrowLeftRight,
      options: [
        { id: "regular", name: "Regulares" },
        { id: "income", name: "Renda" },
        { id: "transfer", name: "Transferências" },
      ],
    },
  ];
}

export const NO_LIST_FILTERS = { accountIds: [], categoryIds: [], projectIds: [], kinds: [], recurring: [], review: [] } satisfies Pick<TransactionFilters, ListKey>;

/** Filters applied as they change, through the URL. */
export function useFilterNav(filters: TransactionFilters) {
  const router = useRouter();
  // A menu stays open while the page reloads behind it: the checks follow the click right away.
  const [shown, setShown] = useOptimistic(filters);
  const go = (next: TransactionFilters) =>
    startTransition(() => {
      setShown(next);
      router.push(`/transactions${filtersToSearch(next, { page: 1 })}`);
    });
  const toggle = (key: ListKey, value: string) => {
    const values: string[] = shown[key];
    go({ ...shown, [key]: values.includes(value) ? values.filter((v) => v !== value) : [...values, value] });
  };
  return { shown, go, toggle };
}

type MenuProps = FilterOptions & { current: YearMonth; nav: ReturnType<typeof useFilterNav> };

/** The filter menu's items, one submenu per filter. */
export function FilterMenuContent({ current, nav: { shown, go, toggle }, ...options }: MenuProps) {
  return (
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuLabel className="text-xs text-muted-foreground">Filtrar por</DropdownMenuLabel>
      <PeriodMenu filters={shown} current={current} go={go} />
      {filterLists(options).map((list) => (
        <ListMenu key={list.key} label={list.label} icon={list.icon} options={list.options} extra={list.extra} pill={list.pill} selected={shown[list.key]} onToggle={(value) => toggle(list.key, value)} />
      ))}
      {activeFilterCount(shown) > 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              go({ ...shown, ...NO_LIST_FILTERS });
            }}
            className="text-primary focus:text-primary"
          >
            Limpar tudo
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  );
}

/**
 * In the top bar: the search (on Enter) and the filter menu. On the phone the search is a magnifier that turns the
 * top bar into the field, and the filters open in a sheet.
 */
export function FilterBar({ filters, current, ...options }: Props) {
  const nav = useFilterNav(filters);
  const active = activeFilterCount(nav.shown);
  const isMobile = useIsMobile();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Focused in the tap itself: iOS opens the keyboard only for a focus inside the gesture.
  function startSearch() {
    flushSync(() => setSearching(true));
    searchRef.current?.focus();
  }

  const button = (
    <Button variant="outline" size="sm" data-active={active > 0}>
      <ListFilter className="size-4" aria-hidden />
      <span className="hidden first-letter:uppercase sm:inline">{periodLabel(nav.shown)}</span>
      <span className="sm:hidden">Filtros</span>
      {active > 0 && <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums">{active}</span>}
    </Button>
  );

  return (
    <div className="flex min-w-0 items-center gap-2">
      <SearchForm filters={filters} className="min-w-0 max-md:hidden" inputClassName="w-40 sm:w-64" />
      <Button variant="ghost" size="icon" onClick={startSearch} aria-label="Buscar na descrição" className={`md:hidden ${filters.q ? "text-primary" : ""}`}>
        <Search className="size-5" aria-hidden />
      </Button>
      {searching && (
        // Over the whole top bar (the header is positioned), the field and Cancelar.
        <div className="absolute inset-0 z-10 flex items-center gap-2 bg-background px-4 md:hidden" onKeyDown={(e) => e.key === "Escape" && setSearching(false)}>
          <SearchForm filters={filters} className="min-w-0 flex-1" inputRef={searchRef} />
          <Button variant="ghost" onClick={() => setSearching(false)} className="text-primary">
            Cancelar
          </Button>
        </div>
      )}
      {isMobile ? (
        <FilterSheet open={sheetOpen} onOpenChange={setSheetOpen} current={current} nav={nav} trigger={<SheetTrigger asChild>{button}</SheetTrigger>} {...options} />
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
          <FilterMenuContent current={current} nav={nav} {...options} />
        </DropdownMenu>
      )}
    </div>
  );
}

/** The search on Enter, through the URL; the other filters ride along. */
function SearchForm({ filters, className, inputClassName = "", inputRef }: { filters: TransactionFilters; className: string; inputClassName?: string; inputRef?: Ref<HTMLInputElement> }) {
  return (
    <form action="/transactions" className={className}>
      <Hidden filters={filters} omit={["q"]} />
      <input
        // Uncontrolled: remount so the text follows the URL.
        key={filters.q}
        ref={inputRef}
        name="q"
        type="search"
        enterKeyHint="search"
        defaultValue={filters.q}
        placeholder="Buscar na descrição"
        aria-label="Buscar na descrição"
        className={`input py-1.5 ${inputClassName}`}
      />
    </form>
  );
}

function SubTrigger({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value?: string }) {
  return (
    <DropdownMenuSubTrigger className="gap-2.5">
      <Icon aria-hidden />
      <span className="flex-1">{label}</span>
      {value && <span className="max-w-24 truncate text-xs text-primary first-letter:uppercase">{value}</span>}
    </DropdownMenuSubTrigger>
  );
}

/** The period choices: this month, last month, a month reached some other way, the presets. */
export function periodOptions(filters: TransactionFilters, current: YearMonth, go: (next: TransactionFilters) => void) {
  const lastMonth = shiftYearMonth(current, -1);
  const value = filters.month ? `m:${filters.month}` : (filters.period ?? CUSTOM);
  const options = [
    { value: `m:${current}`, label: "Este mês" },
    { value: `m:${lastMonth}`, label: "Mês passado" },
    // A month reached some other way (e.g. a link from Categorias).
    ...(filters.month && filters.month !== current && filters.month !== lastMonth ? [{ value, label: formatYearMonth(filters.month) }] : []),
    ...PRESETS,
  ];
  const choose = (picked: string) => {
    if (picked.startsWith("m:")) go({ ...filters, month: picked.slice(2), period: null });
    else go({ ...filters, month: null, period: picked as PeriodPreset });
  };
  return { value, options, choose };
}

/** "Personalizado": two dates, applied with the button. */
export function CustomPeriodForm({ filters, custom, className, onKeyDown }: { filters: TransactionFilters; custom: boolean; className: string; onKeyDown?: KeyboardEventHandler }) {
  return (
    <form action="/transactions" className={className} onKeyDown={onKeyDown}>
      <Hidden filters={filters} omit={PERIOD_PARAMS} />
      <p className="text-xs text-muted-foreground">Personalizado</p>
      <div className="flex gap-2">
        <input name="from" type="date" required aria-label="De" defaultValue={custom ? filters.from : ""} className="input w-full py-1 text-xs" />
        <input name="to" type="date" required aria-label="Até" defaultValue={custom ? inclusiveTo(filters) : ""} className="input w-full py-1 text-xs" />
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm">
          Aplicar
        </Button>
      </div>
    </form>
  );
}

function PeriodMenu({ filters, current, go }: { filters: TransactionFilters; current: YearMonth; go: (next: TransactionFilters) => void }) {
  const { value, options, choose } = periodOptions(filters, current, go);

  return (
    <DropdownMenuSub>
      <SubTrigger icon={Calendar} label="Período" value={periodLabel(filters)} />
      <DropdownMenuSubContent className="w-64">
        <DropdownMenuRadioGroup value={value} onValueChange={choose}>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} onSelect={(e) => e.preventDefault()}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <CustomPeriodForm filters={filters} custom={value === CUSTOM} className="space-y-2 px-2 py-1.5" onKeyDown={(e) => e.stopPropagation()} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** What a list filter is set to: the one name, or how many; nothing when unset. */
export function selectionSummary(all: Option[], selected: string[]): string | undefined {
  if (selected.length === 1) return all.find((o) => o.id === selected[0])?.name;
  return selected.length > 1 ? String(selected.length) : undefined;
}

type ListMenuProps = { label: string; icon: LucideIcon; options: Option[]; extra?: Option[]; pill?: boolean; selected: string[]; onToggle: (value: string) => void };

/** Any of the checked values; long lists get a search. */
function ListMenu({ label, icon, options, extra = [], pill, selected, onToggle }: ListMenuProps) {
  const [query, setQuery] = useState("");
  const all = [...options, ...extra];
  const summary = selectionSummary(all, selected);
  const searchable = all.length > 6;
  const matches = (o: Option) => o.name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"));
  const shownOptions = options.filter(matches);
  const shownExtra = extra.filter(matches);
  const item = (o: Option) => (
    <DropdownMenuCheckboxItem key={o.id} checked={selected.includes(o.id)} onCheckedChange={() => onToggle(o.id)} onSelect={(e) => e.preventDefault()}>
      {pill && o.color ? (
        <ColorPill color={o.color}>{o.name}</ColorPill>
      ) : (
        <>
          {o.color && <ColorDot color={o.color} />}
          <span className="truncate">{o.name}</span>
        </>
      )}
    </DropdownMenuCheckboxItem>
  );

  return (
    <DropdownMenuSub onOpenChange={(open) => !open && setQuery("")}>
      <SubTrigger icon={icon} label={label} value={summary} />
      <DropdownMenuSubContent className="w-64 p-0">
        {searchable && (
          <label className="flex items-center gap-2 border-b border-divider px-3 py-2">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Keep the menu's typeahead from taking the keys.
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Buscar"
              aria-label={`Buscar ${label.toLowerCase()}`}
              className="w-full bg-transparent text-sm outline-none placeholder:text-faint"
            />
          </label>
        )}
        <div className="max-h-72 overflow-y-auto p-1">
          {shownOptions.map(item)}
          {shownExtra.length > 0 && shownOptions.length > 0 && <DropdownMenuSeparator />}
          {shownExtra.map(item)}
          {shownOptions.length + shownExtra.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nada encontrado.</p>}
        </div>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
