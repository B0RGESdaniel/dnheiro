"use client";

import { PanelBody, PanelFigure, PanelHeader, PanelProp, PanelProps, PanelSection, PanelTop, PropValue, propButton, propTrigger } from "@/components/detail-panel";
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
import { Button } from "@/components/ui/button";
import { OptionSelect } from "@/components/option-select";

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

  const actions = (
    <>
      {outflow && !isTransfer && !tx.split && (
        <Button variant="outline" size="sm" onClick={() => onSplit(tx.id)}>
          Dividir
        </Button>
      )}
      {reviewed ? (
        <>
          <span className="text-xs text-muted-foreground">✓ revisada</span>
          {step && (
            <Button variant="outline" size="sm" onClick={onNext}>
              Próxima ›
            </Button>
          )}
        </>
      ) : (
        <Button
          size="sm"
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
        >
          {step ? "Revisada ›" : "Revisada"}
        </Button>
      )}
    </>
  );

  const kindLabel = (k: TransactionKind) => (k === "regular" ? (outflow ? "Gasto" : "Reembolso") : KIND_LABELS[k]);
  // The bar's title is the type, and switching it is how the type changes.
  const title = tx.paysBill ? (
    "Pagamento de fatura"
  ) : (
    <OptionSelect
      aria-label="Tipo"
      value={kind}
      onValueChange={(v) => {
        const next = v as TransactionKind;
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
      // Income is only for inflows.
      options={TRANSACTION_KINDS.filter((k) => k !== "income" || tx.amount > 0 || kind === "income").map((k) => ({ value: k, label: kindLabel(k) }))}
      className="-ml-2 h-8 w-auto gap-1.5 border-0 bg-muted px-2 text-base font-medium shadow-none dark:bg-muted dark:hover:bg-accent"
    />
  );

  return (
    <>
      <PanelHeader
        title={title}
        actions={actions}
        close={
          <Button variant="ghost" size="icon-xs" onClick={onClose} aria-label="Fechar" className="text-muted-foreground">
            <X className="size-4" />
          </Button>
        }
      />
      {step && (
        <p className="flex items-center justify-between border-b border-border bg-background px-5 py-1.5 text-xs text-muted-foreground tabular-nums">
          {step.position > 0 ? `${step.position} de ${step.total} para revisar` : `${step.total} para revisar`}
          <Button variant="link" onClick={onNext} className="h-auto p-0 text-xs">
            Pular ›
          </Button>
        </p>
      )}
      <PanelBody>
        <PanelTop
          kicker={dayLabel(tx.date)}
          name={tx.description}
          mono
          figure={<PanelFigure cents={tx.amount} className={tx.amount > 0 && !isTransfer ? "text-positive" : ""} />}
          note={tx.isPending && <span className="text-warning">pendente</span>}
        />

        {questions.length > 0 && (
          <div className="mt-4">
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
          </div>
        )}

        {rule && (
          <div className="mt-4 space-y-2 rounded-lg bg-brand-soft p-3 text-sm">
            {rule.stage === "suggest" ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <p>
                    Criar regra para <strong>{ruleTargetName(rule.suggestion.target)}</strong>?
                  </p>
                  <Button variant="link" onClick={() => setRule(null)} className="text-xs font-normal text-muted-foreground hover:text-foreground">
                    Agora não
                  </Button>
                </div>
                <RuleForm categories={options.categories} defaults={rule.suggestion} onDone={() => setRule({ stage: "apply" })} inline />
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <span>Regra criada.</span>
                <ApplyRulesButton />
                <Button variant="link" onClick={() => setRule(null)} className="text-xs font-normal text-muted-foreground hover:text-foreground">
                  Fechar
                </Button>
              </div>
            )}
          </div>
        )}

        <PanelSection>
          <PanelProps>
            <PanelProp label="Conta">
              <PropValue>{tx.accountName}</PropValue>
            </PanelProp>
            {kind !== "income" && !tx.paysBill && (
              <PanelProp label="Categoria">
                <OptionSelect
                  aria-label="Categoria"
                  size="sm"
                  value={categoryId}
                  onValueChange={changeCategory}
                  noneLabel="Sem categoria"
                  colored
                  pill
                  searchable
                  options={options.categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
                  className={propTrigger}
                />
              </PanelProp>
            )}
            <PanelProp label="Tag">
              <OptionSelect
                aria-label="Tag"
                size="sm"
                value={projectId}
                onValueChange={(next) => run(() => setProjectId(next), () => setTransactionProject(tx.id, next))}
                noneLabel="Nenhuma"
                colored
                options={options.projects.map((p) => ({ value: p.id, label: p.name, color: p.color }))}
                className={propTrigger}
              />
            </PanelProp>
            {outflow && !isTransfer && !tx.paysBill && (options.goals.length > 0 || goalId) && (
              <PanelProp label="Paga por meta">
                <OptionSelect
                  aria-label="Paga por meta"
                  size="sm"
                  value={goalId}
                  onValueChange={(next) => run(() => setGoalId(next), () => assignSpending(tx.id, next))}
                  noneLabel="Nenhuma"
                  colored
                  options={options.goals.map((g) => ({ value: g.id, label: g.name, color: g.color }))}
                  className={propTrigger}
                />
              </PanelProp>
            )}
            {!isTransfer && (
              <PanelProp label="Recorrente">
                {tx.recurringId ? (
                  <Link href={`/recurring?r=${tx.recurringId}`} className={propButton}>
                    <PropValue edit>{tx.recurringName}</PropValue>
                  </Link>
                ) : (
                  <MakeRecurring ids={[tx.id]} categoryId={categoryId} accounts={options.accounts} categories={options.categories}>
                    {(props) => (
                      <button type="button" className={propButton} {...props}>
                        <PropValue muted edit>
                          Não
                        </PropValue>
                      </button>
                    )}
                  </MakeRecurring>
                )}
              </PanelProp>
            )}
            {tx.installment && (
              <PanelProp label="Parcela">
                <PropValue>{tx.installment}</PropValue>
              </PanelProp>
            )}
            {tx.split && (
              <PanelProp label="Dividida">
                <button type="button" className={propButton} onClick={() => onSplit(tx.id)}>
                  <PropValue edit>
                    <Money cents={tx.split.received} /> de <Money cents={tx.split.expected} /> recebido
                  </PropValue>
                </button>
              </PanelProp>
            )}
            {tx.settles && (
              <PanelProp label="Acerto de">
                <PropValue>{tx.settles.name}</PropValue>
              </PanelProp>
            )}
          </PanelProps>
        </PanelSection>

        {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      </PanelBody>
    </>
  );
}
