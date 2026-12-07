"use client";

import { useState, useTransition } from "react";
import { ColorDot } from "@/components/color-dot";
import { OptionSelect } from "@/components/option-select";
import { useConfirm } from "@/components/confirm-dialog";
import { shortInvestmentName } from "@/features/net-worth/net-worth";
import { formatBRL } from "@/lib/money";
import {
  allocateHolding,
  assignSpending,
  completeGoal,
  dismissHolding,
  markWithdrawn,
  removeAllocation,
  setGoalArchived,
  setReactivateOnDip,
} from "../actions";
import type { GoalOption, HoldingOption } from "../queries";
import { GoalDialog, type EditableGoal } from "./goal-form";
import { Money } from "@/features/privacy/components/money";
import { Button } from "@/components/ui/button";

type Result = { ok: boolean; message?: string; fieldErrors?: Partial<Record<string, string>> };

/** Runs a goal action, keeping its error to show. */
function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<Result>, onOk?: () => void) {
    setError(null);
    start(async () => {
      const result = await action();
      if (result.ok) onOk?.();
      else setError(result.message ?? Object.values(result.fieldErrors ?? {})[0] ?? "Não deu certo");
    });
  }
  return { pending, error, run };
}

const holdingLabel = (h: { name: string; investedAmount: number | null }) =>
  `${shortInvestmentName(h.name)}${h.investedAmount ? ` · aplicado ${formatBRL(h.investedAmount)}` : ""}`;

/** Whole or part of a holding: the fields shared by "alocar aplicação" and a new holding's choice. */
function AmountChoice({ whole, setWhole, amount, setAmount, max }: { whole: boolean; setWhole: (v: boolean) => void; amount: string; setAmount: (v: string) => void; max: number | null }) {
  return (
    <div className="grid gap-2">
      <OptionSelect
        aria-label="Quanto"
        size="sm"
        value={whole ? "whole" : "part"}
        onValueChange={(v) => setWhole(v === "whole")}
        options={[
          { value: "whole", label: "A aplicação inteira (acompanha o saldo e o rendimento)" },
          { value: "part", label: "Uma parte…" },
        ]}
      />
      {!whole && (
        <label className="grid gap-1 text-xs text-muted-foreground">
          Valor (R$){max !== null && ` · livre ${formatBRL(max)}`}
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="input py-1.5 text-sm text-foreground" />
        </label>
      )}
    </div>
  );
}

/** "+ alocar aplicação": a holding with money, whole or a part. */
export function AllocateHolding({ goalId, holdings }: { goalId: string; holdings: HoldingOption[] }) {
  const [open, setOpen] = useState(false);
  const free = holdings.filter((h) => h.wholeGoalId === null);
  const [investmentId, setInvestmentId] = useState(free[0]?.id ?? "");
  const [whole, setWhole] = useState(true);
  const [amount, setAmount] = useState("");
  const { pending, error, run } = useAction();
  const holding = free.find((h) => h.id === investmentId);

  if (!open) {
    return (
      <Button variant="link" onClick={() => setOpen(true)} className="text-xs font-normal">
        + alocar aplicação
      </Button>
    );
  }
  return (
    <div className="mt-2 grid w-full gap-2 rounded-lg border border-border bg-card p-3 text-sm font-normal shadow-md">
      {free.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Nenhuma aplicação livre: todas as que têm saldo já são inteiras de alguma meta.</p>
      ) : (
        <>
          <OptionSelect
            aria-label="Aplicação"
            size="sm"
            value={investmentId || null}
            onValueChange={(v) => setInvestmentId(v ?? "")}
            options={free.map((h) => ({
              value: h.id,
              label: (
                <>
                  {holdingLabel(h)} · saldo <Money cents={h.balance} />
                </>
              ),
            }))}
          />
          <AmountChoice whole={whole} setWhole={setWhole} amount={amount} setAmount={setAmount} max={holding ? holding.balance - holding.parts : null} />
        </>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        {free.length > 0 && (
          <Button
            size="sm"
            disabled={pending || !investmentId}
            onClick={() => run(() => allocateHolding(goalId, investmentId, whole ? null : amount), () => setOpen(false))}
          >
            Alocar
          </Button>
        )}
      </div>
    </div>
  );
}

export function RemoveAllocation({ id, holding, goal }: { id: string; holding: string; goal: string }) {
  const confirm = useConfirm();
  const { pending, run } = useAction();
  return (
    <Button
      variant="link"
      disabled={pending}
      onClick={async () => {
        if (await confirm({ title: `Tirar "${holding}" da meta ${goal}?`, description: "A aplicação continua onde está; só deixa de contar no guardado da meta.", action: "Tirar" }))
          run(() => removeAllocation(id));
      }}
      className="text-xs font-normal text-muted-foreground hover:text-foreground"
    >
      tirar
    </Button>
  );
}

/** A paid expense: take it out of the goal (back to the budget), or mark its money withdrawn. */
export function SpendingActions({ transactionId, description, goal, pending: toWithdraw }: { transactionId: string; description: string; goal: string; pending: number | null }) {
  const confirm = useConfirm();
  const { pending, error, run } = useAction();
  return (
    <span className="flex items-center gap-2">
      {toWithdraw !== null && toWithdraw > 0 && (
        <Button variant="outline" size="xs" disabled={pending} onClick={() => run(() => markWithdrawn(transactionId))}>
          Já resgatei
        </Button>
      )}
      <Button
        variant="link"
        disabled={pending}
        onClick={async () => {
          if (
            await confirm({
              title: `Tirar "${description}" da meta ${goal}?`,
              description: "O gasto volta a contar no orçamento da categoria.",
              action: "Tirar",
            })
          )
            run(() => assignSpending(transactionId, null));
        }}
        className="text-xs font-normal text-muted-foreground hover:text-foreground"
      >
        remover
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

export function ReactivateToggle({ goalId, value }: { goalId: string; value: boolean }) {
  const [checked, setChecked] = useState(value);
  const { run } = useAction();
  return (
    <label className="flex items-start gap-2 text-[13px]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          const next = e.target.checked;
          setChecked(next);
          run(() => setReactivateOnDip(goalId, next));
        }}
        className="mt-0.5 size-4 accent-[var(--primary)]"
      />
      <span>Voltar a Ativa se o guardado cair abaixo do valor</span>
    </label>
  );
}

/** Editing (name, value, mode, deleting) opens from the panel bar. */
export function GoalEditButton({ goal }: { goal: EditableGoal }) {
  return (
    <GoalDialog
      goal={goal}
      trigger={
        <Button variant="outline" size="sm">
          Editar
        </Button>
      }
    />
  );
}

export function GoalActions({ goal, archived, saved, canComplete }: { goal: EditableGoal; archived: boolean; saved: number; canComplete: boolean }) {
  const confirm = useConfirm();
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canComplete && (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={async () => {
            if (
              await confirm({
                title: `Concluir "${goal.name}" com ${formatBRL(saved)}?`,
                description: "O valor da meta passa a ser o que ela tem hoje, e ela fica pronta para gastar.",
                action: "Concluir",
              })
            )
              run(() => completeGoal(goal.id));
          }}
        >
          Concluir agora
        </Button>
      )}
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => setGoalArchived(goal.id, !archived))}>
        {archived ? "Desarquivar" : "Arquivar"}
      </Button>
      {error && <p className="w-full text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function NewHoldingChoice({ investmentId, balance, goals, onDone }: { investmentId: string; balance: number; goals: GoalOption[]; onDone?: () => void }) {
  const [goalId, setGoalId] = useState<string | null>(null);
  const [whole, setWhole] = useState(true);
  const [amount, setAmount] = useState("");
  const { pending, error, run } = useAction();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-1.5">
        {goals.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={goalId === g.id}
            onClick={() => setGoalId(g.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] ${goalId === g.id ? "border-primary bg-brand-soft text-primary" : "border-border hover:border-primary"}`}
          >
            <ColorDot color={g.color} className="size-2" />
            {g.name}
          </button>
        ))}
        {goals.length === 0 && <p className="text-[13px] text-muted-foreground">Nenhuma meta ativa ainda.</p>}
      </div>
      {goalId && <AmountChoice whole={whole} setWhole={setWhole} amount={amount} setAmount={setAmount} max={balance} />}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending || !goalId} onClick={() => goalId && run(() => allocateHolding(goalId, investmentId, whole ? null : amount), onDone)}>
          Alocar
        </Button>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => dismissHolding(investmentId), onDone)}>
          Deixar sem meta
        </Button>
      </div>
    </div>
  );
}
