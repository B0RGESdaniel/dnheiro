import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { ColorDot } from "@/components/color-dot";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { ProjectListItem } from "../queries";
import { span } from "../format";

/** The tags as rows; each opens its own page. */
export function ProjectList({ projects }: { projects: ProjectListItem[] }) {
  return (
    <ul className="card divide-y divide-divider p-0">
      {projects.map((p) => (
        <li key={p.id}>
          <Link
            href={`/transactions/tags/${p.id}`}
            className={`flex items-center gap-3 px-4 py-3 hover:bg-muted/60 ${p.completedOn ? "opacity-75" : ""}`}
          >
            <ColorDot color={p.color} className="size-2.5" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.name}</span>
              <span className="block text-xs text-muted-foreground">
                {[
                  p.completedOn ? `concluída em ${formatIsoDate(p.completedOn)}` : span(p.summary.first, p.summary.last),
                  p.summary.count === 0 ? "nenhuma transação" : `${p.summary.count} ${p.summary.count === 1 ? "transação" : "transações"}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {p.summary.count > 0 && (
              <span className="hidden gap-6 text-right text-sm tabular-nums sm:flex">
                <Amount label="Entrou" value={p.summary.income} className={p.summary.income > 0 ? "text-positive" : ""} />
                <Amount label="Saiu" value={-p.summary.expense} />
              </span>
            )}
            {p.summary.count > 0 && (
              <Amount label="Resultado" value={p.summary.net} className="w-28 text-right text-sm font-medium tabular-nums" signed />
            )}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Amount({ label, value, className = "", signed = false }: { label: string; value: number; className?: string; signed?: boolean }) {
  return (
    <span className={className}>
      <span className="block text-[11px] font-normal text-muted-foreground">{label}</span>
      {signed && value > 0 ? "+" : ""}
      {formatBRL(value)}
    </span>
  );
}
