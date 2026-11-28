"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createRecurring, draftRecurring } from "@/features/recurring/actions";
import { RecurringForm } from "@/features/recurring/components/recurring-form";
import type { RecurringInput } from "@/features/recurring/schema";
import type { CategoryOption } from "./transaction-columns";

/** "Tornar recorrente": drafts a recurring item from these occurrences and opens it to confirm. */
export function MakeRecurring({
  ids,
  categoryId,
  accounts,
  categories,
  onDone,
  children,
}: {
  ids: string[];
  /** The category to suggest (the selection's, when they share one). */
  categoryId: string | null;
  accounts: { id: string; name: string }[];
  categories: CategoryOption[];
  onDone?: () => void;
  children: (props: { onClick: () => void; disabled: boolean }) => ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<RecurringInput | null>(null);
  const [error, setError] = useState<string | null>(null);

  function start() {
    setError(null);
    startTransition(async () => {
      const result = await draftRecurring(ids);
      if (!result.ok) return setError(result.message);
      setDraft({ ...result.draft, kind: "other", charges: result.draft.charges.map((c) => ({ ...c, id: null })), windowDays: 2, categoryId });
    });
  }

  return (
    <>
      {children({ onClick: start, disabled: pending })}
      {error && <span className="text-xs text-destructive">{error}</span>}
      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Novo recorrente</DialogTitle>
            <DialogDescription>
              Preenchido a partir {ids.length === 1 ? "desta transação" : `das ${ids.length} transações selecionadas`}. As outras ocorrências do
              histórico são reconhecidas ao salvar.
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <RecurringForm
              defaults={draft}
              accounts={accounts}
              categories={categories}
              submitLabel="Criar recorrente"
              onSubmit={(input) => createRecurring(input, ids)}
              onDone={() => {
                setDraft(null);
                onDone?.();
              }}
              onCancel={() => setDraft(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
