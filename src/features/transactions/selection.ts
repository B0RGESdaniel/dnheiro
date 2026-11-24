export type Selection = { ids: ReadonlySet<string>; anchor: string | null };

export const emptySelection: Selection = { ids: new Set(), anchor: null };

/**
 * Click on a row checkbox. With shift and a previous click (the anchor) on this page, the
 * whole range between them takes the clicked row's new state, like in a mail client.
 */
export function toggleRow(selection: Selection, visibleIds: readonly string[], id: string, shift: boolean): Selection {
  const ids = new Set(selection.ids);
  const select = !ids.has(id);
  const from = selection.anchor ? visibleIds.indexOf(selection.anchor) : -1;
  const to = visibleIds.indexOf(id);
  const range = shift && from !== -1 && to !== -1 ? visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];
  for (const rowId of range) {
    if (select) ids.add(rowId);
    else ids.delete(rowId);
  }
  return { ids, anchor: id };
}

/** Header checkbox: selects the whole page, or clears it when everything is selected. */
export function togglePage(selection: Selection, visibleIds: readonly string[]): Selection {
  const all = visibleIds.length > 0 && visibleIds.every((id) => selection.ids.has(id));
  return { ids: all ? new Set() : new Set(visibleIds), anchor: null };
}
