"use client";

import { useActionState, useCallback, useState } from "react";
import { formatYearMonth } from "@/lib/dates";
import { formatBRL, toReais } from "@/lib/money";
import { deleteSavingsGoal, updateSavedAmount } from "../savings-actions";
import type { SavingsGoalItem } from "../savings-queries";
import type { SavingsFormState } from "../schema";
import { SavingsForm } from "./savings-form";

const initialState: SavingsFormState = { ok: false };

const updatedAt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

function paceText({ pace, targetMonth }: SavingsGoalItem): string {
  if (targetMonth === null) return pace.status === "reached" ? "atingido · sem prazo" : `faltam ${formatBRL(pace.remaining)} · sem prazo`;
  const until = formatYearMonth(targetMonth);
  switch (pace.status) {
    case "reached":
      return "atingido";
    case "open":
      return `faltam ${formatBRL(pace.remaining)}`;
    case "overdue":
      return `prazo era ${until} · faltam ${formatBRL(pace.remaining)}`;
    case "active":
      return `faltam ${formatBRL(pace.remaining)} até ${until} → ${formatBRL(pace.perMonth)}/mês${
        pace.monthsLeft === 1 ? " (último mês)" : ` por ${pace.monthsLeft} meses`
      }`;
  }
}

function sourceText({ linked, manualAmount, savedUpdatedAt }: SavingsGoalItem): string {
  const manual = `${formatBRL(manualAmount)} à mão (atualizado em ${updatedAt.format(savedUpdatedAt)})`;
  if (linked.length === 0) return manual;
  const invested = linked.reduce((sum, i) => sum + i.balance, 0);
  const inInvestments = `${formatBRL(invested)} em ${linked.length} ${linked.length === 1 ? "investimento" : "investimentos"}`;
  return manualAmount > 0 ? `${inInvestments} + ${manual}` : inInvestments;
}

export function SavingsRow({ goal }: { goal: SavingsGoalItem }) {
  const [editing, setEditing] = useState(false);
  const [savedState, savedAction, saving] = useActionState(updateSavedAmount, initialState);
  const [, deleteAction, deleting] = useActionState(deleteSavingsGoal, initialState);
  const stopEditing = useCallback(() => setEditing(false), []);

  if (editing) {
    return (
      <li className="py-3">
        <SavingsForm goal={goal} onDone={stopEditing} />
      </li>
    );
  }

  const share = Math.min(goal.savedAmount / goal.targetAmount, 1);
  const tone =
    goal.pace.status === "reached" ? "text-green-800" : goal.pace.status === "overdue" ? "text-red-700" : "text-zinc-500";

  return (
    <li className="space-y-1.5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex-1 font-medium">{goal.name}</span>
        <span className="tabular-nums">
          {formatBRL(goal.savedAmount)} <span className="text-zinc-500">de {formatBRL(goal.targetAmount)}</span>
        </span>
        <form action={savedAction} className="flex items-center gap-1" key={goal.manualAmount}>
          <input type="hidden" name="id" value={goal.id} />
          <label className="sr-only" htmlFor={`saved-${goal.id}`}>
            Valor fora dos investimentos
          </label>
          <input
            id={`saved-${goal.id}`}
            name="savedAmount"
            inputMode="decimal"
            title="Valor fora dos investimentos vinculados"
            defaultValue={toReais(goal.manualAmount)}
            className="input h-8 w-28 tabular-nums"
          />
          <button type="submit" disabled={saving} className="btn-secondary">
            Atualizar
          </button>
        </form>
        <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
          Editar
        </button>
        <form
          action={deleteAction}
          onSubmit={(e) => {
            if (!confirm(`Excluir o objetivo "${goal.name}"?`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={goal.id} />
          <button type="submit" disabled={deleting} className="btn-secondary text-red-600">
            Excluir
          </button>
        </form>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
        <span
          className={`block h-full ${goal.pace.status === "reached" ? "bg-green-700" : "bg-zinc-700"}`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <p className={`text-xs ${tone}`}>
        {paceText(goal)}
        <span className="text-zinc-400"> · {sourceText(goal)}</span>
      </p>
      {savedState.fieldErrors?.savedAmount && <p className="text-xs text-red-600">{savedState.fieldErrors.savedAmount}</p>}
    </li>
  );
}
