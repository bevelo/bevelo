// A tree as a composable DOM behavior. The foundation owns the nested-data
// projection, expansion arithmetic and keyboard intent; this binding owns the
// DOM facts those decisions need: one tab stop among visible rows, real focus on
// the current row, treeitem state attributes, click delegation and the typeahead
// buffer. Rows remain the host's markup and rendering: `rows()` is the visible
// projection the host draws, and `refresh()` adopts the DOM after that render.
//
// Selection is deliberately host state. The binding writes the selected row the
// host supplies and reports activation through `onSelect`; it does not invent a
// second selection store that can disagree with the host.
//
// Internal module: not a public subpath.

import {
  isTypeaheadKey,
  treeCollapse,
  treeCollection,
  treeExpand,
  treeIntent,
  treeRows,
  treeToggle,
  typeaheadStep,
} from "../foundation/lists";
import type { TreeCollectionRow, TreeNode } from "../foundation/lists/tree-collection";

const DEFAULT_ITEM_SELECTOR = '[role="treeitem"]';
const DEFAULT_TOGGLE_SELECTOR = "[data-tree-toggle]";
const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");
const TEXT_ENTRY_SELECTOR = [
  "input:not([type='button']):not([type='checkbox']):not([type='radio']):not([type='range']):not([type='color'])",
  "textarea",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");

/** Tree data the binding reads. A function lets the host swap data without a new binding. */
export type TreeItemsSource<Node extends TreeNode<Node>> = readonly Node[] | (() => readonly Node[]);

/** Options for {@link bindTree}. */
export interface TreeBindingOptions<Node extends TreeNode<Node>> {
  /** The nested data. The array is identity: mutate it in place and call `refresh()` only after giving the binding a new array. */
  readonly items: TreeItemsSource<Node>;
  /** Controlled expanded ids, or a getter re-read by gestures and `refresh()`. Undefined means uncontrolled. */
  readonly expanded?: readonly string[] | (() => readonly string[] | undefined);
  /** Initial uncontrolled expanded ids. Nodes with their own truthy `expanded` field are included. */
  readonly defaultExpanded?: readonly string[];
  /** The host's selected id, or a getter re-read by `refresh()`. */
  readonly selected?: string | null | (() => string | null | undefined);
  /** Disables keys, clicks and the tab stop. A getter is re-read on every gesture and refresh. */
  readonly disabled?: boolean | (() => boolean);
  /** Accessible name written as `aria-label` when supplied. */
  readonly label?: string;
  /** Selector for rows. Defaults to `[role="treeitem"]` descendants. */
  readonly itemSelector?: string;
  /** Row id. Defaults to `data-id`, then `data-value`, then trimmed text. */
  readonly idFor?: (item: HTMLElement, index: number) => string;
  /** Selector for a branch toggle inside a row. Defaults to `[data-tree-toggle]`; its click expands without selecting. */
  readonly toggleSelector?: string;
  /** Whether pressing a branch row itself also toggles it. Defaults to true, matching the kit's tree. */
  readonly toggleOnBranchClick?: boolean;
  /** Typeahead text. Defaults to a node `label` field when present, then the id. */
  readonly labelOf?: (node: Node) => string | undefined;
  /** Whether printable keys move focus by typeahead. Defaults to true. */
  readonly typeahead?: boolean;
  /** Whether keyboard movement scrolls the focused row into view. Defaults to true. */
  readonly scrollFocused?: boolean;
  /** Reveals a focused row when host windowing may keep it unmounted. */
  readonly revealRow?: (id: string) => void;
  /** Keeps the focused row mounted while it owns logical DOM focus; the result releases that retention. */
  readonly retainFocused?: (id: string) => () => void;
  /** Reports expansion after expand/collapse/toggle gestures and imperative toggle calls. */
  readonly onExpandedChange?: (ids: readonly string[]) => void;
  /** Reports Enter/Space and row-click activation. The host owns the selection or action that follows. */
  readonly onSelect?: (id: string, node: Node) => void;
}

/** The handle a tree binding returns. */
export interface TreeBinding<Node extends TreeNode<Node>> {
  /** The visible rows the host should render, parents before children. */
  rows(): readonly TreeCollectionRow<Node>[];
  /** Current expanded ids. */
  expanded(): readonly string[];
  /** The logical cursor row after fallback resolution, or undefined when there is no enabled visible row. */
  focusedId(): string | undefined;
  /** Expands a branch, including its ancestors. Reports the request through `onExpandedChange`. */
  expand(id: string): boolean;
  /** Expands the ancestors needed to make any node visible. Reports the request. */
  reveal(id: string): boolean;
  /** Collapses a branch while preserving descendant expansion state. Reports the request. */
  collapse(id: string): boolean;
  /** Toggles a branch. Reports the request. */
  toggle(id: string): boolean;
  /** Replaces uncontrolled expansion without reporting it as a gesture. Controlled expansion is read from the host instead. */
  setExpanded(ids: readonly string[]): void;
  /** Moves the logical cursor and DOM focus to a visible enabled row when it is rendered. */
  focus(id: string): boolean;
  /** Handles one keydown and answers whether the tree claimed it. */
  keydown(event: KeyboardEvent): boolean;
  /** Re-reads data, controlled state and host-rendered rows, then rewrites the DOM facts. */
  refresh(): void;
  /** Removes listeners. Written attributes stay the DOM's facts. */
  dispose(): void;
}

function readItems<Node extends TreeNode<Node>>(source: TreeItemsSource<Node>): readonly Node[] {
  return typeof source === "function" ? source() : source;
}

function readExpanded<Node extends TreeNode<Node>>(
  input: TreeBindingOptions<Node>["expanded"],
): readonly string[] | undefined {
  return typeof input === "function" ? input() : input;
}

function readSelected<Node extends TreeNode<Node>>(
  input: TreeBindingOptions<Node>["selected"],
): string | null | undefined {
  return typeof input === "function" ? input() : input;
}

function defaultIdFor(item: HTMLElement, index: number): string {
  return (
    item.getAttribute("data-id") ??
    item.getAttribute("data-value") ??
    ((item.textContent ?? "").trim() || String(index))
  );
}

function defaultLabelOf<Node extends TreeNode<Node>>(node: Node): string | undefined {
  const label = (node as { readonly label?: unknown }).label;
  return typeof label === "string" && label !== "" ? label : node.id;
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id) => right.includes(id));
}

function initialExpandedIds<Node extends TreeNode<Node>>(
  items: readonly Node[],
  defaults: readonly string[],
): string[] {
  const ids = new Set(defaults);
  const walk = (list: readonly Node[]): void => {
    for (const node of list) {
      if ((node as { readonly expanded?: unknown }).expanded === true) ids.add(node.id);
      if (node.children !== undefined) walk(node.children);
    }
  };
  walk(items);
  return [...ids];
}

interface TreeDomRow<Node extends TreeNode<Node>> {
  readonly element: HTMLElement;
  readonly id: string;
  readonly row: TreeCollectionRow<Node> | undefined;
}

/**
 * Binds a host-rendered tree. DOM focus is real focus on a treeitem, unlike a
 * listbox's `aria-activedescendant` model: tree rows can contain controls such
 * as checkboxes, and the APG treeview contract expects the row itself in the
 * tab order.
 */
export function bindTree<Node extends TreeNode<Node>>(
  container: HTMLElement,
  options: TreeBindingOptions<Node>,
): TreeBinding<Node> {
  const itemSelector = options.itemSelector ?? DEFAULT_ITEM_SELECTOR;
  const toggleSelector = options.toggleSelector ?? DEFAULT_TOGGLE_SELECTOR;
  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
  const labelOf = options.labelOf ?? defaultLabelOf;

  let cachedItems: readonly Node[] | undefined;
  let cachedCollection: ReturnType<typeof treeCollection<Node>> | undefined;
  const firstInput = readExpanded(options.expanded);
  let uncontrolledExpanded: readonly string[] = firstInput ?? initialExpandedIds(readItems(options.items), options.defaultExpanded ?? []);
  let focused: string | undefined;
  let pendingDomFocus: string | undefined;
  let wantsDomFocus = false;
  let releaseFocusRetention: (() => void) | undefined;
  let retainedFocus: string | undefined;
  let typed = "";
  let disposed = false;

  const collection = (): ReturnType<typeof treeCollection<Node>> => {
    const items = readItems(options.items);
    if (cachedCollection === undefined || cachedItems !== items) {
      cachedItems = items;
      cachedCollection = treeCollection(items);
    }
    return cachedCollection;
  };

  const controlledExpanded = () => readExpanded(options.expanded);
  const currentExpanded = () => controlledExpanded() ?? uncontrolledExpanded;
  const visibleRows = () => treeRows(collection(), currentExpanded());

  const selected = () => {
    const value = readSelected(options.selected);
    return value === null ? undefined : value;
  };

  const rowIsDisabled = (row: TreeCollectionRow<Node>): boolean => disabled() || row.disabled;

  const rovingId = (): string | undefined => {
    if (disabled()) return undefined;
    const rowsNow = visibleRows();
    const enabled = rowsNow.filter((row) => !row.disabled);
    if (enabled.length === 0) return undefined;

    if (focused !== undefined) {
      const focusedRow = rowsNow.find((row) => row.id === focused);
      if (focusedRow !== undefined && !focusedRow.disabled) return focusedRow.id;
      // A collapse can remove the row under the cursor. The nearest visible
      // ancestor is the row the reader was inside, not the first row of the tree.
      for (let up = collection().parentOf.get(focused) ?? null; up !== null; up = collection().parentOf.get(up) ?? null) {
        const ancestor = rowsNow.find((row) => row.id === up);
        if (ancestor !== undefined && !ancestor.disabled) return ancestor.id;
      }
    }

    const selectedId = selected();
    if (selectedId !== undefined) {
      const selectedRow = rowsNow.find((row) => row.id === selectedId);
      if (selectedRow !== undefined && !selectedRow.disabled) return selectedRow.id;
    }
    return enabled[0]?.id;
  };

  const domRows = (): TreeDomRow<Node>[] => {
    const rowsNow = visibleRows();
    return [...container.querySelectorAll<HTMLElement>(itemSelector)].map((element, index) => {
      const id = (options.idFor ?? defaultIdFor)(element, index);
      return { element, id, row: rowsNow.find((row) => row.id === id) };
    });
  };

  const elementFor = (id: string | undefined): HTMLElement | undefined => {
    if (id === undefined) return undefined;
    return domRows().find((entry) => entry.id === id && entry.row !== undefined)?.element;
  };

  const syncFocusRetention = (current: string | undefined): void => {
    const next = wantsDomFocus ? current : undefined;
    if (next === retainedFocus) return;
    releaseFocusRetention?.();
    releaseFocusRetention = undefined;
    retainedFocus = next;
    if (next !== undefined) releaseFocusRetention = options.retainFocused?.(next);
  };

  function write(): void {
    const current = rovingId();
    syncFocusRetention(current);
    const selectedId = selected();
    container.setAttribute("role", "tree");
    if (options.label !== undefined && options.label !== "") {
      container.setAttribute("aria-label", options.label);
    }
    container.toggleAttribute("data-disabled", disabled());
    if (disabled()) {
      container.setAttribute("aria-disabled", "true");
    } else {
      container.removeAttribute("aria-disabled");
    }

    for (const { element, row } of domRows()) {
      if (row === undefined) {
        // A stale row is host markup from the previous projection. It must not
        // keep a tab stop or a current marker while the host's next render is
        // still catching up.
        element.tabIndex = -1;
        element.removeAttribute("data-current");
        continue;
      }
      const rowDisabled = rowIsDisabled(row);
      const isCurrent = current === row.id;
      const writesSelection = options.selected !== undefined;
      const isSelected = writesSelection && selectedId === row.id;
      element.setAttribute("role", "treeitem");
      element.setAttribute("aria-level", String(row.depth));
      if (row.expandable) {
        element.setAttribute("aria-expanded", row.expanded ? "true" : "false");
        element.setAttribute("data-expanded", row.expanded ? "true" : "false");
      } else {
        element.removeAttribute("aria-expanded");
        element.removeAttribute("data-expanded");
      }
      if (writesSelection) {
        element.setAttribute("aria-selected", isSelected ? "true" : "false");
        element.toggleAttribute("data-selected", isSelected);
      }
      element.setAttribute("data-id", row.id);
      element.setAttribute("data-level", String(row.depth));
      element.toggleAttribute("data-current", isCurrent);
      element.tabIndex = isCurrent ? 0 : -1;
      if (rowDisabled) {
        element.setAttribute("aria-disabled", "true");
        element.setAttribute("data-disabled", "");
      } else {
        element.removeAttribute("aria-disabled");
        element.removeAttribute("data-disabled");
      }
    }
  }

  function focusPendingElement(): void {
    if (pendingDomFocus === undefined) return;
    const pendingRow = visibleRows().find((row) => row.id === pendingDomFocus);
    if (pendingRow === undefined || rowIsDisabled(pendingRow)) {
      pendingDomFocus = undefined;
      return;
    }
    const element = elementFor(pendingDomFocus);
    if (element === undefined) {
      if (options.scrollFocused !== false) options.revealRow?.(pendingDomFocus);
      return;
    }
    if (element.ownerDocument.activeElement !== element) {
      element.focus();
    }
    if (options.scrollFocused !== false) {
      if (options.revealRow !== undefined) options.revealRow(pendingDomFocus);
      else if (typeof element.scrollIntoView === "function") element.scrollIntoView({ block: "nearest" });
    }
    pendingDomFocus = undefined;
  }

  function restoreFocusedElement(): void {
    // Host rendering commonly replaces the focused row. Removing it returns
    // focus to body, so the next refresh must put focus back on the row the
    // reader was actually using. A focusout to a real outside element clears
    // wantsDomFocus first, which keeps this from stealing focus back.
    if (!wantsDomFocus) return;
    const element = elementFor(rovingId());
    if (element === undefined || element.ownerDocument.activeElement === element) return;
    const active = element.ownerDocument.activeElement;
    if (active === element.ownerDocument.body || (active instanceof Node && container.contains(active))) {
      element.focus();
    }
  }

  function moveFocus(id: string, dom = true): boolean {
    const row = visibleRows().find((candidate) => candidate.id === id);
    if (row === undefined || rowIsDisabled(row)) return false;
    focused = id;
    if (dom) {
      pendingDomFocus = id;
      wantsDomFocus = true;
    }
    write();
    focusPendingElement();
    return true;
  }

  function writeExpansion(next: readonly string[]): boolean {
    const before = currentExpanded();
    if (sameIds(before, next)) return false;
    if (controlledExpanded() === undefined) {
      uncontrolledExpanded = next;
    }
    write();
    options.onExpandedChange?.([...next]);
    return true;
  }

  function operableBranch(id: string): boolean {
    const structure = collection();
    return (
      structure.expandableOf.get(id) === true &&
      structure.disabledOf.get(id) !== true
    );
  }

  function expand(id: string): boolean {
    if (disabled() || !operableBranch(id)) return false;
    return writeExpansion(treeExpand(collection(), currentExpanded(), id));
  }

  function reveal(id: string): boolean {
    const structure = collection();
    if (disabled() || !structure.parentOf.has(id) || structure.disabledOf.get(id) === true) return false;
    return writeExpansion(treeExpand(structure, currentExpanded(), id));
  }

  function collapse(id: string): boolean {
    if (disabled() || !operableBranch(id)) return false;
    return writeExpansion(treeCollapse(collection(), currentExpanded(), id));
  }

  function toggle(id: string): boolean {
    if (disabled() || !operableBranch(id)) return false;
    return writeExpansion(treeToggle(collection(), currentExpanded(), id));
  }

  function reportSelect(id: string): void {
    const row = visibleRows().find((candidate) => candidate.id === id);
    if (row === undefined || rowIsDisabled(row)) return;
    options.onSelect?.(id, row.node);
  }

  function keydown(event: KeyboardEvent): boolean {
    if (disabled() || event.defaultPrevented || event.isComposing) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (event.target instanceof Element) {
      // Nested editors own their caret keys, and nested buttons/links own
      // Enter and Space. Tree keyboard ownership starts at the row itself.
      if (event.target.closest(TEXT_ENTRY_SELECTOR) !== null) return false;
      const interactive = event.target.closest(INTERACTIVE_SELECTOR);
      const row = event.target.closest(itemSelector);
      if (interactive !== null && interactive !== row && container.contains(interactive) && (event.key === "Enter" || event.key === " " || event.key === "Spacebar")) {
        return false;
      }
    }
    const rowsNow = visibleRows();
    const current = rovingId() ?? null;
    const intent = treeIntent(rowsNow, current, event.key);
    if (intent !== null) {
      event.preventDefault();
      typed = "";
      if (intent.kind === "focus") {
        moveFocus(intent.id);
      } else if (intent.kind === "expand") {
        expand(intent.id);
      } else if (intent.kind === "collapse") {
        collapse(intent.id);
      } else if (current !== null) {
        reportSelect(current);
      }
      return true;
    }

    if (options.typeahead !== false && isTypeaheadKey(event) && event.key !== " ") {
      const rowsForTypeahead = rowsNow.map((row) => {
        const label = labelOf(row.node);
        return {
          id: row.id,
          disabled: rowIsDisabled(row),
          ...(label === undefined ? {} : { label }),
        };
      });
      const step = typeaheadStep(rowsForTypeahead, current, typed, event.key);
      typed = step.buffer;
      if (!step.claimed) return false;
      event.preventDefault();
      if (step.target !== null) moveFocus(step.target);
      return true;
    }

    typed = "";
    return false;
  }

  function rowForTarget(target: EventTarget | null): TreeDomRow<Node> | undefined {
    if (!(target instanceof Element)) return undefined;
    const element = target.closest<HTMLElement>(itemSelector);
    if (element === null || !container.contains(element)) return undefined;
    return domRows().find((entry) => entry.element === element);
  }

  const onKeydown = (event: KeyboardEvent): void => {
    keydown(event);
  };

  const onClick = (event: MouseEvent): void => {
    if (disabled() || event.defaultPrevented) return;
    const entry = rowForTarget(event.target);
    if (entry?.row === undefined || rowIsDisabled(entry.row)) return;
    const target = event.target instanceof Element ? event.target : null;
    const togglePart = target?.closest<HTMLElement>(toggleSelector) ?? null;
    const toggleClick = togglePart !== null && entry.element.contains(togglePart);
    if (!toggleClick && target !== null) {
      const interactive = target.closest<HTMLElement>(INTERACTIVE_SELECTOR);
      if (interactive !== null && entry.element.contains(interactive)) return;
    }

    moveFocus(entry.id);
    if (toggleClick) {
      toggle(entry.id);
      return;
    }
    if (entry.row.expandable && options.toggleOnBranchClick !== false) {
      toggle(entry.id);
    }
    reportSelect(entry.id);
  };

  const onFocusIn = (event: FocusEvent): void => {
    const entry = rowForTarget(event.target);
    if (entry?.row === undefined || rowIsDisabled(entry.row)) return;
    focused = entry.id;
    wantsDomFocus = true;
    write();
  };

  const onFocusOut = (event: FocusEvent): void => {
    if (!(event.target instanceof Element) || !container.contains(event.target)) return;
    const next = event.relatedTarget;
    if (next instanceof Node && container.contains(next)) return;
    // A null relatedTarget is ambiguous: it is what row removal produces in
    // some engines, and losing it must not erase focus continuity. A concrete
    // outside target is the user leaving the tree, which does erase it.
    if (next !== null) {
      wantsDomFocus = false;
    } else if (event.target.isConnected) {
      // Null with a still-connected row is a real departure, commonly Tab
      // leaving the document. Null with a disconnected row is the host
      // replacing the row, which is exactly what refresh must recover from.
      wantsDomFocus = false;
    }
    if (!wantsDomFocus) syncFocusRetention(rovingId());
  };

  container.addEventListener("keydown", onKeydown);
  container.addEventListener("click", onClick);
  container.addEventListener("focusin", onFocusIn);
  container.addEventListener("focusout", onFocusOut);
  write();

  return {
    rows: visibleRows,
    expanded() {
      return [...currentExpanded()];
    },
    focusedId: rovingId,
    expand,
    reveal,
    collapse,
    toggle,
    setExpanded(ids) {
      uncontrolledExpanded = [...ids];
      write();
    },
    focus(id) {
      return moveFocus(id);
    },
    keydown,
    refresh() {
      write();
      focusPendingElement();
      restoreFocusedElement();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      container.removeEventListener("keydown", onKeydown);
      container.removeEventListener("click", onClick);
      container.removeEventListener("focusin", onFocusIn);
      container.removeEventListener("focusout", onFocusOut);
      releaseFocusRetention?.();
      releaseFocusRetention = undefined;
      retainedFocus = undefined;
    },
  };
}
