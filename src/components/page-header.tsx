import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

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
  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" size="icon" className="max-sm:size-11" asChild>
        <Link href={prev} aria-label="Mês anterior">
          <ChevronLeft aria-hidden />
        </Link>
      </Button>
      <Title className={`text-center text-2xl font-semibold first-letter:uppercase ${className ?? ""}`}>{children}</Title>
      <Button variant="outline" size="icon" className="max-sm:size-11" asChild>
        <Link href={next} aria-label="Próximo mês">
          <ChevronRight aria-hidden />
        </Link>
      </Button>
    </div>
  );
}
