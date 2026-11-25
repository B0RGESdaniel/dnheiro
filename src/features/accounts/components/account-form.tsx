"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { createAccount, updateAccount } from "../actions";
import type { AccountListItem } from "../queries";
import type { AccountFormState, AccountType } from "../schema";

const INSTITUTIONS = ["C6 Bank", "Nubank"];
const initialState: AccountFormState = { ok: false };
const DEFAULT_COLOR = "#71717a";

type Props = {
  type: AccountType;
  account?: AccountListItem;
  onDone?: () => void;
};

export function AccountForm({ type, account, onDone }: Props) {
  const [state, formAction, pending] = useActionState(account ? updateAccount : createAccount, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const isCard = type === "credit";
  const institutionsId = useId();

  useEffect(() => {
    if (!state.ok) return;
    if (!account) formRef.current?.reset();
    onDone?.();
  }, [state, account, onDone]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={`grid gap-3 sm:items-start ${isCard ? "sm:grid-cols-[auto_1fr_1fr_7rem_7rem_auto]" : "sm:grid-cols-[auto_1fr_1fr_auto]"}`}
    >
      <input type="hidden" name="type" value={type} />
      {account && <input type="hidden" name="id" value={account.id} />}

      <Field label="Cor" error={state.fieldErrors?.color}>
        <input
          name="color"
          type="color"
          defaultValue={account?.color ?? DEFAULT_COLOR}
          className="h-9 w-12 cursor-pointer rounded-md border border-zinc-300 bg-white p-1"
        />
      </Field>

      <Field label="Nome" error={state.fieldErrors?.name}>
        <input
          name="name"
          defaultValue={account?.name}
          placeholder={isCard ? "Ex.: Cartão Nubank" : "Ex.: Nubank corrente"}
          className="input"
          required
          maxLength={60}
        />
      </Field>

      <Field label="Instituição" error={state.fieldErrors?.institution}>
        <input
          name="institution"
          defaultValue={account?.institution}
          list={institutionsId}
          placeholder="Ex.: Nubank"
          className="input"
          required
          maxLength={60}
        />
        <datalist id={institutionsId}>
          {INSTITUTIONS.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Field>

      {isCard && (
        <>
          <Field label="Fechamento (dia)" error={state.fieldErrors?.closingDay}>
            <input
              name="closingDay"
              type="number"
              min={1}
              max={31}
              defaultValue={account?.closingDay ?? undefined}
              className="input"
              required
            />
          </Field>
          <Field label="Vencimento (dia)" error={state.fieldErrors?.dueDay}>
            <input
              name="dueDay"
              type="number"
              min={1}
              max={31}
              defaultValue={account?.dueDay ?? undefined}
              className="input"
              required
            />
          </Field>
        </>
      )}

      <div className="flex gap-2 sm:pt-6">
        <button type="submit" disabled={pending} className="btn-primary">
          {account ? "Salvar" : "Adicionar"}
        </button>
        {onDone && account && (
          <button type="button" onClick={onDone} className="btn-secondary">
            Cancelar
          </button>
        )}
      </div>

      {state.message && !state.ok && <p className="text-sm text-red-600 sm:col-span-full">{state.message}</p>}
    </form>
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
