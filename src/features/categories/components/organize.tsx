"use client";

import { useState, useTransition } from "react";
import { OptionSelect } from "@/components/option-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { moveToGroup, setExcluded } from "../actions";

type Option = { id: string; name: string };

/** A category's group and whether it counts, changed in place from its panel. */
export function OrganizeCategory({
  categoryId,
  groupId,
  excluded,
  groups,
}: {
  categoryId: string;
  groupId: string | null;
  excluded: boolean;
  groups: Option[];
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const result = await action();
      setError(result.ok ? null : (result.message ?? "Não deu certo"));
    });

  return (
    <div className="space-y-2.5 text-sm">
      {!excluded && (
        <div className="flex items-center justify-between gap-3">
          <span>Grupo</span>
          <OptionSelect
            aria-label="Grupo"
            size="sm"
            className="w-44 text-[13px]"
            value={groupId}
            disabled={pending}
            onValueChange={(next) => run(() => moveToGroup(categoryId, next))}
            noneLabel="Sem grupo"
            options={groups.map((g) => ({ value: g.id, label: g.name }))}
          />
        </div>
      )}
      <label className="flex items-start gap-2">
        <Checkbox className="mt-0.5" checked={excluded} disabled={pending} onCheckedChange={(v) => run(() => setExcluded(categoryId, v === true))} />
        <span>
          Fora do gasto
          <span className="block text-xs text-muted-foreground">Não conta no gasto, na renda nem no orçamento (ex.: dinheiro que vai para investimentos).</span>
        </span>
      </label>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Adds an ungrouped category to the group, from the group's panel. */
export function AddToGroup({ groupId, candidates }: { groupId: string; candidates: Option[] }) {
  const [pending, start] = useTransition();
  if (candidates.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={pending}>
          + Adicionar categoria ao grupo
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {candidates.map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => start(async () => void (await moveToGroup(c.id, groupId)))}>
            {c.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
