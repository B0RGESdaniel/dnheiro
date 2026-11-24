"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createRule, testPattern, updateRule } from "../actions";
import type { MatchType } from "../engine";
import type { RuleListItem } from "../queries";
import { MATCH_TYPE_LABELS, TRANSFER_OPTION, type PatternTestResult, type RuleFormState } from "../schema";

const initialState: RuleFormState = { ok: false };
const TEST_DEBOUNCE_MS = 300;

type CategoryOption = { id: string; name: string };

type Props = {
  categories: CategoryOption[];
  rule?: RuleListItem;
  /** Prefill for a new rule (e.g. suggested from a transaction). */
  defaults?: { pattern?: string; categoryId?: string };
  onDone?: () => void;
};

export function RuleForm({ categories, rule, defaults, onDone }: Props) {
  const [state, formAction, pending] = useActionState(rule ? updateRule : createRule, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const [matchType, setMatchType] = useState<MatchType>(rule?.matchType ?? "contains");
  const [pattern, setPattern] = useState(rule?.pattern ?? defaults?.pattern ?? "");
  const [test, setTest] = useState<PatternTestResult | null>(null);
  const [seenState, setSeenState] = useState(state);

  // After creating a rule, clear the controlled fields for the next one.
  if (state !== seenState) {
    setSeenState(state);
    if (state.ok && !rule) {
      setPattern("");
      setMatchType("contains");
      setTest(null);
    }
  }

  useEffect(() => {
    if (!state.ok) return;
    if (!rule) formRef.current?.reset();
    onDone?.();
  }, [state, rule, onDone]);

  useEffect(() => {
    if (pattern.trim() === "") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await testPattern(matchType, pattern);
      if (!cancelled) setTest(result);
    }, TEST_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [matchType, pattern]);

  const errors = state.fieldErrors;

  return (
    <form ref={formRef} action={formAction} className="space-y-2">
      {rule && <input type="hidden" name="id" value={rule.id} />}
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr_12rem_6rem_auto] sm:items-start">
        <Field label="Tipo" error={errors?.matchType}>
          <select
            name="matchType"
            value={matchType}
            onChange={(e) => setMatchType(e.target.value as MatchType)}
            className="input"
          >
            {Object.entries(MATCH_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Padrão" error={errors?.pattern}>
          <input
            name="pattern"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder={matchType === "regex" ? "^(UBER|99)\\b" : "IFOOD"}
            required
            maxLength={200}
            className="input font-mono"
          />
        </Field>
        <Field label="Ação" error={errors?.target}>
          <select
            name="target"
            defaultValue={rule ? (rule.action === "transfer" ? TRANSFER_OPTION : (rule.categoryId ?? "")) : (defaults?.categoryId ?? "")}
            required
            className="input"
          >
            <option value="" disabled>
              Escolha…
            </option>
            <option value={TRANSFER_OPTION}>⇄ Marcar como transferência</option>
            <optgroup label="Categorizar em">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
        <Field label="Prioridade" error={errors?.priority}>
          <input name="priority" type="number" step={1} defaultValue={rule?.priority ?? 0} className="input" />
        </Field>
        <div className="flex gap-2 sm:pt-6">
          <button type="submit" disabled={pending} className="btn-primary">
            {rule ? "Salvar" : "Adicionar"}
          </button>
          {onDone && rule && (
            <button type="button" onClick={onDone} className="btn-secondary">
              Cancelar
            </button>
          )}
        </div>
      </div>
      {pattern.trim() !== "" && test && <PatternTest result={test} />}
      {state.message && !state.ok && <p className="text-sm text-red-600">{state.message}</p>}
    </form>
  );
}

function PatternTest({ result }: { result: PatternTestResult }) {
  if (!result.ok) return <p className="text-xs text-red-600">{result.error}</p>;
  if (result.matches === 0) return <p className="text-xs text-zinc-500">Não casa com nenhuma descrição existente.</p>;
  return (
    <p className="text-xs text-zinc-500">
      Casa com {result.matches} {result.matches === 1 ? "descrição" : "descrições"}, ex.:{" "}
      <span className="font-mono">{result.examples.join(" · ")}</span>
    </p>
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
