"use client";

import { useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { MoreButton } from "@/components/more-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { RuleDialog } from "@/features/rules/components/rule-form";
import { useRun } from "@/lib/use-run";
import { deleteCategory, deleteGroup, moveToGroup, setExcluded } from "../actions";
import type { CategoryListItem } from "../queries";
import { CategoryDialog } from "./category-form";
import { GroupDialog } from "./group-form";

type Option = { id: string; name: string };

const NO_GROUP = "__none__";

function plural(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/**
 * The category panel's "⋯": Editar (name, color, group), a new rule, its kind (counted in spending or not), moving to a
 * group, deleting. The dialogs live outside the menu, which unmounts on close. The budget is edited
 * inline at the top of the panel.
 */
export function CategoryActions({
  category,
  groups,
  categories,
}: {
  category: CategoryListItem;
  groups: Option[];
  categories: CategoryListItem[];
}) {
  const { pending, error, run } = useRun();
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<"rule" | "edit" | null>(null);
  const close = (open: boolean) => !open && setDialog(null);

  async function remove() {
    const effects =
      category.transactionCount + category.ruleCount > 0
        ? `${plural(category.transactionCount, "transação ficará", "transações ficarão")} sem categoria e ${plural(category.ruleCount, "regra será excluída", "regras serão excluídas")}.`
        : "Nenhuma transação nem regra usa a categoria.";
    if (await confirm({ title: `Excluir a categoria "${category.name}"?`, description: effects, action: "Excluir", destructive: true })) run(() => deleteCategory(category.id));
  }

  return (
    <>
      {error && <span className="truncate text-xs text-negative">{error}</span>}
      <DropdownMenu>
        <MoreButton disabled={pending} />
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => setDialog("edit")}>Editar</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("rule")}>Nova regra</DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Tipo</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={category.excluded ? "excluded" : "regular"} onValueChange={(v) => run(() => setExcluded(category.id, v === "excluded"))}>
                <DropdownMenuRadioItem value="regular">Categoria normal</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="excluded">Fora do gasto</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {!category.excluded && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Mover para grupo</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={category.groupId ?? NO_GROUP} onValueChange={(v) => run(() => moveToGroup(category.id, v === NO_GROUP ? null : v))}>
                  <DropdownMenuRadioItem value={NO_GROUP}>Sem grupo</DropdownMenuRadioItem>
                  {groups.map((g) => (
                    <DropdownMenuRadioItem key={g.id} value={g.id}>
                      {g.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={remove}>
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RuleDialog categories={categories} defaults={{ target: category.id }} open={dialog === "rule"} onOpenChange={close} />
      <CategoryDialog category={category} groups={groups} open={dialog === "edit"} onOpenChange={close} />
    </>
  );
}

/** The group panel's "⋯": renaming and undoing the group. */
export function GroupActions({ group }: { group: { id: string; name: string; categoryCount: number } }) {
  const { pending, error, run } = useRun();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);

  async function remove() {
    const ok = await confirm({
      title: `Desfazer o grupo "${group.name}"?`,
      description:
        group.categoryCount > 0
          ? `As ${group.categoryCount === 1 ? "1 categoria fica" : `${group.categoryCount} categorias ficam`} sem grupo, com os orçamentos delas.`
          : "O grupo está vazio: nenhuma categoria muda.",
      action: "Desfazer grupo",
      destructive: true,
    });
    if (ok) run(() => deleteGroup(group.id));
  }

  return (
    <>
      {error && <span className="truncate text-xs text-negative">{error}</span>}
      <DropdownMenu>
        <MoreButton disabled={pending} />
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => setEditing(true)}>Renomear</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={remove}>
            Desfazer grupo
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <GroupDialog group={group} open={editing} onOpenChange={setEditing} />
    </>
  );
}
