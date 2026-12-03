// Pointer reordering for a host-rendered tree. The binding owns gesture
// lifecycle, drop-target facts, collapsed-row dwell requests and click
// suppression; where a row lands is @bevelo/dnd's tree projection. The row
// under the pointer picks the gap, horizontal travel picks the depth (one level
// per `indent` pixels, mirrored right to left), and the rows around the gap,
// `maxDepth`, the moved subtree's height and the host's rules clamp it. The
// binding does not mutate the host's tree: a valid drop is reported as
// structural intent, and hosts can apply it with moveTreeNode or reject it like
// any other controlled write.
//
// Internal module: not a public subpath.

import { expandAfter } from "@bevelo/dnd/dom";
import { dragReducer, idle, noModifiers, resultOf } from "@bevelo/dnd/state";
import type { DragLayout, DragSource, DragState, GapTarget, Outline, TreeZone } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { trackFromRects } from "@bevelo/runtime/geometry";
import type { Point, Rect } from "@bevelo/runtime/geometry";
import { treeCollection, validateTreeMove } from "../foundation/lists";
import type { TreeMoveConstraint, TreeMoveRequest } from "../foundation/lists/tree-reorder";
import type { TreeNode } from "../foundation/lists/tree-collection";
import type { TreeItemsSource } from "./tree";
import { edgeScroll, layoutRects } from "./drag-shared";

const DEFAULT_ITEM_SELECTOR = '[role="treeitem"]';
const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");
const TREE_ZONE = "tree";
const FAR = 1e9;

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
  /** Pixels of horizontal travel per tree level. Defaults to 24. */
  readonly indent?: number;
  /** Whether horizontal travel reads right to left, so moving left nests deeper. Defaults to the container's direction. */
  readonly rtl?: boolean;
  /** Deepest `aria-level` the moved subtree may occupy. */
  readonly maxDepth?: number;
  /** Whether expandable rows may receive children. Defaults to true. */
  readonly allowInside?: boolean;
  /** Edge scrolling while a pointer drag is active. Defaults to true. */
  readonly autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number };
  /** Milliseconds resting on the middle of a collapsed row before requesting its expansion. Defaults to 600; false disables the request. */
  readonly expandOnHover?: number | false;
  /** Additional host policy after shape validation. Return false to reject the exact request. */
  readonly canDrop?: (request: TreeMoveRequest) => boolean;
  /** Reports a valid drop. The host owns applying it to data and re-rendering. */
  readonly onMove?: (request: TreeMoveRequest) => void;
  /** Requests expansion of a collapsed row after the dwell delay. Compose this with `bindTree.expand`. */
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

interface Press {
  readonly id: string;
  readonly element: HTMLElement;
  readonly x: number;
  readonly y: number;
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
  let reduce = dragReducer<"move">({ operations: ["move"] });
  let pending: Press | undefined;
  let active: Press | undefined;
  let liftRect: Rect | undefined;
  let drag: DragState<"move"> = idle;
  /** The drop the current target asks for, and the row that shows it. */
  let dropTarget: { readonly request: TreeMoveRequest; readonly row: HTMLElement } | undefined;
  let pointer: Point = { x: 0, y: 0 };
  let stopAutoscroll: (() => void) | undefined;
  let hover: ((key: string | null) => void) | undefined;
  let hovered: string | null = null;
  let suppressClick = false;
  let suppressTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let version = 0;

  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;

  const rows = (): Row[] =>
    [...container.querySelectorAll<HTMLElement>(itemSelector)].map((element, index) => ({
      element,
      id: (options.idFor ?? defaultIdFor)(element, index),
    }));

  const collection = () => treeCollection(readItems(options.items));

  function valid(request: TreeMoveRequest): boolean {
    const constraint: TreeMoveConstraint = {
      ...(options.maxDepth === undefined ? {} : { maxDepth: options.maxDepth }),
      ...(options.allowInside === undefined ? {} : { allowInside: options.allowInside }),
    };
    if (!validateTreeMove(collection(), request, constraint).ok) return false;
    return options.canDrop?.(request) !== false;
  }

  /** The structural move a projected gap is: before its next sibling, else inside its parent, else after the last root. */
  function requestFor(target: GapTarget, source: DragSource): TreeMoveRequest | undefined {
    const id = source.primary;
    const { parentId, before } = target.placement;
    if (before !== null) return { id, targetId: before, position: "before" };
    if (parentId !== null) return { id, targetId: parentId, position: "inside" };
    const roots = readItems(options.items).filter((node) => !source.carried.includes(node.id));
    const last = roots[roots.length - 1];
    return last === undefined ? undefined : { id, targetId: last.id, position: "after" };
  }

  /**
   * The tree projection, walked down a level at a time until the host's rules
   * accept the move, so a rejected nest falls back to a sibling of its parent.
   */
  const rules: Outline = {
    ...outline,
    gap(zone, gap, want, source, carried) {
      let tried = Number.POSITIVE_INFINITY;
      for (let depth = want; ; depth -= 1) {
        const target = outline.gap(zone, gap, depth, source, carried);
        if (target === null || target.depth >= tried) return null;
        const request = requestFor(target, source);
        if (request !== undefined && valid(request)) return target;
        tried = target.depth;
        depth = target.depth;
      }
    },
  };

  /** One tree zone over the rendered rows; offsets count from the dragged row's left edge, so travel alone sets the depth. */
  function layoutOf(): DragLayout | undefined {
    if (active === undefined || liftRect === undefined) return undefined;
    const structure = collection();
    const measured = layoutRects(rows());
    if (!measured.some((row) => row.id === active?.id)) measured.push({ id: active.id, rect: liftRect });
    const rects = new Map(measured.map((row) => [row.id, row.rect]));
    let top = Number.POSITIVE_INFINITY;
    for (const { rect } of measured) top = Math.min(top, rect.y);
    const origin = { x: liftRect.x, y: Number.isFinite(top) ? top : 0 };
    version += 1;
    const track = trackFromRects(
      measured.map((row) => row.id),
      (key) => {
        const rect = rects.get(key);
        return rect === undefined ? undefined : { ...rect, x: rect.x - origin.x, y: rect.y - origin.y };
      },
      "y",
      version,
    );
    const maxDepth = options.maxDepth;
    const zone: TreeZone = {
      kind: "tree",
      id: TREE_ZONE,
      axis: "y",
      frame: { x: origin.x, y: -FAR, width: 2 * FAR, height: 2 * FAR },
      origin,
      track,
      indent: options.indent ?? 24,
      depthOf: (key) => (structure.depthOf.get(key) ?? 1) - 1,
      ...(maxDepth === undefined ? {} : { maxDepth: maxDepth - 1 }),
      canNest: (parentId) =>
        parentId === null || (options.allowInside !== false && structure.expandableOf.get(parentId) === true),
      outline: rules,
    };
    return { zones: [zone] };
  }

  function rtl(): boolean {
    if (options.rtl !== undefined) return options.rtl;
    const view = document.defaultView;
    return view !== null && view.getComputedStyle(container).direction === "rtl";
  }

  function clearDropFacts(): void {
    dropTarget?.row.removeAttribute("data-drop-position");
    dropTarget = undefined;
  }

  function clearActiveFacts(): void {
    active?.element.removeAttribute("data-dragging");
    container.removeAttribute("data-dragging");
  }

  /** Writes the drop the reducer's target asks for onto its row, and rests the hover-expand wait. */
  function showTarget(): void {
    const state = drag;
    const target = state.phase === "dragging" && state.target?.kind === "gap" ? state.target : undefined;
    // A gap at the row's own place is no move.
    const request = target === undefined || state.phase !== "dragging" || resultOf(state) === null
      ? undefined
      : requestFor(target, state.source);
    const row = request === undefined ? undefined : rows().find((candidate) => candidate.id === request.targetId)?.element;
    const same = request !== undefined && dropTarget !== undefined && row === dropTarget.row &&
      request.position === dropTarget.request.position && request.targetId === dropTarget.request.targetId;
    if (!same) {
      clearDropFacts();
      if (request !== undefined && row !== undefined) {
        dropTarget = { request, row };
        row.setAttribute("data-drop-position", request.position);
      }
    }
    restOn(state.phase === "dragging" ? state.hit?.item : undefined, state);
  }

  /** The collapsed row the pointer rests on the middle of, which may ask to expand after the dwell. */
  function restOn(item: { readonly key: string; readonly part: string } | null | undefined, state: DragState<"move">): void {
    let key: string | null = null;
    if (item !== null && item !== undefined && item.part === "inside" && state.phase === "dragging" && !state.source.carried.includes(item.key)) {
      const row = rows().find((candidate) => candidate.id === item.key)?.element;
      if (row?.getAttribute("aria-expanded") === "false" && collection().expandableOf.get(item.key) === true) key = item.key;
    }
    if (key === hovered) return;
    hovered = key;
    hover?.(key);
  }

  function update(): void {
    const layout = layoutOf();
    if (layout === undefined || drag.phase !== "dragging") return;
    drag = reduce(drag, { type: "layout", layout });
    drag = reduce(drag, { type: "move", pointer });
    if (drag.phase !== "dragging") {
      endDrag(false);
      return;
    }
    showTarget();
  }

  function activate(): void {
    if (pending === undefined) return;
    active = pending;
    pending = undefined;
    const rect = layoutRects([{ id: active.id, element: active.element }])[0]?.rect;
    liftRect = rect;
    const layout = layoutOf();
    if (rect === undefined || layout === undefined) {
      active = undefined;
      liftRect = undefined;
      return;
    }
    // Held at the press across and by the row's centre along: from here the
    // pointer itself picks the gap, and only horizontal travel changes the depth.
    reduce = dragReducer<"move">({ operations: ["move"], rtl: rtl() });
    drag = reduce(idle, {
      type: "start",
      ids: [active.id],
      primary: active.id,
      input: "pointer",
      pointer: { x: active.x, y: rect.y + rect.height / 2 },
      layout,
      modifiers: noModifiers,
    });
    if (drag.phase !== "dragging") {
      active = undefined;
      liftRect = undefined;
      drag = idle;
      return;
    }
    drag = reduce(drag, { type: "move", pointer });
    hover = options.expandOnHover === false || options.onExpandRequest === undefined
      ? undefined
      : expandAfter(options.expandOnHover ?? 600, (id) => options.onExpandRequest?.(id));
    active.element.setAttribute("data-dragging", "");
    container.setAttribute("data-dragging", "");
    const option = options.autoScroll ?? true;
    if (option !== false) stopAutoscroll = edgeScroll(active.element, () => pointer, option, () => [container]);
    showTarget();
  }

  function endDrag(report: boolean): void {
    const finished = active;
    const target = dropTarget;
    pending = undefined;
    clearActiveFacts();
    active = undefined;
    liftRect = undefined;
    if (drag.phase === "dragging") drag = reduce(drag, { type: report ? "drop" : "cancel" });
    drag = reduce(drag, { type: "settled" });
    clearDropFacts();
    hovered = null;
    hover?.(null);
    hover = undefined;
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

  function elementRow(element: Element | null): Row | undefined {
    const rowElement = element?.closest<HTMLElement>(itemSelector) ?? null;
    if (rowElement === null || !container.contains(rowElement)) return undefined;
    return rows().find((row) => row.element === rowElement);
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
    pointer = { x: event.clientX, y: event.clientY };
    if (pending !== undefined) {
      const distance = Math.hypot(event.clientX - pending.x, event.clientY - pending.y);
      if (distance >= threshold) activate();
      return;
    }
    if (active !== undefined) {
      update();
      event.preventDefault();
    }
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (pending !== undefined) {
      pending = undefined;
      return;
    }
    if (active === undefined) return;
    pointer = { x: event.clientX, y: event.clientY };
    update();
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
      if (active === undefined) {
        clearDropFacts();
        return;
      }
      const replacement = rows().find((row) => row.id === active?.id);
      if (replacement !== undefined && replacement.element !== active.element) {
        active.element.removeAttribute("data-dragging");
        replacement.element.setAttribute("data-dragging", "");
        active = { ...active, element: replacement.element };
      }
      // Rows the host re-rendered (an expansion, a data change) are measured afresh.
      clearDropFacts();
      update();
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
