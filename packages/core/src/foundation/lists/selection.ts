// Selection is a foundation module: what is chosen, what a press toggles, what a
// shift-press extends from, and what "select all" means once a query has narrowed
// the list. Select, combobox, listbox, table and tree all ask it, and each of them
// carries the same small state: the chosen ids plus the anchor a range grows from.
//
// The value is a plain object, and every function takes one and returns one, so a
// component can hold it in a signal, compare it by reference, or send it to the
// server. Chosen ids keep the order they were chosen in: that is the order a
// multi-select submits them in and the order chips appear in, and re-sorting them
// into data order would silently change both.
//
// Internal module: not a public subpath.

/**
 * What a list holds as chosen, plus the row a range grows from. The anchor is not
 * "the first chosen row": a shift-press after a toggle extends from the row the
 * press landed on, which may not be chosen at all.
 */
export interface Selection {
  readonly ids: readonly string[];
  readonly anchor: string | null;
}

/**
 * Whether a press replaces the selection or adds to it.
 */
export type SelectionMode = "single" | "multiple";

/**
 * Nothing chosen. A constant because "no selection" is a value, not a state — a
 * component's first render should be able to compare against one object.
 */
export const emptySelection: Selection = { ids: [], anchor: null };

/**
 * A selection over the given ids, with an anchor. Duplicates are kept in the
 * order given, not removed silently: an id twice is the host's data saying
 * something, and only this module's own writers de-duplicate.
 */
export function selectionOf(ids: readonly string[], anchor: string | null = null): Selection {
  return { ids: [...ids], anchor };
}

/**
 * Whether an id is chosen.
 */
export function selectionHas(selection: Selection, id: string): boolean {
  return selection.ids.includes(id);
}

/**
 * A press on a row: in a single-select list it replaces the selection, in a
 * multi-select one it adds the row and moves the range anchor to it.
 *
 * A press on an already-chosen row still moves the anchor. That is what a reader
 * expects from shift-pressing a chip they chose earlier: the range should start
 * where they last clicked, not where they first did.
 */
export function selectRow(
  selection: Selection,
  id: string,
  mode: SelectionMode = "single",
): Selection {
  if (mode === "single") {
    return { ids: [id], anchor: id };
  }
  return {
    ids: selection.ids.includes(id) ? selection.ids : [...selection.ids, id],
    anchor: id,
  };
}

/**
 * A press with the toggle modifier, as a multi-select's Ctrl+click: chosen rows
 * leave, unchosen ones join, and the anchor follows the press either way.
 */
export function toggleRow(selection: Selection, id: string): Selection {
  if (selection.ids.includes(id)) {
    return { ids: selection.ids.filter((entry) => entry !== id), anchor: id };
  }
  return { ids: [...selection.ids, id], anchor: id };
}

/**
 * The selection after a shift-press, or a shift-arrow: every id between the anchor
 * and `to` in `order`.
 *
 * `order` is the ids the list is showing, in display order — the filtered, visible
 * rows, not the whole data set — because the range a reader draws is bounded by
 * what they can see. Disabled rows are the caller's to leave out of `order`; a row
 * the list cannot reach must not be swept into a range.
 *
 * With no anchor yet, the range starts from the first chosen row in display order,
 * or from `to` itself, which makes the first shift-press a plain selection. An
 * endpoint that is not in `order` — the row was filtered out between the two
 * presses — collapses to `to`, rather than extending to nowhere.
 */
export function extendSelection(
  selection: Selection,
  order: readonly string[],
  to: string,
): Selection {
  if (order.length === 0) {
    return selection;
  }
  const anchor =
    selection.anchor !== null && order.includes(selection.anchor)
      ? selection.anchor
      : (selection.ids.find((id) => order.includes(id)) ?? to);
  if (!order.includes(to) || !order.includes(anchor)) {
    return { ids: [to], anchor: to };
  }
  const from = order.indexOf(anchor);
  const end = order.indexOf(to);
  const top = Math.min(from, end);
  const bottom = Math.max(from, end);
  return { ids: order.slice(top, bottom + 1), anchor };
}

/**
 * A shift-press on a checkbox row: unlike `extendSelection`, the inclusive range
 * joins or leaves without discarding rows outside the range. The target becomes
 * the next anchor because checkbox collections remember the last pressed row,
 * not the first row of the current range.
 */
export function toggleRangeIn(
  selection: Selection,
  order: readonly string[],
  to: string,
  checked: boolean,
): Selection {
  const positions = new Map(order.map((id, index) => [id, index]));
  const end = positions.get(to);
  if (end === undefined) {
    return withRowChecked(selection, to, checked);
  }
  const selected = new Set(selection.ids);
  let anchor = selection.anchor !== null && positions.has(selection.anchor) ? selection.anchor : null;
  if (anchor === null) {
    anchor = order.find((id) => selected.has(id)) ?? to;
  }
  const from = positions.get(anchor);
  if (from === undefined) {
    return withRowChecked(selection, to, checked);
  }
  const range = order.slice(Math.min(from, end), Math.max(from, end) + 1);
  if (!checked) {
    const removed = new Set(range);
    return { ids: selection.ids.filter((id) => !removed.has(id)), anchor: to };
  }
  const ids = [...selection.ids];
  for (const id of range) {
    if (!selected.has(id)) {
      selected.add(id);
      ids.push(id);
    }
  }
  return { ids, anchor: to };
}

function withRowChecked(selection: Selection, id: string, checked: boolean): Selection {
  return {
    ids: checked
      ? selection.ids.includes(id)
        ? selection.ids
        : [...selection.ids, id]
      : selection.ids.filter((entry) => entry !== id),
    anchor: id,
  };
}

/**
 * "Select all" over the rows a filter left: every one of them joins the selection,
 * or, when they are all already chosen, all of them leave.
 *
 * The toggle is the behaviour a reader expects from a
 * checkbox heading a list: clicking it twice puts the list back. `ids` is what is
 * visible — an empty list changes nothing, since "all of nothing" is not a
 * selection and clearing the whole value from an empty query would lose a choice
 * the reader made before they typed.
 *
 * Chosen ids outside `ids` are untouched, so a query never silently drops what the
 * reader chose before typing.
 */
export function selectAllIn(selection: Selection, ids: readonly string[]): Selection {
  if (ids.length === 0) {
    return selection;
  }
  const every = ids.every((id) => selection.ids.includes(id));
  if (every) {
    const removed = new Set(ids);
    const kept = selection.ids.filter((id) => !removed.has(id));
    return {
      ids: kept,
      anchor:
        selection.anchor !== null && removed.has(selection.anchor)
          ? (kept[0] ?? null)
          : selection.anchor,
    };
  }
  const next = [...selection.ids];
  for (const id of ids) {
    if (!next.includes(id)) {
      next.push(id);
    }
  }
  return { ids: next, anchor: selection.anchor };
}

/**
 * The selection without one row, for a chip's remove button. When that row was the
 * anchor, the first remaining chosen row becomes the anchor, so the next
 * shift-press still draws a range instead of collapsing to the pressed row.
 */
export function withoutRow(selection: Selection, id: string): Selection {
  if (!selection.ids.includes(id)) {
    return selection;
  }
  const ids = selection.ids.filter((entry) => entry !== id);
  return {
    ids,
    anchor: selection.anchor === id ? (ids[0] ?? null) : selection.anchor,
  };
}
