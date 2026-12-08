"use client";

import { Ellipsis } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { PropValue, propButton, propTrigger } from "@/components/detail-panel";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ColorDot } from "@/components/color-dot";
import { OptionSelect } from "@/components/option-select";
import { useConfirm } from "@/components/confirm-dialog";
import { shortInvestmentName } from "@/features/net-worth/net-worth";
import { formatBRL } from "@/lib/money";
import {
  allocateHolding,
  assignSpending,
  completeGoal,
  deleteGoal,
  dismissHolding,
  markWithdrawn,
  removeAllocation,
  setGoalArchived,
  setReactivateOnDip,
} from "../actions";
import type { GoalOption, HoldingOption } from "../queries";
import { GoalDialog, type EditableGoal } from "./goal-form";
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

/**
 * The holding's "Meta" property, in its panel in Investimentos: shows the goals it is in and allocates it,
 * whole or a part, to a goal. Removing an allocation is in the goal's panel.
 */
export function HoldingGoalProp({ holding, label, goals }: { holding: HoldingOption; label: string | null; goals: GoalOption[] }) {
  const [open, setOpen] = useState(false);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [whole, setWhole] = useState(holding.parts === 0 && holding.wholeGoalId === null);
  const [amount, setAmount] = useState("");
  const { pending, error, run } = useAction();
  const taken = holding.wholeGoalId !== null;
  return (
    <>
      <button type="button" className={propButton} onClick={() => setOpen(true)}>
        <PropValue muted={!label} edit>
          {label ?? "Sem meta"}
        </PropValue>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Alocar {shortInvestmentName(holding.name)}</DialogTitle>
            <DialogDescription>A aplicação inteira acompanha o saldo e o rendimento; uma parte é um valor fixo. Para tirar de uma meta, abra a meta.</DialogDescription>
          </DialogHeader>
          {taken ? (
            <p className="text-[13px] text-muted-foreground">Ela já é inteira de uma meta.</p>
          ) : (
            <div className="grid gap-2">
              <OptionSelect
                aria-label="Meta"
                size="sm"
                value={goalId}
                onValueChange={setGoalId}
                placeholder="Escolha a meta"
                options={goals.map((g) => ({ value: g.id, label: g.name, color: g.color }))}
              />
              <AmountChoice whole={whole} setWhole={setWhole} amount={amount} setAmount={setAmount} max={holding.balance - holding.parts} />
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            {!taken && (
              <Button disabled={pending || !goalId} onClick={() => run(() => allocateHolding(goalId!, holding.id, whole ? null : amount), () => setOpen(false))}>
                Alocar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
        <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => markWithdrawn(transactionId))}>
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

/** "Se cair abaixo", a property: whether a goal that reached its value goes back to Ativa when the saved amount dips. */
export function ReactivateToggle({ goalId, value }: { goalId: string; value: boolean }) {
  const [checked, setChecked] = useState(value);
  const { error, run } = useAction();
  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-xs text-destructive">{error}</span>}
      <OptionSelect
        aria-label="Se cair abaixo do valor"
        size="sm"
        className={propTrigger}
        value={checked ? "yes" : "no"}
        onValueChange={(v) => {
          const next = v === "yes";
          setChecked(next);
          run(() => setReactivateOnDip(goalId, next));
        }}
        options={[
          { value: "yes", label: "Volta a Ativa" },
          { value: "no", label: "Continua pronta" },
        ]}
      />
    </span>
  );
}

/** A property that opens the goal's edit dialog (value, mode, final date or monthly amount). */
export function GoalProp({ goal, muted = false, children }: { goal: EditableGoal; muted?: boolean; children: ReactNode }) {
  return (
    <GoalDialog
      goal={goal}
      trigger={
        <button type="button" className={propButton}>
          <PropValue muted={muted} edit>
            {children}
          </PropValue>
        </button>
      }
    />
  );
}

/** The goal panel's "⋯": editing, completing now, archiving, deleting. */
export function GoalMenu({ goal, archived, saved, canComplete }: { goal: EditableGoal; archived: boolean; saved: number; canComplete: boolean }) {
  const confirm = useConfirm();
  const { pending, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  return (
    <>
      {error && <span className="truncate text-xs text-destructive">{error}</span>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-xs" aria-label="Mais ações" className="text-muted-foreground" disabled={pending}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => setEditing(true)}>Renomear e cor</DropdownMenuItem>
          {canComplete && (
            <DropdownMenuItem
              onSelect={async () => {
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
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => run(() => setGoalArchived(goal.id, !archived))}>{archived ? "Desarquivar" : "Arquivar"}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={async () => {
              if (
                await confirm({
                  title: `Excluir a meta "${goal.name}"?`,
                  description: "As alocações saem (as aplicações continuam) e os gastos pagos por ela voltam ao orçamento.",
                  action: "Excluir",
                  destructive: true,
                })
              )
                run(() => deleteGoal(goal.id));
            }}
          >
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <GoalDialog goal={goal} open={editing} onOpenChange={setEditing} />
    </>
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
