"use client";

import { useActionState, useEffect } from "react";
import { removeProjectRule, setProjectRule } from "../actions";
import type { ProjectRuleView } from "../queries";
import type { ProjectRuleFormState } from "../schema";

const initialState: ProjectRuleFormState = { ok: false };

type Props = { projectId: string; rule: ProjectRuleView | null; today: string; onDone: () => void };

/** The Inbox rule: matching transactions without a project are asked about, never assigned. */
export function ProjectRuleForm({ projectId, rule, today, onDone }: Props) {
  const [state, saveAction, saving] = useActionState(setProjectRule, initialState);
  const [removed, removeAction, removing] = useActionState(removeProjectRule, initialState);

  useEffect(() => {
    if (state.ok || removed.ok) onDone();
  }, [state, removed, onDone]);

  return (
    <div className="space-y-2 rounded-md bg-zinc-50 p-3">
      <p className="text-xs text-zinc-500">
        Transações sem projeto que casarem com o padrão vão para o Inbox para você confirmar. Nada é marcado sozinho.
      </p>
      <form action={saveAction} className="flex flex-wrap items-start gap-3">
        <input type="hidden" name="id" value={projectId} />
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-600">Tipo</span>
          <select name="matchType" defaultValue={rule?.matchType ?? "contains"} className="input w-32">
            <option value="contains">Contém</option>
            <option value="regex">Regex</option>
          </select>
        </label>
        <label className="flex min-w-64 flex-1 flex-col gap-1">
          <span className="text-xs text-zinc-600">Padrão</span>
          <input name="pattern" defaultValue={rule?.pattern} required maxLength={200} placeholder="RECEBIDA - FULANO" className="input" />
          {state.fieldErrors?.pattern && <span className="text-red-600">{state.fieldErrors.pattern}</span>}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-600">Sentido</span>
          <select name="direction" defaultValue={rule ? (rule.direction ?? "any") : "in"} className="input w-36">
            <option value="in">Só entradas</option>
            <option value="out">Só saídas</option>
            <option value="any">Ambos</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-zinc-600">A partir de</span>
          <input name="since" type="date" defaultValue={rule?.since ?? today} required className="input" />
          {state.fieldErrors?.since && <span className="text-red-600">{state.fieldErrors.since}</span>}
        </label>
        <div className="flex gap-2 self-end">
          <button type="submit" disabled={saving} className="btn-primary">
            Salvar regra
          </button>
          <button type="button" onClick={onDone} className="btn-secondary">
            Cancelar
          </button>
        </div>
      </form>
      {rule && (
        <form action={removeAction}>
          <input type="hidden" name="id" value={projectId} />
          <button type="submit" disabled={removing} className="text-xs text-red-600 underline">
            Remover regra
          </button>
        </form>
      )}
      {state.message && !state.ok && <p className="text-sm text-red-600">{state.message}</p>}
    </div>
  );
}
