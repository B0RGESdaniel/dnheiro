import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A month title between previous/next arrows; the title keeps a minimum width so the arrows don't jump.
 * Only the first letter is raised ("Novembro de 2026"). `as`: the month is the page's title unless the page has its own.
 */
export function MonthNav({
  prev,
  next,
  className,
  as: Title = "h1",
  children,
}: {
  prev: string;
  next: string;
  className?: string;
  as?: "h1" | "p";
  children: ReactNode;
}) {
  const arrow = "btn-secondary inline-flex size-11 shrink-0 sm:size-9 items-center justify-center p-0";
  return (
    <div className="flex items-center gap-3">
      <Link href={prev} className={arrow} aria-label="Mês anterior">
        <ChevronLeft className="size-4" aria-hidden />
      </Link>
      <Title className={`text-center text-2xl font-semibold first-letter:uppercase ${className ?? ""}`}>{children}</Title>
      <Link href={next} className={arrow} aria-label="Próximo mês">
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}
