import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SalaryCard } from "@/features/income/components/salary-card";
import { getSalary } from "@/features/income/queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { todayInSaoPaulo } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export default function SalaryPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Salário e férias" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <SalaryView />
      </Suspense>
    </div>
  );
}

async function SalaryView() {
  await requireSession();
  const [salary, categories] = await Promise.all([getSalary(), listCategoryOptions()]);
  return (
    <div className="max-w-2xl">
      <SalaryCard salary={salary} categories={categories.map(({ id, name }) => ({ id, name }))} year={Number(todayInSaoPaulo().slice(0, 4))} />
    </div>
  );
}
