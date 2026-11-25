"use client";

import { useActionState, useEffect, useRef } from "react";
import { createGoal, updateGoal } from "../actions";
import type { GoalKind } from "../progress";
import type { GoalFormState } from "../schema";

const initialState: GoalFormState = { ok: false };

export const KIND_LABELS: Record<GoalKind, string> = { cap: "Teto de gasto", target: "Meta de receita" };

type Props = {
  /** Categories without a goal yet (creating). */
  categories: { id: string; name: string }[];
  goal?: { id: string; categoryId: string; name: string; kind: GoalKind; amount: number };
  onDone?: () => void;
};

const toReais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export function GoalForm({ categories, goal, onDone }: Props) {
  const [state, formAction, pending] = useActionState(goal ? updateGoal : createGoal, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok) return;
    if (!goal) formRef.current?.reset();
    onDone?.();
  }, [state, goal, onDone]);

  if (!goal && categories.length === 0) {
    return <p className="text-sm text-zinc-500">Todas as categorias já têm meta.</p>;
  }

  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-[1fr_11rem_9rem_auto] sm:items-start">
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <Field label="Categoria" error={state.fieldErrors?.categoryId}>
        {goal ? (
          <>
            <input type="hidden" name="categoryId" value={goal.categoryId} />
            <span className="input bg-zinc-50 text-zinc-600">{goal.name}</span>
          </>
        ) : (
          <select name="categoryId" className="input" required defaultValue="">
            <option value="" disabled>
              Escolha…
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Tipo" error={state.fieldErrors?.kind}>
        <select name="kind" className="input" defaultValue={goal?.kind ?? "cap"}>
          {(Object.keys(KIND_LABELS) as GoalKind[]).map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Por mês (R$)" error={state.fieldErrors?.amount}>
        <input
          name="amount"
          inputMode="decimal"
          defaultValue={goal ? toReais(goal.amount) : undefined}
          placeholder="800,00"
          className="input tabular-nums"
          required
        />
      </Field>
      <div className="flex gap-2 sm:pt-6">
        <button type="submit" disabled={pending} className="btn-primary">
          {goal ? "Salvar" : "Adicionar"}
        </button>
        {goal && onDone && (
          <button type="button" onClick={onDone} className="btn-secondary">
            Cancelar
          </button>
        )}
      </div>
      {state.message && !state.ok && <p className="text-sm text-red-600 sm:col-span-full">{state.message}</p>}
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-zinc-600">{label}</span>
      {children}
      {error && <span className="text-red-600">{error}</span>}
    </label>
  );
}
