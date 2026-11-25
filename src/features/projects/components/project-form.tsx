"use client";

import { useActionState, useEffect, useRef } from "react";
import { createProject, updateProject } from "../actions";
import type { ProjectOption } from "../queries";
import type { ProjectFormState } from "../schema";

const initialState: ProjectFormState = { ok: false };
const DEFAULT_COLOR = "#94a3b8";

type Props = { project?: ProjectOption; onDone?: () => void };

export function ProjectForm({ project, onDone }: Props) {
  const [state, formAction, pending] = useActionState(project ? updateProject : createProject, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok) return;
    if (!project) formRef.current?.reset();
    onDone?.();
  }, [state, project, onDone]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-wrap items-start gap-3">
      {project && <input type="hidden" name="id" value={project.id} />}
      <label className="flex flex-col gap-1 text-sm">
        <span className="sr-only">Cor</span>
        <input
          name="color"
          type="color"
          defaultValue={project?.color ?? DEFAULT_COLOR}
          className="h-9 w-12 cursor-pointer rounded-md border border-zinc-300 bg-white p-1"
        />
        {state.fieldErrors?.color && <span className="text-red-600">{state.fieldErrors.color}</span>}
      </label>
      <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
        <span className="sr-only">Nome</span>
        <input
          name="name"
          defaultValue={project?.name}
          placeholder="Nome do projeto"
          required
          maxLength={40}
          className="input"
        />
        {state.fieldErrors?.name && <span className="text-red-600">{state.fieldErrors.name}</span>}
      </label>
      <button type="submit" disabled={pending} className="btn-primary">
        {project ? "Salvar" : "Adicionar"}
      </button>
      {project && onDone && (
        <button type="button" onClick={onDone} className="btn-secondary">
          Cancelar
        </button>
      )}
      {state.message && !state.ok && <p className="w-full text-sm text-red-600">{state.message}</p>}
    </form>
  );
}
