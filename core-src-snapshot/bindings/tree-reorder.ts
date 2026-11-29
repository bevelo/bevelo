// Pointer reordering for a host-rendered tree. The binding owns gesture
// lifecycle, hit resolution into before/after/inside, drop-target facts,
// collapsed-target dwell requests and click suppression. It does not mutate the
// host's tree: a valid drop is reported as structural intent, and hosts can
// apply it with moveTreeNode or reject it like any other controlled write.
//
// @experimental — the shape may change in any minor release.

import { startAutoscroll } from "@ui-kit/dnd";
import { treeCollection, validateTreeMove } from "../foundation/lists";
import type { TreeDropPosition, TreeMoveConstraint, TreeMoveRequest } from "../foundation/lists/tree-reorder";
import type { TreeNode } from "../foundation/lists/tree-collection";
import type { TreeItemsSource } from "./tree";

const DEFAULT_ITEM_SELECTOR = '[role="treeitem"]';
const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");

function readItems<Node extends TreeNode<Node>>(source: TreeItemsSource<Node>): readonly Node[] {
  return typeof source === "function" ? source() : source;
}

function defaultIdFor(item: HTMLElement, index: number): string {
  return (
    item.getAttribute("data-id") ??
    item.getAttribute("data-value") ??
    ((item.textContent ?? "").trim() || String(index))
  );
}

/** Options for {@link bindTreeReorder}. */
export interface TreeReorderBindingOptions<Node extends TreeNode<Node>> {
  /** The nested data. The array is identity: mutate it in place and call `refresh()` only after giving the binding a new array. */
  readonly items: TreeItemsSource<Node>;
  /** Disables drag starts while leaving an active gesture able to finish or cancel. */
  readonly disabled?: boolean | (() => boolean);
  /** Selector for rows. Defaults to `[role="treeitem"]` descendants. */
  readonly itemSelector?: string;
  /** Optional drag-handle selector inside a row. Without one the row itself starts the drag, except from interactive controls. */
  readonly handleSelector?: string;
  /** Row id. Defaults to `data-id`, then `data-value`, then trimmed text. */
  readonly idFor?: (item: HTMLElement, index: number) => string;
  /** Pixels the pointer must travel before the press becomes a drag. Defaults to 6. */
  readonly threshold?: number;
  /** Deepest `aria-level` the moved subtree may occupy. */
  readonly maxDepth?: number;
  /** Whether expandable rows may receive children. Defaults to true. */
  readonly allowInside?: boolean;
  /** Edge scrolling while a pointer drag is active. Defaults to true. */
  readonly autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number };
  /** Milliseconds over a collapsed inside target before requesting expansion. Defaults to 600; false disables the request. */
  readonly expandOnHover?: number | false;
  /** Additional host policy after shape validation. Return false to reject the exact request. */
  readonly canDrop?: (request: TreeMoveRequest) => boolean;
  /** Reports a valid drop. The host owns applying it to data and re-rendering. */
  readonly onMove?: (request: TreeMoveRequest) => void;
  /** Requests expansion of a collapsed inside target after the dwell delay. Compose this with `bindTree.expand`. */
  readonly onExpandRequest?: (id: string) => void;
}

/** The handle a tree-reorder binding returns. */
export interface TreeReorderBinding {
  /** The dragged row id while a gesture is active. */
  activeId(): string | undefined;
  /** The currently valid drop request, or undefined. */
  drop(): TreeMoveRequest | undefined;
  /** Cancels the active gesture without reporting a move. */
  cancel(): void;
  /** Re-reads data and rows, clearing stale drop facts. */
  refresh(): void;
  /** Removes listeners and cancels the active gesture. */
  dispose(): void;
}

interface Row {
  readonly element: HTMLElement;
  readonly id: string;
}

interface PendingPress {
  readonly id: string;
  readonly element: HTMLElement;
  readonly x: number;
  readonly y: number;
}

interface DropTarget {
  readonly request: TreeMoveRequest;
  readonly row: HTMLElement;
}

/**
 * Binds hierarchical pointer reordering over the rows `bindTree` renders.
 * Keyboard use of the tree remains with `bindTree`; reorder has no hidden arrow
 * chord because the tree APG does not define one.
 */
export function bindTreeReorder<Node extends TreeNode<Node>>(
  container: HTMLElement,
  options: TreeReorderBindingOptions<Node>,
): TreeReorderBinding {
  const itemSelector = options.itemSelector ?? DEFAULT_ITEM_SELECTOR;
  const threshold = options.threshold ?? 6;
  const document = container.ownerDocument;
  let pending: PendingPress | undefined;
  let active: PendingPress | undefined;
  let dropTarget: DropTarget | undefined;
  let pointer = { x: 0, y: 0 };
  let stopAutoscroll: (() => void) | undefined;
  let expandTimer: ReturnType<typeof setTimeout> | undefined;
  let suppressClick = false;
  let suppressTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;

  const rows = (): Row[] =>
    [...container.querySelectorAll<HTMLElement>(itemSelector)].map((element, index) => ({
      element,
      id: (options.idFor ?? defaultIdFor)(element, index),
    }));

  const collection = () => treeCollection(readItems(options.items));

  function clearDropFacts(): void {
    dropTarget?.row.removeAttribute("data-drop-position");
    dropTarget = undefined;
    if (expandTimer !== undefined) {
      clearTimeout(expandTimer);
      expandTimer = undefined;
    }
  }

  function clearActiveFacts(): void {
    active?.element.removeAttribute("data-dragging");
    container.removeAttribute("data-dragging");
  }

  function valid(request: TreeMoveRequest): boolean {
    const constraint: TreeMoveConstraint = {
      ...(options.maxDepth === undefined ? {} : { maxDepth: options.maxDepth }),
      ...(options.allowInside === undefined ? {} : { allowInside: options.allowInside }),
    };
    if (!validateTreeMove(collection(), request, constraint).ok) return false;
    return options.canDrop?.(request) !== false;
  }

  function scheduleExpansion(target: DropTarget): void {
    if (expandTimer !== undefined) clearTimeout(expandTimer);
    expandTimer = undefined;
    if (options.expandOnHover === false || options.onExpandRequest === undefined) return;
    if (target.request.position !== "inside") return;
    if (target.row.getAttribute("aria-expanded") !== "false") return;
    const id = target.request.targetId;
    const delay = options.expandOnHover ?? 600;
    expandTimer = setTimeout(() => {
      if (dropTarget?.request.targetId === id && dropTarget.request.position === "inside") {
        options.onExpandRequest?.(id);
      }
    }, delay);
  }

  function setDropTarget(next: DropTarget | undefined): void {
    const same = next !== undefined && dropTarget !== undefined &&
      next.row === dropTarget.row &&
      next.request.position === dropTarget.request.position &&
      next.request.targetId === dropTarget.request.targetId;
    if (same) return;
    clearDropFacts();
    if (next === undefined) return;
    dropTarget = next;
    next.row.setAttribute("data-drop-position", next.request.position);
    scheduleExpansion(next);
  }

  function elementRow(element: Element | null): Row | undefined {
    const rowElement = element?.closest<HTMLElement>(itemSelector) ?? null;
    if (rowElement === null || !container.contains(rowElement)) return undefined;
    return rows().find((row) => row.element === rowElement);
  }

  function hitRow(x: number, y: number): Row | undefined {
    let hit: Row | undefined;
    try {
      hit = elementRow(document.elementFromPoint(x, y));
    } catch {
      hit = undefined;
    }
    if (hit !== undefined) return hit;
    return rows().find((row) => {
      const rect = row.element.getBoundingClientRect();
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    });
  }

  function resolveDrop(x: number, y: number): DropTarget | undefined {
    if (active === undefined) return undefined;
    const row = hitRow(x, y);
    if (row === undefined) return undefined;
    const rect = row.element.getBoundingClientRect();
    const ratio = rect.height > 0 ? Math.min(1, Math.max(0, (y - rect.top) / rect.height)) : 0.5;
    const structure = collection();
    const expandable = structure.expandableOf.get(row.id) === true;
    const mayUseInside = expandable && options.allowInside !== false;
    let position: TreeDropPosition;
    if (mayUseInside) {
      position = ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside";
    } else {
      position = ratio < 0.5 ? "before" : "after";
    }
    const request = { id: active.id, targetId: row.id, position };
    return valid(request) ? { request, row: row.element } : undefined;
  }

  function startAutoscrollFor(row: HTMLElement): void {
    const option = options.autoScroll ?? true;
    if (option === false) return;
    const settings = typeof option === "object" ? option : undefined;
    stopAutoscroll?.();
    stopAutoscroll = startAutoscroll({
      element: row,
      pointer: () => pointer,
      ...(settings?.threshold === undefined ? {} : { threshold: settings.threshold }),
      ...(settings?.maxSpeed === undefined ? {} : { maxSpeed: settings.maxSpeed }),
      targets: () => [container],
    });
  }

  function activate(move: PointerEvent): void {
    if (pending === undefined) return;
    active = pending;
    pending = undefined;
    active.element.setAttribute("data-dragging", "");
    container.setAttribute("data-dragging", "");
    startAutoscrollFor(active.element);
    updateDrag(move);
  }

  function endDrag(report: boolean): void {
    const finished = active;
    const target = dropTarget;
    pending = undefined;
    active = undefined;
    clearActiveFacts();
    clearDropFacts();
    stopAutoscroll?.();
    stopAutoscroll = undefined;
    if (finished !== undefined) {
      suppressClick = true;
      if (suppressTimer !== undefined) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => {
        suppressClick = false;
        suppressTimer = undefined;
      }, 0);
    }
    if (report && finished !== undefined && target !== undefined) {
      options.onMove?.(target.request);
    }
  }

  function updateDrag(event: PointerEvent): void {
    pointer = { x: event.clientX, y: event.clientY };
    if (active === undefined) return;
    setDropTarget(resolveDrop(event.clientX, event.clientY));
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (disposed || disabled() || event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : undefined;
    if (target === undefined) return;
    const row = elementRow(target);
    if (row === undefined) return;
    if (options.handleSelector !== undefined) {
      if (target.closest(options.handleSelector) === null || !row.element.contains(target.closest(options.handleSelector))) return;
    } else if (target.closest(INTERACTIVE_SELECTOR) !== null) {
      return;
    }
    if (collection().disabledOf.get(row.id) === true) return;
    pending = { id: row.id, element: row.element, x: event.clientX, y: event.clientY };
    pointer = { x: event.clientX, y: event.clientY };
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (disposed) return;
    if (pending !== undefined) {
      const distance = Math.hypot(event.clientX - pending.x, event.clientY - pending.y);
      if (distance >= threshold) activate(event);
      return;
    }
    if (active !== undefined) {
      updateDrag(event);
      event.preventDefault();
    }
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (pending !== undefined) {
      pending = undefined;
      return;
    }
    if (active === undefined) return;
    updateDrag(event);
    endDrag(true);
  };

  const onPointerCancel = (): void => {
    if (pending !== undefined || active !== undefined) endDrag(false);
  };

  const onClick = (event: MouseEvent): void => {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("click", onClick, true);
  document.addEventListener("pointermove", onPointerMove, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointercancel", onPointerCancel, true);

  return {
    activeId() {
      return active?.id;
    },
    drop() {
      return dropTarget?.request;
    },
    cancel() {
      endDrag(false);
    },
    refresh() {
      if (active !== undefined) {
        const replacement = rows().find((row) => row.id === active?.id);
        if (replacement !== undefined && replacement.element !== active.element) {
          active.element.removeAttribute("data-dragging");
          replacement.element.setAttribute("data-dragging", "");
          active = { ...active, element: replacement.element };
        }
      }
      if (dropTarget !== undefined) {
        const replacement = rows().find((row) => row.id === dropTarget?.request.targetId);
        if (replacement === undefined || !valid(dropTarget.request)) {
          clearDropFacts();
        } else if (replacement.element !== dropTarget.row) {
          dropTarget.row.removeAttribute("data-drop-position");
          dropTarget = { request: dropTarget.request, row: replacement.element };
          replacement.element.setAttribute("data-drop-position", dropTarget.request.position);
        }
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (suppressTimer !== undefined) clearTimeout(suppressTimer);
      endDrag(false);
      container.removeEventListener("pointerdown", onPointerDown);
      container.removeEventListener("click", onClick, true);
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("pointercancel", onPointerCancel, true);
    },
  };
}
