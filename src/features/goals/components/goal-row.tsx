"use client";

import { useActionState, useCallback, useState } from "react";
import { formatBRL } from "@/lib/money";
import { deleteGoal } from "../actions";
import type { GoalStatus } from "../progress";
import type { MonthGoal } from "../queries";
import type { GoalFormState } from "../schema";
import { GoalForm, KIND_LABELS } from "./goal-form";

const initialState: GoalFormState = { ok: false };

const TONE: Record<GoalStatus, { bar: string; text: string }> = {
  over: { bar: "bg-red-600", text: "text-red-700" },
  "will-exceed": { bar: "bg-amber-500", text: "text-amber-800" },
  near: { bar: "bg-amber-500", text: "text-amber-800" },
  ok: { bar: "bg-zinc-700", text: "text-zinc-500" },
  reached: { bar: "bg-green-700", text: "text-green-800" },
  pending: { bar: "bg-zinc-700", text: "text-zinc-500" },
};

function statusText(goal: MonthGoal): string {
  const { status, remaining } = goal.progress;
  switch (status) {
    case "over":
      return `estourou em ${formatBRL(-remaining)}`;
    case "will-exceed":
      return `vai estourar em ${formatBRL(-remaining)}`;
    case "near":
      return `perto do teto · sobra ${formatBRL(remaining)}`;
    case "ok":
      return `sobra ${formatBRL(remaining)}`;
    case "reached":
      return "atingida";
    case "pending":
      return `faltam ${formatBRL(remaining)}`;
  }
}

function committedTitle(goal: MonthGoal): string | undefined {
  const parts = goal.committedParts;
  if (!parts || goal.progress.committed === 0) return undefined;
  return [
    parts.installments > 0 && `parcelas ${formatBRL(parts.installments)}`,
    parts.fixed > 0 && `fixos ${formatBRL(parts.fixed)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function GoalRow({ goal }: { goal: MonthGoal }) {
  const [editing, setEditing] = useState(false);
  const [, deleteAction, deleting] = useActionState(deleteGoal, initialState);
  const stopEditing = useCallback(() => setEditing(false), []);

  if (editing) {
    return (
      <li className="py-3">
        <GoalForm categories={[]} goal={goal} onDone={stopEditing} />
      </li>
    );
  }

  const { actual, committed, amount, status } = goal.progress;
  // The bar spans the goal or what passes it, whichever is larger; the goal is marked.
  const scale = Math.max(amount, actual + committed);
  const pct = (v: number) => `${(v / scale) * 100}%`;
  const tone = TONE[status];

  return (
    <li className="space-y-1.5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: goal.color }} />
        <span className="flex-1 font-medium">{goal.name}</span>
        <span className="text-xs text-zinc-500">{KIND_LABELS[goal.kind]}</span>
        <span className="tabular-nums">
          {formatBRL(actual)} <span className="text-zinc-500">de {formatBRL(amount)}</span>
        </span>
        <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
          Editar
        </button>
        <form
          action={deleteAction}
          onSubmit={(e) => {
            if (!confirm(`Excluir a meta de "${goal.name}"?`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={goal.id} />
          <button type="submit" disabled={deleting} className="btn-secondary text-red-600">
            Excluir
          </button>
        </form>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
        <span className={`absolute inset-y-0 left-0 ${tone.bar}`} style={{ width: pct(actual) }} />
        {committed > 0 && (
          <span
            className={`absolute inset-y-0 ${tone.bar} opacity-35`}
            style={{ left: pct(actual), width: pct(committed) }}
          />
        )}
        {scale > amount && <span className="absolute inset-y-0 w-0.5 bg-zinc-900" style={{ left: pct(amount) }} />}
      </div>
      <p className={`text-xs ${tone.text}`}>
        {statusText(goal)}
        {committed > 0 && (
          <span className="text-zinc-500" title={committedTitle(goal)}>
            {" "}
            · inclui {formatBRL(committed)} ainda previstos ({committedTitle(goal)})
          </span>
        )}
      </p>
    </li>
  );
}
