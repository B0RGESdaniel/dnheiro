"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Controller, useWatch } from "react-hook-form";
import { DangerButton, FormFooter } from "@/components/form-footer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OptionSelect } from "@/components/option-select";
import { cn } from "@/lib/utils";
import { useActionForm } from "@/lib/use-action-form";
import { deleteRule, saveRule, testPattern } from "../actions";
import type { RuleListItem } from "../queries";
import { INCOME_OPTION, MATCH_TYPE_LABELS, ruleInputSchema, TRANSFER_OPTION, type PatternTestResult } from "../schema";

const TEST_DEBOUNCE_MS = 300;

type CategoryOption = { id: string; name: string; color?: string };

type FormProps = {
  categories: CategoryOption[];
  rule?: RuleListItem;
  /** Prefill for a new rule (e.g. suggested from a transaction). */
  /** `target`: a category id, or TRANSFER_OPTION / INCOME_OPTION. */
  defaults?: { pattern?: string; target?: string };
  onDone: () => void;
  /** Compact two-column layout (inside the transaction side panel) instead of stacked (dialog). */
  inline?: boolean;
};

type DialogProps = Omit<FormProps, "onDone" | "inline"> & {
  trigger?: ReactNode;
  /** Without a trigger, opened from outside (a "⋯" menu). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Create (no `rule`) or edit a rule. The form mounts fresh each time it opens. */
export function RuleDialog({ trigger, open: controlled, onOpenChange, ...props }: DialogProps) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.rule ? "Editar regra" : "Nova regra"}</DialogTitle>
          <DialogDescription>Compara com a descrição normalizada: maiúsculas, sem acentos, sem parcelas.</DialogDescription>
        </DialogHeader>
        {open && <RuleForm {...props} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

export function RuleForm({ categories, rule, defaults, onDone, inline = false }: FormProps) {
  const { form, submit, pending } = useActionForm({
    schema: ruleInputSchema,
    defaultValues: {
      matchType: rule?.matchType ?? "contains",
      pattern: rule?.pattern ?? defaults?.pattern ?? "",
      target: rule ? (rule.action === "categorize" ? (rule.categoryId ?? "") : rule.action) : (defaults?.target ?? ""),
      priority: String(rule?.priority ?? 0),
    },
    action: (values) => saveRule(values, rule?.id),
    onSuccess: onDone,
  });
  const [matchType, pattern] = useWatch({ control: form.control, name: ["matchType", "pattern"] });
  const [test, setTest] = useState<PatternTestResult | null>(null);
  const [deleting, startDelete] = useTransition();
  const confirm = useConfirm();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const rootError = form.formState.errors.root?.message ?? deleteError;

  async function remove() {
    if (!rule || !(await confirm({ title: `Excluir a regra "${rule.pattern}"?`, description: "As transações já categorizadas por ela continuam como estão.", action: "Excluir", destructive: true }))) return;
    startDelete(async () => {
      const result = await deleteRule(rule.id);
      if (result.ok) onDone();
      else setDeleteError(result.message ?? "Não deu certo");
    });
  }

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

  const submitButton = (
    <Button type="submit" disabled={pending || deleting}>
      {rule ? "Salvar" : "Criar regra"}
    </Button>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      <FieldGroup className={cn(inline && "grid grid-flow-dense grid-cols-[minmax(0,1fr)_5rem] gap-3 *:min-w-0")}>
        <Controller
          name="matchType"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={field.name}>Tipo</FieldLabel>
              <OptionSelect
                ref={field.ref}
                id={field.name}
                value={field.value}
                onValueChange={(v) => v && field.onChange(v)}
                onBlur={field.onBlur}
                aria-invalid={fieldState.invalid}
                options={Object.entries(MATCH_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="pattern"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className={cn(inline && "col-span-2")}>
              <FieldLabel htmlFor={field.name}>Padrão</FieldLabel>
              <Input
                {...field}
                id={field.name}
                aria-invalid={fieldState.invalid}
                placeholder={matchType === "regex" ? "^(UBER|99)\\b" : "IFOOD"}
                maxLength={200}
                autoComplete="off"
                className="font-mono"
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="target"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className={cn(inline && "col-span-2")}>
              <FieldLabel htmlFor={field.name}>Ação</FieldLabel>
              <OptionSelect
                ref={field.ref}
                id={field.name}
                value={field.value || null}
                onValueChange={(v) => field.onChange(v ?? "")}
                onBlur={field.onBlur}
                aria-invalid={fieldState.invalid}
                placeholder="Escolha…"
                options={[
                  { value: TRANSFER_OPTION, label: "⇄ Marcar como transferência" },
                  { value: INCOME_OPTION, label: "+ Marcar como renda (só entradas)" },
                ]}
                pill
                searchable
                groups={[{ label: "Categorizar em", options: categories.map((c) => ({ value: c.id, label: c.name, color: c.color })) }]}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="priority"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={field.name}>Prioridade</FieldLabel>
              <Input {...field} id={field.name} type="number" step={1} aria-invalid={fieldState.invalid} />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {inline && <div className="col-span-2">{submitButton}</div>}
      </FieldGroup>
      {pattern.trim() !== "" && test && <PatternTest result={test} />}
      {rootError && <FieldError>{rootError}</FieldError>}
      {!inline && (
        <FormFooter
          danger={
            rule && (
              <DangerButton onClick={remove} disabled={deleting || pending}>
                Excluir
              </DangerButton>
            )
          }
        >
          {submitButton}
        </FormFooter>
      )}
    </form>
  );
}

function PatternTest({ result }: { result: PatternTestResult }) {
  if (!result.ok) return <p className="text-xs text-destructive">{result.error}</p>;
  if (result.matches === 0) return <p className="text-xs text-muted-foreground">Não casa com nenhuma descrição existente.</p>;
  return (
    <p className="text-xs text-muted-foreground">
      Casa com {result.matches} {result.matches === 1 ? "descrição" : "descrições"}, ex.:{" "}
      <span className="font-mono">{result.examples.join(" · ")}</span>
    </p>
  );
}
