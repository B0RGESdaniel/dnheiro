import type { ReactNode } from "react";

export type ChartColumn<T> = { label: string; value: (row: T) => ReactNode };

/**
 * A chart's data as a table for screen readers: the chart itself only speaks through its hover tooltip.
 * sr-only goes on a wrapper: a table ignores width: 1px and, as wide as its content, widened the page on the phone.
 */
export function ChartTable<T extends { label: string }>({ caption, columns, rows }: { caption: string; columns: ChartColumn<T>[]; rows: T[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Mês</th>
            {columns.map((c) => (
              <th key={c.label} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {columns.map((c) => (
                <td key={c.label}>{c.value(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
