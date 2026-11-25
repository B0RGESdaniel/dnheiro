"use client";

import { useActionState, useEffect, useRef } from "react";
import { createSavingsGoal, updateSavingsGoal } from "../savings-actions";
import type { SavingsGoalItem } from "../savings-queries";
import type { SavingsFormState } from "../schema";

const initialState: SavingsFormState = { ok: false };

export const toReais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

type Props = { goal?: SavingsGoalItem; onDone?: () => void };

export function SavingsForm({ goal, onDone }: Props) {
  const [state, formAction, pending] = useActionState(goal ? updateSavingsGoal : createSavingsGoal, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok) return;
    if (!goal) formRef.current?.reset();
    onDone?.();
  }, [state, goal, onDone]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="grid gap-3 sm:grid-cols-[1fr_9rem_10rem_9rem_auto] sm:items-start"
    >
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <Field label="Objetivo" error={state.fieldErrors?.name}>
        <input
          name="name"
          defaultValue={goal?.name}
          placeholder="Ex.: Viagem, reserva de emergência"
          className="input"
          required
          maxLength={60}
        />
      </Field>
      <Field label="Valor alvo (R$)" error={state.fieldErrors?.targetAmount}>
        <input
          name="targetAmount"
          inputMode="decimal"
          defaultValue={goal ? toReais(goal.targetAmount) : undefined}
          placeholder="10.000,00"
          className="input tabular-nums"
          required
        />
      </Field>
      <Field label="Até (mês)" error={state.fieldErrors?.targetMonth}>
        <input name="targetMonth" type="month" defaultValue={goal?.targetMonth} className="input" required />
      </Field>
      <Field label="Já separado (R$)" error={state.fieldErrors?.savedAmount}>
        <input
          name="savedAmount"
          inputMode="decimal"
          defaultValue={goal ? toReais(goal.savedAmount) : undefined}
          placeholder="0,00"
          className="input tabular-nums"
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
