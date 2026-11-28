/** Categories have one level of subcategories: a category's parent is always a top-level one. */
export type CategoryNode = { id: string; name: string; parentId: string | null };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");

/** Top-level categories by name, each followed by its subcategories by name. */
export function sortAsTree<T extends CategoryNode>(categories: T[]): T[] {
  const children = new Map<string, T[]>();
  for (const c of categories) {
    if (c.parentId) children.set(c.parentId, [...(children.get(c.parentId) ?? []), c]);
  }
  const ids = new Set(categories.map((c) => c.id));
  // A subcategory whose parent isn't in the list is shown as top-level rather than dropped.
  const roots = categories.filter((c) => !c.parentId || !ids.has(c.parentId)).sort(byName);
  return roots.flatMap((root) => [root, ...(children.get(root.id) ?? []).sort(byName)]);
}

/** "Alimentação › Mercado" for a subcategory, the name for a top-level one. */
export function categoryLabel(category: CategoryNode, byId: Map<string, CategoryNode>): string {
  const parent = category.parentId ? byId.get(category.parentId) : undefined;
  return parent ? `${parent.name} › ${category.name}` : category.name;
}

/** Tree order, with each name replaced by its label: what the category pickers show. */
export function labeledTree<T extends CategoryNode>(categories: T[]): T[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return sortAsTree(categories).map((c) => ({ ...c, name: categoryLabel(c, byId) }));
}

/**
 * Why `parentId` can't be the category's parent, or null when it can: one level only, so the
 * parent must be top-level and the category must not have subcategories of its own.
 */
export function parentProblem(
  categoryId: string | null,
  parentId: string,
  categories: CategoryNode[],
): string | null {
  if (parentId === categoryId) return "Uma categoria não pode estar dentro dela mesma";
  const parent = categories.find((c) => c.id === parentId);
  if (!parent) return "Categoria principal não encontrada";
  if (parent.parentId) return "Subcategorias não têm subcategorias: escolha uma categoria principal";
  if (categoryId && categories.some((c) => c.parentId === categoryId)) {
    return "Esta categoria tem subcategorias: ela precisa continuar principal";
  }
  return null;
}
