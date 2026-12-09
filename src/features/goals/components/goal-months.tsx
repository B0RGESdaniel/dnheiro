import { formatYearMonth, type YearMonth } from "@/lib/dates";

/** A monthly goal's bar split into one piece per month (`goalMonths`): filled by that month's contribution, this month on a lighter track. */
export function GoalMonths({ months, color }: { months: { month: YearMonth; fill: number; current: boolean }[]; color: string }) {
  const done = months.filter((m) => !m.current && m.fill >= 1).length;
  return (
    <span role="img" aria-label={`${done} de ${months.length} meses com o aporte completo`} className="flex gap-1">
      {months.map((m) => (
        <span key={m.month} title={formatYearMonth(m.month)} className={`flex h-1.5 flex-1 overflow-hidden rounded-full ${m.current ? "bg-bar-muted/45" : "bg-bar-soft"}`}>
          {m.fill > 0 && <span className="h-full" style={{ width: `${m.fill * 100}%`, backgroundColor: color }} />}
        </span>
      ))}
    </span>
  );
}
