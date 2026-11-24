"use client";

import { useActionState, useEffect, useRef } from "react";
import { createCategory, updateCategory } from "../actions";
import type { CategoryListItem } from "../queries";
import type { CategoryFormState } from "../schema";

const initialState: CategoryFormState = { ok: false };
const DEFAULT_COLOR = "#94a3b8";

type Props = { category?: CategoryListItem; onDone?: () => void };

export function CategoryForm({ category, onDone }: Props) {
  const [state, formAction, pending] = useActionState(category ? updateCategory : createCategory, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok) return;
    if (!category) formRef.current?.reset();
    onDone?.();
  }, [state, category, onDone]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-wrap items-start gap-3">
      {category && <input type="hidden" name="id" value={category.id} />}
      <label className="flex flex-col gap-1 text-sm">
        <span className="sr-only">Cor</span>
        <input
          name="color"
          type="color"
          defaultValue={category?.color ?? DEFAULT_COLOR}
          className="h-9 w-12 cursor-pointer rounded-md border border-zinc-300 bg-white p-1"
        />
        {state.fieldErrors?.color && <span className="text-red-600">{state.fieldErrors.color}</span>}
      </label>
      <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
        <span className="sr-only">Nome</span>
        <input
          name="name"
          defaultValue={category?.name}
          placeholder="Nome da categoria"
          required
          maxLength={40}
          className="input"
        />
        {state.fieldErrors?.name && <span className="text-red-600">{state.fieldErrors.name}</span>}
      </label>
      <button type="submit" disabled={pending} className="btn-primary">
        {category ? "Salvar" : "Adicionar"}
      </button>
      {category && onDone && (
        <button type="button" onClick={onDone} className="btn-secondary">
          Cancelar
        </button>
      )}
      {state.message && !state.ok && <p className="w-full text-sm text-red-600">{state.message}</p>}
    </form>
  );
}
