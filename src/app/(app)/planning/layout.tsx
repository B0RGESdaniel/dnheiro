import { Suspense } from "react";
import { ActiveSectionTabs, SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: SectionTab[] = [
  { href: "/planning", label: "Orçamento" },
  { href: "/planning/upcoming", label: "Próximos meses" },
  { href: "/planning/recurring", label: "Recorrentes" },
  { href: "/planning/projects", label: "Projetos" },
  { href: "/planning/debts", label: "A receber e a pagar" },
  { href: "/planning/reserves", label: "Reservas" },
];

export default function PlanningLayout({ children }: LayoutProps<"/planning">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<SectionTabs tabs={TABS} pathname={null} />}>
        <ActiveSectionTabs tabs={TABS} />
      </Suspense>
      {children}
    </div>
  );
}
