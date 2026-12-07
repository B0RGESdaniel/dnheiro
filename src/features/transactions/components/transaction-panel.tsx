"use client";

import { ColorDot } from "@/components/color-dot";
import { closeClass, PanelBody, PanelHeader } from "@/components/detail-panel";
import { X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { TransactionQuestions } from "@/features/review/components/transaction-questions";
import type { ReviewQuestion } from "@/features/review/items";
import { ApplyRulesButton } from "@/features/rules/components/apply-rules-button";
import { RuleForm } from "@/features/rules/components/rule-form";
import { assignSpending } from "@/features/goals/actions";
import {
  markReviewed,
  setTransactionCategory,
  setTransactionProject,
  setTransactionKind,
  type RuleSuggestion,
} from "../actions";
import { KIND_LABELS, TRANSACTION_KINDS, type TransactionKind } from "../kind";
import type { TransactionListItem } from "../queries";
import { MakeRecurring } from "./make-recurring";
import { dayLabel, type CategoryOption } from "./transaction-columns";
import { Money } from "@/features/privacy/components/money";

export type PanelOptions = {
  categories: CategoryOption[];
  projects: CategoryOption[];
  accounts: { id: string; name: string }[];
  /** Goals that can pay an expense. */
  goals: CategoryOption[];
};

type Rule = { stage: "suggest"; suggestion: RuleSuggestion } | { stage: "apply" } | null;

/**
 * One transaction, every decision about it: category (with the rule offer), tag,
 * transfer, recurring, split, and confirming it as reviewed. Keyed by the transaction: the
 * fields start from it and follow each change right away; the server refresh confirms them.
 */
export function TransactionPanel({
  tx,
  options,
  onClose,
  onNext,
  onSplit,
  questions = [],
  step = null,
}: {
  tx: TransactionListItem;
  options: PanelOptions;
  /** Revisão's open questions about this transaction, asked on top. */
  questions?: ReviewQuestion[];
  /** Listed in Revisão: where this one is in the list. The panel walks it: skipping, and moving on once decided. */
  step?: { position: number; total: number } | null;
  onClose: () => void;
  /** After confirming: the next one to review, if any. */
  onNext: () => void;
  onSplit: (id: string) => void;
}) {
  const [categoryId, setCategoryId] = useState(tx.categoryId);
  const [projectId, setProjectId] = useState(tx.project?.id ?? null);
  const [kind, setKind] = useState(tx.kind);
  const isTransfer = kind === "transfer";
  const [goalId, setGoalId] = useState(tx.paidByGoalId);
  const [reviewed, setReviewed] = useState(tx.reviewed);
  const [rule, setRule] = useState<Rule>(null);
  // As opened: answered questions leave the list on refresh.
  const [questionCount] = useState(questions.length);
  const answered = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(apply: () => void, action: () => Promise<{ ok: boolean; message?: string }>, decided = true) {
    setError(null);
    apply();
    if (decided) setReviewed(true);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.message ?? "Não deu certo");
    });
  }

  function changeCategory(next: string | null) {
    setError(null);
    setCategoryId(next);
    setReviewed(true);
    startTransition(async () => {
      const result = await setTransactionCategory(tx.id, next);
      if (!result.ok) return setError(result.message);
      setRule(result.suggestion ? { stage: "suggest", suggestion: result.suggestion } : null);
    });
  }

  const outflow = tx.amount < 0;
  const ruleTargetName = (target: string) =>
    target === "income" ? "marcar como renda" : target === "transfer" ? "marcar como transferência" : options.categories.find((c) => c.id === target)?.name;
  const category = options.categories.find((c) => c.id === categoryId);

  const btn = "btn-secondary px-2.5 py-1 text-[13px]";
  const actions = (
    <>
      {outflow && !isTransfer && (
        <button type="button" onClick={() => onSplit(tx.id)} className={btn}>
          {tx.split ? "Editar divisão" : "Dividir"}
        </button>
      )}
      {reviewed ? (
        <>
          <span className="text-xs text-muted-foreground">✓ revisada</span>
          {step && (
            <button type="button" onClick={onNext} className={btn}>
              Próxima ›
            </button>
          )}
        </>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(
              () => {},
              async () => {
                const result = await markReviewed([tx.id]);
                if (result.ok && step) onNext();
                return result;
              },
            )
          }
          className="btn-primary px-2.5 py-1 text-[13px]"
        >
          {step ? "Revisada · próxima ›" : "Revisada"}
        </button>
      )}
    </>
  );

  return (
    <>
      <PanelHeader
        title="Transação"
        actions={actions}
        close={
          <button type="button" onClick={onClose} aria-label="Fechar" className={closeClass}>
            <X className="size-4" />
          </button>
        }
      />
      <PanelBody>
        <div className="space-y-4">
          {step && (
            <p className="flex justify-between text-xs text-muted-foreground tabular-nums">
              {step.position > 0 ? `${step.position} de ${step.total} para revisar` : `${step.total} para revisar`}
              <button type="button" onClick={onNext} className="text-primary hover:underline">
                Pular ›
              </button>
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {dayLabel(tx.date)} · {tx.accountName}
            {tx.installment && ` · parcela ${tx.installment}`}
          </p>
          <div>
            <p className={`text-[28px] leading-tight font-medium tracking-tight tabular-nums ${tx.amount > 0 && !isTransfer ? "text-positive" : ""}`}>
              <Money cents={tx.amount} />
            </p>
            <p className="mt-0.5 font-medium break-words">{tx.description}</p>
            {tx.isPending && <p className="mt-1 text-xs text-warning">Pendente no banco: pode mudar até a fatura fechar.</p>}
            {tx.split && (
              <p className="mt-1 text-xs text-muted-foreground">
                Dividida: <Money cents={tx.split.expected} /> a receber de volta, <Money cents={tx.split.received} /> já recebido.
              </p>
            )}
            {tx.settles && <p className="mt-1 text-xs text-muted-foreground">Acerto de {tx.settles.name}: essa parte não conta como receita.</p>}
          </div>

          {questions.length > 0 && (
            <TransactionQuestions
              transactionId={tx.id}
              amount={tx.amount}
              questions={questions}
              onAnswered={() => {
                setReviewed(true);
                // The last open question answered: on to the next one.
                if (step && ++answered.current >= questionCount) onNext();
              }}
            />
          )}

          <Field label="Tipo">
            {tx.paysBill ? (
              <p className="text-sm text-muted-foreground">Pagamento de fatura: transferência, fora do gasto e da renda.</p>
            ) : (
              <select
                aria-label="Tipo"
                value={kind}
                onChange={(e) => {
                  const next = e.target.value as TransactionKind;
                  run(
                    () => {
                      setKind(next);
                      if (next === "income") setCategoryId(null);
                    },
                    async () => {
                      const result = await setTransactionKind(tx.id, next);
                      setRule(result.suggestion ? { stage: "suggest", suggestion: result.suggestion } : null);
                      return result;
                    },
                  );
                }}
                className="input py-1.5"
              >
                {/* Income is only for inflows. */}
                {TRANSACTION_KINDS.filter((k) => k !== "income" || tx.amount > 0 || kind === "income").map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            )}
          </Field>

          {kind !== "income" && (
            <Field label="Categoria">
              <span className="flex items-center gap-2">
                <ColorDot color={category?.color ?? null} />
                <select
                  aria-label="Categoria"
                  value={categoryId ?? ""}
                  onChange={(e) => changeCategory(e.target.value || null)}
                  className="input min-w-0 py-1.5"
                >
                  <option value="">Sem categoria</option>
                  {options.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
          )}

          {rule && (
            <div className="space-y-2 rounded-lg bg-brand-soft p-3 text-sm">
              {rule.stage === "suggest" ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <p>
                      Criar regra para <strong>{ruleTargetName(rule.suggestion.target)}</strong>?
                    </p>
                    <button type="button" onClick={() => setRule(null)} className="text-xs text-muted-foreground hover:text-foreground">
                      Agora não
                    </button>
                  </div>
                  <RuleForm categories={options.categories} defaults={rule.suggestion} onDone={() => setRule({ stage: "apply" })} inline />
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <span>Regra criada.</span>
                  <ApplyRulesButton />
                  <button type="button" onClick={() => setRule(null)} className="text-xs text-muted-foreground hover:text-foreground">
                    Fechar
                  </button>
                </div>
              )}
            </div>
          )}

          <Field label="Tag">
            <span className="flex items-center gap-2">
              <ColorDot color={options.projects.find((p) => p.id === projectId)?.color ?? null} />
              <select
                aria-label="Tag"
                value={projectId ?? ""}
                onChange={(e) => {
                  const next = e.target.value || null;
                  run(() => setProjectId(next), () => setTransactionProject(tx.id, next));
                }}
                className="input py-1.5"
              >
                <option value="">Nenhuma</option>
                {options.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </span>
          </Field>

          {outflow && !isTransfer && !tx.paysBill && (options.goals.length > 0 || goalId) && (
            <Field label="Pago por uma meta">
              <span className="flex items-center gap-2">
                <ColorDot color={options.goals.find((g) => g.id === goalId)?.color ?? null} />
                <select
                  aria-label="Pago por uma meta"
                  value={goalId ?? ""}
                  onChange={(e) => {
                    const next = e.target.value || null;
                    run(() => setGoalId(next), () => assignSpending(tx.id, next));
                  }}
                  className="input min-w-0 py-1.5"
                >
                  <option value="">Nenhuma</option>
                  {options.goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
          )}

          <Field label="Recorrente">
            {tx.recurringId ? (
              <Link href={`/recurring?r=${tx.recurringId}`} className="text-sm text-primary hover:underline">
                {tx.recurringName} ›
              </Link>
            ) : (
              <MakeRecurring ids={[tx.id]} categoryId={categoryId} accounts={options.accounts} categories={options.categories}>
                {(props) => (
                  <button type="button" className="btn-secondary py-1.5" {...props}>
                    Tornar recorrente
                  </button>
                )}
              </MakeRecurring>
            )}
          </Field>

          {error && <p className="text-sm text-destructive">{error}</p>}

        </div>
      </PanelBody>
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="mb-1.5 block text-xs text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}
