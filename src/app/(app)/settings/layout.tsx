import { Suspense } from "react";
import { ActiveSectionTabs, SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: SectionTab[] = [
  { href: "/settings", label: "Contas e cartões" },
  { href: "/settings/categories", label: "Categorias" },
  { href: "/settings/rules", label: "Regras" },
  { href: "/settings/salary", label: "Salário e férias" },
  { href: "/settings/data", label: "Sincronizar e importar" },
];

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<SectionTabs tabs={TABS} pathname={null} />}>
        <ActiveSectionTabs tabs={TABS} />
      </Suspense>
      {children}
    </div>
  );
}
