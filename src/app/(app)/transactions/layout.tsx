import { Suspense } from "react";
import { ActiveSectionTabs, SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: SectionTab[] = [
  { href: "/transactions", label: "Transações" },
  { href: "/transactions/debts", label: "A receber e a pagar" },
];

export default function TransactionsLayout({ children }: LayoutProps<"/transactions">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<SectionTabs tabs={TABS} pathname={null} />}>
        <ActiveSectionTabs tabs={TABS} />
      </Suspense>
      {children}
    </div>
  );
}
