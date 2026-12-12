// Click-to-select as a DOM binding: what a press does to the selection is the
// foundation's pure `selectRow`/`toggleRow`/`extendSelection`; this module owns
// what pure logic cannot — the click delegation, the modifier reading, the
// Selection state between presses, and the selection attributes.
//
// The attributes are the binding's to write, like the roving engine's tabindex:
// a view that renders aria-selected itself fights the binding on the next
// patch. Keyboard selection is deliberately not here — whether arrows select
// is the list's model (selection-follows-focus vs selection-on-activate), and
// the host composes that through roving's onFocus or its own activate handler.
//
// Internal module: not a public subpath.

import {
  emptySelection,
  extendSelection,
  selectRow,
  toggleRow,
} from "../foundation/lists/selection";
import type { Selection, SelectionMode } from "../foundation/lists/selection";

export interface SelectionBindingOptions {
  /** Selector for the items. Defaults to the container's element children. */
  readonly itemSelector?: string;
  /** Row id for one item: defaults to `data-value`, then the item's text. */
  readonly idFor?: (item: HTMLElement, index: number) => string;
  /** Single or multiple selection. Defaults to multiple, the mode the
   * modifiers extend; a single-select list ignores ctrl/shift by design. */
  readonly mode?: SelectionMode;
  /** The ordered ids a shift-press ranges over. Defaults to DOM order. */
  readonly order?: () => readonly string[];
  /** Controls matching this selector inside a row do not change selection. */
  readonly ignore?: string;
  /** Called after every press that changed the selection. */
  readonly onChange?: (selection: Selection) => void;
}

export interface SelectionBinding {
  /** The current selection value — a plain object, safe to compare or store. */
  readonly selection: () => Selection;
  /** Replaces the selection (host-controlled data) and rewrites the attributes. */
  readonly set: (selection: Selection) => void;
  /** Re-reads the items and rewrites selection attributes from the current state. */
  readonly sync: () => void;
  /** Removes the listener; the attributes written so far stay, as the DOM's facts. */
  readonly release: () => void;
}

function defaultIdFor(item: HTMLElement, index: number): string {
  return item.getAttribute("data-value") ?? (item.textContent ?? "").trim() ?? String(index);
}

export function bindSelection(
  container: HTMLElement,
  options: SelectionBindingOptions = {},
): SelectionBinding {
  const mode = options.mode ?? "multiple";
  let selection: Selection = emptySelection;

  const items = (): { element: HTMLElement; id: string }[] => {
    const scope = options.itemSelector === undefined ? container.children : container.querySelectorAll(options.itemSelector);
    return [...scope]
      .filter((item): item is HTMLElement => item instanceof HTMLElement)
      .map((element, index) => ({ element, id: (options.idFor ?? defaultIdFor)(element, index) }));
  };

  const write = (): void => {
    const chosen = new Set(selection.ids);
    for (const { element, id } of items()) {
      const selected = chosen.has(id);
      element.setAttribute("aria-selected", selected ? "true" : "false");
      element.toggleAttribute("data-selected", selected);
    }
  };

  const commit = (next: Selection): void => {
    if (next === selection) return;
    selection = next;
    write();
    options.onChange?.(selection);
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (target === null) return;
    const hit = items().find(({ element }) => element === target || element.contains(target));
    if (hit === undefined) return;
    if (hit.element.hasAttribute("disabled") || hit.element.getAttribute("aria-disabled") === "true") return;
    if (options.ignore !== undefined) {
      const ignored = target.closest(options.ignore);
      if (ignored !== null && hit.element.contains(ignored)) return;
    }

    if (mode === "single") {
      commit(selectRow(selection, hit.id, "single"));
      return;
    }
    if (event.shiftKey && selection.anchor !== null) {
      const order = options.order?.() ?? items().map(({ id }) => id);
      commit(extendSelection(selection, order, hit.id));
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      commit(toggleRow(selection, hit.id));
      return;
    }
    commit(selectRow(selection, hit.id, mode));
  };

  container.addEventListener("click", onClick);
  write();

  return {
    selection: () => selection,
    set(next) {
      selection = next;
      write();
    },
    sync: write,
    release() {
      container.removeEventListener("click", onClick);
    },
  };
}
