"use client";

import { ChipValue, PanelBlock, PanelBlocks, PanelBody, PanelFigure, PanelHeader, PanelTop, chipClass, metaChip, pillTrigger } from "@/components/detail-panel";
import { Calendar, Check, CreditCard, Repeat, Split, X } from "lucide-react";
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
import { toastWithUndo } from "./undo-toast";
import { dayLabel, type CategoryOption } from "./transaction-columns";
import { AccountName } from "@/features/accounts/components/account-name";
import { Money } from "@/features/privacy/components/money";
import { Button } from "@/components/ui/button";
import { OptionSelect } from "@/components/option-select";
import { Callout } from "@/components/callout";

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
      {reviewed ? (
        <>
          <span className="whitespace-nowrap text-xs text-muted-foreground">✓ revisada</span>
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
          <Check aria-hidden />
          Revisar
        </Button>
      )}
      {outflow && !isTransfer && !tx.split && (
        <Button variant="outline" size="sm" title="Dividir" onClick={() => onSplit(tx.id)}>
          <Split aria-hidden className="text-muted-foreground" />
          {/* The 26rem panel (lg) keeps only the icons. */}
          <span className="lg:max-xl:sr-only">Dividir</span>
        </Button>
      )}
      {!isTransfer && !tx.recurringId && (
        <MakeRecurring ids={[tx.id]} categoryId={categoryId} accounts={options.accounts} categories={options.categories}>
          {(props) => (
            <Button variant="outline" size="sm" title="Tornar recorrente" {...props}>
              <Repeat aria-hidden className="text-muted-foreground" />
              <span className="lg:max-xl:sr-only">Tornar recorrente</span>
            </Button>
          )}
        </MakeRecurring>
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
            const previous = { kind, categoryId, reviewed, rule };
            const result = await setTransactionKind(tx.id, next);
            setRule(result.suggestion ? { stage: "suggest", suggestion: result.suggestion } : null);
            if (result.ok) {
              const dropped = options.categories.find((c) => c.id === result.droppedCategoryId)?.name;
              const peerAccount = options.accounts.find((a) => a.id === result.unpairedAccountId)?.name;
              toastWithUndo({
                title: `Marcada como ${kindLabel(next).toLowerCase()}`,
                description: peerAccount
                  ? `O par com ${peerAccount} também foi desfeito.`
                  : dropped
                    ? `A categoria ${dropped} foi retirada.`
                    : undefined,
                undo: result.undo,
                onUndone: () => {
                  setKind(previous.kind);
                  setCategoryId(previous.categoryId);
                  setReviewed(previous.reviewed);
                  setRule(previous.rule);
                },
              });
            }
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
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Fechar" className="text-muted-foreground">
            <X className="size-4" />
          </Button>
        }
      />
      {step && (
        <p className="flex items-center justify-between border-b border-border bg-background px-5 py-1.5 text-xs lg:px-7 text-muted-foreground tabular-nums">
          {step.position > 0 ? `${step.position} de ${step.total} para revisar` : `${step.total} para revisar`}
          <Button variant="quiet" onClick={onNext}>
            Pular ›
          </Button>
        </p>
      )}
      <PanelBody>
        <PanelTop
          kicker={
            <>
              <Calendar className="size-3.5" aria-hidden />
              {dayLabel(tx.date)}
            </>
          }
          name={tx.description}
          figure={<PanelFigure cents={tx.amount} className={tx.amount > 0 && !isTransfer ? "text-positive" : ""} />}
          note={tx.isPending && <span className="text-warning">pendente</span>}
          meta={
            <>
              <OptionSelect
                aria-label="Tag"
                size="sm"
                value={projectId}
                onValueChange={(next) => run(() => setProjectId(next), () => setTransactionProject(tx.id, next))}
                noneLabel="Sem tag"
                colored
                options={options.projects.map((p) => ({ value: p.id, label: p.name, color: p.color }))}
                className={metaChip(!projectId)}
              />
              {tx.installment && (
                <span className={metaChip()}>
                  <CreditCard className="size-3.5 text-muted-foreground" aria-hidden />
                  parcela {tx.installment.replace("/", " de ")}
                </span>
              )}
            </>
          }
        />

        {questions.length > 0 && (
          <div className="mt-6">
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
          <Callout className="mt-6">
            {rule.stage === "suggest" ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <p>
                    Criar regra para <strong>{ruleTargetName(rule.suggestion.target)}</strong>?
                  </p>
                  <Button variant="quiet" onClick={() => setRule(null)}>
                    Agora não
                  </Button>
                </div>
                <RuleForm categories={options.categories} defaults={rule.suggestion} onDone={() => setRule({ stage: "apply" })} inline />
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <span>Regra criada.</span>
                <ApplyRulesButton />
                <Button variant="quiet" onClick={() => setRule(null)}>
                  Fechar
                </Button>
              </div>
            )}
          </Callout>
        )}

        <PanelBlocks>
          <PanelBlock label="Conta">
            <span className="flex min-w-0 items-center gap-2">
              <AccountName name={tx.accountName} color={tx.accountColor} />
            </span>
          </PanelBlock>
          {kind !== "income" && !tx.paysBill && (
            <PanelBlock label="Categoria">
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
                className={categoryId ? pillTrigger : chipClass(true)}
              />
            </PanelBlock>
          )}
          {outflow && !isTransfer && !tx.paysBill && (options.goals.length > 0 || goalId) && (
            <PanelBlock label="Paga por meta">
              <OptionSelect
                aria-label="Paga por meta"
                size="sm"
                value={goalId}
                onValueChange={(next) => run(() => setGoalId(next), () => assignSpending(tx.id, next))}
                noneLabel="Nenhuma"
                colored
                options={options.goals.map((g) => ({ value: g.id, label: g.name, color: g.color }))}
                className={chipClass(!goalId)}
              />
            </PanelBlock>
          )}
          {!isTransfer && tx.recurringId && (
            <PanelBlock label="Recorrente">
              <Link href={`/recurring?r=${tx.recurringId}`} className={chipClass()}>
                <ChipValue link>{tx.recurringName}</ChipValue>
              </Link>
            </PanelBlock>
          )}
          {tx.split && (
            <PanelBlock label="Dividida" wide>
              <button type="button" className={chipClass()} onClick={() => onSplit(tx.id)}>
                <ChipValue link>
                  <Money cents={tx.split.received} /> <span className="text-muted-foreground">de</span> <Money cents={tx.split.expected} />{" "}
                  <span className="text-muted-foreground">recebido</span>
                </ChipValue>
              </button>
            </PanelBlock>
          )}
          {tx.settles && (
            <PanelBlock label="Acerto de">
              <span className="truncate">{tx.settles.name}</span>
            </PanelBlock>
          )}
        </PanelBlocks>

        {error && <p className="mt-4 text-sm text-negative">{error}</p>}
      </PanelBody>
    </>
  );
}
