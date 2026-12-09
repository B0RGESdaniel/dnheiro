import type { ReactNode } from "react";

/** A tooltip of the page: the month, then one line per series (a mark, the name, the value). */
export function Box({ title, rows }: { title: ReactNode; rows: { color?: string; dashed?: boolean; name: string; value: ReactNode }[] }) {
  return (
    <div className="grid min-w-36 gap-1.5 rounded-lg border border-input bg-popover px-2.5 py-2 text-xs shadow-xl">
      <div className="font-medium">{title}</div>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2">
          {r.color && (
            <span
              aria-hidden
              className={r.dashed ? "w-2.5 border-t-[1.5px] border-dashed" : "size-2.5 rounded-[2px]"}
              style={r.dashed ? { borderColor: r.color } : { background: r.color }}
            />
          )}
          <span className="text-muted-foreground">{r.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{r.value}</span>
        </div>
      ))}
    </div>
  );
}
