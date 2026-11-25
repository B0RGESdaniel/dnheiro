"use client";

import { useActionState, useEffect, useRef } from "react";
import { toReais } from "@/lib/money";
import { createDebt, updateDebt } from "../actions";
import type { DebtListItem } from "../queries";
import type { DebtFormState } from "../schema";

const initialState: DebtFormState = { ok: false };

type Props = { debt?: DebtListItem; today: string; onDone?: () => void };

export function DebtForm({ debt, today, onDone }: Props) {
  const [state, formAction, pending] = useActionState(debt ? updateDebt : createDebt, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state.fieldErrors ?? {};

  useEffect(() => {
    if (!state.ok) return;
    if (!debt) formRef.current?.reset();
    onDone?.();
  }, [state, debt, onDone]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-3 text-sm sm:grid-cols-6">
      {debt && <input type="hidden" name="id" value={debt.id} />}
      <label className="flex flex-col gap-1 sm:col-span-1">
        <span className="text-zinc-600">Tipo</span>
        <select name="direction" defaultValue={debt?.direction ?? "in"} className="input">
          <option value="in">A receber</option>
          <option value="out">A pagar</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 sm:col-span-3">
        <span className="text-zinc-600">Descrição</span>
        <input name="name" defaultValue={debt?.name} required maxLength={60} placeholder="Fulano – jantar" className="input" />
        {errors.name && <span className="text-red-600">{errors.name}</span>}
      </label>
      <label className="flex flex-col gap-1 sm:col-span-1">
        <span className="text-zinc-600">Valor</span>
        <input
          name="amount"
          inputMode="decimal"
          defaultValue={debt ? toReais(debt.amount) : undefined}
          required
          placeholder="0,00"
          className="input"
        />
        {errors.amount && <span className="text-red-600">{errors.amount}</span>}
      </label>
      <label className="flex flex-col gap-1 sm:col-span-1">
        <span className="text-zinc-600">Vencimento</span>
        <input name="dueDate" type="date" defaultValue={debt?.dueDate ?? ""} className="input" />
        {errors.dueDate && <span className="text-red-600">{errors.dueDate}</span>}
      </label>

      <label className="flex flex-col gap-1 sm:col-span-1">
        <span className="text-zinc-600">Nome no extrato</span>
        <select name="matchType" defaultValue={debt?.matchType ?? "contains"} className="input">
          <option value="contains">Contém</option>
          <option value="regex">Regex</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 sm:col-span-3">
        <span className="text-zinc-600">Padrão (opcional)</span>
        <input name="pattern" defaultValue={debt?.pattern ?? ""} maxLength={200} placeholder="FULANO DE TAL" className="input" />
        {errors.pattern && <span className="text-red-600">{errors.pattern}</span>}
      </label>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className="text-zinc-600">Procurar a partir de</span>
        <input name="startDate" type="date" defaultValue={debt?.startDate ?? today} required className="input" />
        {errors.startDate && <span className="text-red-600">{errors.startDate}</span>}
      </label>

      <p className="text-xs text-zinc-500 sm:col-span-6">
        Com o nome, qualquer transação dessa pessoa no sentido certo vai para o Inbox (aceita pagamento parcial). Sem nome, só uma
        transação no valor exato do que falta.
      </p>
      <div className="flex gap-2 sm:col-span-6">
        <button type="submit" disabled={pending} className="btn-primary">
          {debt ? "Salvar" : "Adicionar"}
        </button>
        {debt && onDone && (
          <button type="button" onClick={onDone} className="btn-secondary">
            Cancelar
          </button>
        )}
      </div>
      {state.message && !state.ok && <p className="text-red-600 sm:col-span-6">{state.message}</p>}
    </form>
  );
}
