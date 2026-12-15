// Tri-state tree checking as a DOM binding. The foundation decides what a press
// means — leaves are the value, branches are derived, mixed is computed — while
// this module owns what pure logic cannot: the press and Space listeners, the
// row elements those ids refer to, the ARIA/data attributes, and a native
// checkbox's live checked/indeterminate properties.
//
// The binding deliberately does not expand, select or focus rows. Those are
// separate tree behaviors with their own keys; attaching this one means the
// checkbox press and Space on the row belong to checking.
//
// Internal module: not a public subpath.

import { treeChecked, treeToggleChecked } from "../foundation/lists/tree-checked";
import type { TreeCheck, TreeCheckOptions } from "../foundation/lists/tree-checked";
import type { TreeCollection, TreeNode } from "../foundation/lists/tree-collection";

const DEFAULT_ITEM_SELECTOR = '[role="treeitem"]';
const DEFAULT_CHECKBOX_SELECTOR = 'input[type="checkbox"], [data-tree-checkbox]';
const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");

/** The collection the binding reads. A function lets the host swap tree data without a new binding. */
export type TreeCheckedCollectionSource<Node extends TreeNode<Node>> =
  | TreeCollection<Node>
  | (() => TreeCollection<Node>);

/** Options for {@link bindTreeChecked}. */
export interface TreeCheckedBindingOptions<Node extends TreeNode<Node>> {
  /** The tree's structure. Read whenever state is written or a press is decided. */
  readonly collection: TreeCheckedCollectionSource<Node>;
  /** The initial checked value. Branch ids are honored as everything under them. */
  readonly value?: readonly string[];
  /** Selector matching one row. Defaults to `[role="treeitem"]`. */
  readonly itemSelector?: string;
  /** Row id for one element: defaults to `data-id`, then `data-value`, then text. */
  readonly idFor?: (item: HTMLElement, index: number) => string;
  /** Selector for the checkbox inside a row. Defaults to native checkboxes and `[data-tree-checkbox]`. */
  readonly checkboxSelector?: string;
  /** Which leaves may be checked. Defaults to the collection's inherited disabled flag. */
  readonly checkable?: TreeCheckOptions["checkable"];
  /** Called after a press changed the checked leaves. */
  readonly onChange?: (value: readonly string[], id: string) => void;
}

/** The handle a tree-checked binding returns. */
export interface TreeCheckedBinding {
  /** The current checked value. Until the first press it may still name branches the host supplied. */
  value(): readonly string[];
  /** One node's derived checkbox state. */
  state(id: string): TreeCheck;
  /** Adopts host-controlled state and rewrites the rows. */
  set(value: readonly string[]): void;
  /** Toggles one node exactly as its checkbox would. Returns whether the value changed. */
  toggle(id: string): boolean;
  /** Re-reads rows after the host re-renders and rewrites their state. */
  refresh(): void;
  /** Removes the listeners. Written attributes stay as the DOM's facts. */
  dispose(): void;
}

function readCollection<Node extends TreeNode<Node>>(
  source: TreeCheckedCollectionSource<Node>,
): TreeCollection<Node> {
  return typeof source === "function" ? source() : source;
}

function defaultIdFor(item: HTMLElement, index: number): string {
  return (
    item.getAttribute("data-id") ??
    item.getAttribute("data-value") ??
    (item.textContent ?? "").trim() ??
    String(index)
  );
}

function writeCheckAttributes(element: HTMLElement, state: TreeCheck): void {
  element.setAttribute("aria-checked", state === "mixed" ? "mixed" : state ? "true" : "false");
  element.setAttribute("data-state", state === "mixed" ? "mixed" : state ? "checked" : "unchecked");
  if (state === true) {
    element.setAttribute("data-checked", "");
  } else {
    element.removeAttribute("data-checked");
  }
  if (state === "mixed") {
    element.setAttribute("data-indeterminate", "");
  } else {
    element.removeAttribute("data-indeterminate");
  }
}

/**
 * Binds tri-state checking to rows the host already rendered.
 *
 * A press on the row's checkbox and Space on the row are check gestures. Both
 * are consumed in the capture phase: a checkbox inside a row must not also
 * select or expand that row, and Space in a checkable tree is checking rather
 * than a second meaning the host forgot to arbitrate. Rows entering or leaving
 * after expansion changes are adopted by `refresh()`.
 */
export function bindTreeChecked<Node extends TreeNode<Node>>(
  container: HTMLElement,
  options: TreeCheckedBindingOptions<Node>,
): TreeCheckedBinding {
  const itemSelector = options.itemSelector ?? DEFAULT_ITEM_SELECTOR;
  const checkboxSelector = options.checkboxSelector ?? DEFAULT_CHECKBOX_SELECTOR;
  let value: readonly string[] = options.value ?? [];

  const rows = (): { element: HTMLElement; id: string }[] =>
    [...container.querySelectorAll<HTMLElement>(itemSelector)].map((element, index) => ({
      element,
      id: (options.idFor ?? defaultIdFor)(element, index),
    }));

  const states = (): ReadonlyMap<string, TreeCheck> =>
    treeChecked(
      readCollection(options.collection),
      value,
      options.checkable === undefined ? {} : { checkable: options.checkable },
    );

  const controlsFor = (row: HTMLElement): HTMLElement[] =>
    [...row.querySelectorAll<HTMLElement>(checkboxSelector)].filter(
      (control) => control.closest(itemSelector) === row,
    );

  function write(): void {
    const current = states();
    for (const { element, id } of rows()) {
      const state = current.get(id) ?? false;
      writeCheckAttributes(element, state);
      for (const control of controlsFor(element)) {
        writeCheckAttributes(control, state);
        if (control instanceof HTMLInputElement && control.type === "checkbox") {
          control.checked = state === true;
          control.indeterminate = state === "mixed";
        }
      }
    }
  }

  function rowFor(target: EventTarget | null): { element: HTMLElement; id: string } | undefined {
    if (!(target instanceof Element)) return undefined;
    const element = target.closest<HTMLElement>(itemSelector);
    if (element === null || !container.contains(element)) return undefined;
    return rows().find((row) => row.element === element);
  }

  function controlFor(
    row: HTMLElement,
    target: EventTarget | null,
  ): HTMLElement | null {
    if (!(target instanceof Element)) return null;
    const control = target.closest<HTMLElement>(checkboxSelector);
    if (control === null) return null;
    return controlsFor(row).includes(control) ? control : null;
  }

  function toggle(id: string): boolean {
    const next = treeToggleChecked(
      readCollection(options.collection),
      value,
      id,
      options.checkable === undefined ? {} : { checkable: options.checkable },
    );
    if (next === value) return false;
    value = next;
    write();
    options.onChange?.(value, id);
    return true;
  }

  const onClick = (event: Event): void => {
    if (!(event instanceof MouseEvent) || event.defaultPrevented) return;
    const row = rowFor(event.target);
    if (row === undefined) return;
    const control = controlFor(row.element, event.target);
    if (control === null) return;
    event.stopPropagation();
    const native = control instanceof HTMLInputElement && control.type === "checkbox";
    if (!native) {
      event.preventDefault();
    }
    toggle(row.id);
  };

  // A native checkbox toggles itself around the click event, after listeners
  // have run. The change event is the first point where writing the controlled
  // state back cannot be undone by that activation behavior.
  const onChangeEvent = (event: Event): void => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== "checkbox") return;
    if (rowFor(event.target) === undefined) return;
    write();
  };

  const onKeyDown = (event: Event): void => {
    if (!(event instanceof KeyboardEvent) || event.defaultPrevented || event.isComposing) return;
    if (event.key !== " " || event.ctrlKey || event.metaKey || event.altKey) return;
    const row = rowFor(event.target);
    if (row === undefined) return;

    const interactive = event.target instanceof Element
      ? event.target.closest<HTMLElement>(INTERACTIVE_SELECTOR)
      : null;
    if (interactive !== null && controlFor(row.element, interactive) === null) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    toggle(row.id);
  };

  container.addEventListener("click", onClick, true);
  container.addEventListener("keydown", onKeyDown, true);
  container.addEventListener("change", onChangeEvent, true);
  write();

  return {
    value: () => value,
    state(id) {
      return states().get(id) ?? false;
    },
    set(next) {
      value = next;
      write();
    },
    toggle,
    refresh: write,
    dispose() {
      container.removeEventListener("click", onClick, true);
      container.removeEventListener("keydown", onKeyDown, true);
      container.removeEventListener("change", onChangeEvent, true);
    },
  };
}
