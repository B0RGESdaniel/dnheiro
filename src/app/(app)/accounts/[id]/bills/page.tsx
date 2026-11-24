import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BillCard } from "@/features/bills/components/bill-card";
import { getCard, listBills } from "@/features/bills/queries";
import { requireSession } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function BillsPage({ params }: PageProps<"/accounts/[id]/bills">) {
  return (
    <div className="space-y-6">
      <Link href="/accounts" className="text-sm text-zinc-500 hover:text-zinc-900">
        ← Contas e cartões
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <Bills params={params} />
      </Suspense>
    </div>
  );
}

async function Bills({ params }: Pick<PageProps<"/accounts/[id]/bills">, "params">) {
  await requireSession();
  const { id } = await params;
  const card = UUID.test(id) ? await getCard(id) : null;
  if (!card) notFound();
  const bills = await listBills(card.id);

  return (
    <>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Faturas · {card.name}</h1>
        <p className="text-sm text-zinc-500">
          Vincule o pagamento feito pela conta corrente a cada fatura: ele passa a contar como transferência, e o
          gasto fica só nas compras.
        </p>
      </div>
      {bills.length === 0 ? (
        <p className="text-sm text-zinc-500">
          Nenhuma fatura ainda. Importe uma em{" "}
          <Link href="/import" className="underline">
            Importar
          </Link>
          .
        </p>
      ) : (
        <ul className="space-y-4">
          {bills.map((bill) => (
            <BillCard key={bill.id} bill={bill} />
          ))}
        </ul>
      )}
    </>
  );
}
