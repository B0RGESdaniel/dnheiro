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

/** Maps a category to its top-level one (itself when top-level or unknown). */
export function rootResolver(categories: CategoryNode[]): (id: string | null) => string | null {
  const parentOf = new Map(categories.map((c) => [c.id, c.parentId]));
  return (id) => (id === null ? null : (parentOf.get(id) ?? id));
}

/**
 * Whether money in `id` counts toward `categoryId`: its own, plus its subcategories' when it is
 * top-level (a subcategory's root is its parent, never itself).
 */
export function inScope(categoryId: string, id: string | null, rootOf: (id: string | null) => string | null): boolean {
  return id === categoryId || rootOf(id) === categoryId;
}

/** Sum of `valueOf` over the entries in the category's scope (see inScope). */
export function sumInScope<T>(
  map: ReadonlyMap<string | null, T>,
  categoryId: string,
  rootOf: (id: string | null) => string | null,
  valueOf: (value: T) => number,
): number {
  let total = 0;
  for (const [id, value] of map) if (inScope(categoryId, id, rootOf)) total += valueOf(value);
  return total;
}

/** Merges the entries of subcategories into their top-level category's. */
export function rollUp<T>(map: Map<string | null, T>, rootOf: (id: string | null) => string | null, add: (a: T, b: T) => T): Map<string | null, T> {
  const total = new Map<string | null, T>();
  for (const [id, value] of map) {
    const root = rootOf(id);
    const current = total.get(root);
    total.set(root, current === undefined ? value : add(current, value));
  }
  return total;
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
