// Reordering for a host-rendered tree, on @bevelo/dnd's `createDnd` with `treeZones()`. The
// rendered rows are the items of one tree zone: the row under the pointer picks the gap,
// horizontal travel picks the depth (one level per `indent` pixels, mirrored right to
// left), and the rows around the gap, `maxDepth`, the moved subtree's height and the
// host's rules clamp it. A keyboard drag lifts with Space or Enter, steps with the arrows
// along the tree and indents with the arrows across it. A lifted copy of the row follows
// the drag; the row the drop lands against carries `data-drop-position`. The binding does
// not mutate the host's tree: a valid drop is reported as structural intent, and hosts can
// apply it with moveTreeNode or reject it like any other controlled write.
//
// Internal module: not a public subpath.

import { autoscroll, clonePreview, createDnd, expandAfter, treeZones, varsChannel } from "@bevelo/dnd/dom";
import type { DndPlugins, DndZone } from "@bevelo/dnd/dom";
import { resultOf } from "@bevelo/dnd/state";
import type { DragSource, DragState, DropResult, GapTarget, Outline } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { defaultAutoscroll } from "@bevelo/runtime/geometry";
import { treeCollection, validateTreeMove } from "../foundation/lists";
import type { TreeMoveConstraint, TreeMoveRequest } from "../foundation/lists/tree-reorder";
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
  /** Milliseconds resting on a collapsed row before requesting its expansion. Defaults to 600; false disables the request. */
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

/**
 * Binds hierarchical reordering over the rows `bindTree` renders. Space or Enter on a row
 * (or its handle) lifts it for a keyboard drag, so the tree's own Enter and Space
 * activation is the handle's when one is given.
 */
export function bindTreeReorder<Node extends TreeNode<Node>>(
  container: HTMLElement,
  options: TreeReorderBindingOptions<Node>,
): TreeReorderBinding {
  const itemSelector = options.itemSelector ?? DEFAULT_ITEM_SELECTOR;
  const document = container.ownerDocument;
  /** The drop the current target asks for, and the row that shows it. */
  let dropTarget: { readonly request: TreeMoveRequest; readonly row: HTMLElement } | undefined;
  let disposed = false;

  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
  const collection = () => treeCollection(readItems(options.items));

  const rows = (): { readonly element: HTMLElement; readonly id: string }[] =>
    [...container.querySelectorAll<HTMLElement>(itemSelector)].map((element, index) => ({
      element,
      id: (options.idFor ?? defaultIdFor)(element, index),
    }));

  function valid(request: TreeMoveRequest): boolean {
    const constraint: TreeMoveConstraint = {
      ...(options.maxDepth === undefined ? {} : { maxDepth: options.maxDepth }),
      ...(options.allowInside === undefined ? {} : { allowInside: options.allowInside }),
    };
    if (!validateTreeMove(collection(), request, constraint).ok) return false;
    return options.canDrop?.(request) !== false;
  }

  /** The structural move a placement is: before its next sibling, else inside its parent, else after the last root. */
  function requestFor(placement: GapTarget["placement"], source: Pick<DragSource, "primary" | "carried">): TreeMoveRequest | undefined {
    const id = source.primary;
    const { parentId, before } = placement;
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
        const request = requestFor(target.placement, source);
        if (request !== undefined && valid(request)) return target;
        tried = target.depth;
        depth = target.depth;
      }
    },
  };

  const tree = treeZones(rules);
  const build = tree.build!;
  // The zone reaches far past the container on every side, so a pointer anywhere picks the
  // row level with it. A lane is as wide as the frame, and the dragged row's centre sits half
  // a lane right of the pointer, so the frame reaches further right than left. The zone keeps
  // `rules` as its outline, so the reducer's projection asks the host's rules too.
  const zonePlugin: typeof tree = {
    ...tree,
    build: (base, spec) => {
      const { x, width } = base.frame;
      const zone = build({ ...base, frame: { x: x - FAR, y: -FAR, width: width + 4 * FAR, height: 2 * FAR } }, spec);
      return zone?.kind === "tree" ? { ...zone, outline: rules } : zone;
    },
  };

  function rtl(): boolean {
    if (options.rtl !== undefined) return options.rtl;
    const view = document.defaultView;
    return view !== null && view.getComputedStyle(container).direction === "rtl";
  }

  function plugins(): DndPlugins {
    const scroll = options.autoScroll ?? true;
    return scroll === false
      ? [zonePlugin]
      : [zonePlugin, autoscroll(typeof scroll === "object" ? { ...defaultAutoscroll, ...scroll } : undefined)];
  }

  const hover = options.expandOnHover === false || options.onExpandRequest === undefined
    ? undefined
    : expandAfter(options.expandOnHover ?? 600, (id) => options.onExpandRequest?.(id));

  const dnd = createDnd({
    plugins: plugins() as [typeof zonePlugin],
    channel: varsChannel,
    preview: clonePreview,
    rtl: rtl(),
    label: (key) => rows().find((row) => row.id === key)?.element.textContent?.trim() || key,
    activation(event) {
      if (disposed || disabled()) return null;
      const target = event.target instanceof Element ? event.target : null;
      const row = event.currentTarget instanceof Element ? event.currentTarget.closest(itemSelector) : null;
      if (target === null || row === null) return null;
      if (options.handleSelector === undefined && target.closest(INTERACTIVE_SELECTOR) !== null) return null;
      return { distance: options.threshold ?? 6 };
    },
    onDrop(result: DropResult<"move">) {
      if (result.operation !== "move") return;
      const request = requestFor(result.to, { primary: result.ids[0] ?? "", carried: result.ids });
      if (request !== undefined && valid(request)) options.onMove?.(request);
    },
  });

  const spec = () => {
    const structure = collection();
    const maxDepth = options.maxDepth;
    return {
      id: TREE_ZONE,
      axis: "y" as const,
      items: rows().map((row) => row.id),
      disabled: false,
      tree: {
        indent: options.indent ?? 24,
        depthOf: (key: string) => (structure.depthOf.get(key) ?? 1) - 1,
        ...(maxDepth === undefined ? {} : { maxDepth: maxDepth - 1 }),
        canNest: (parentId: string | null) =>
          parentId === null || (options.allowInside !== false && structure.expandableOf.get(parentId) === true),
        // Only a collapsed row that can take children asks to expand.
        expand: (key: string | null) => {
          const row = key === null ? undefined : rows().find((candidate) => candidate.id === key)?.element;
          const collapsed = key !== null && row?.getAttribute("aria-expanded") === "false" && structure.expandableOf.get(key) === true;
          hover?.(collapsed ? key : null);
        },
      },
    };
  };
  const zone: DndZone<ReturnType<typeof spec>> = dnd.zone(spec()) as never;
  const detachZone = zone.attach(container);
  const registered = new Map<string, { readonly el: HTMLElement; readonly disabled: boolean; readonly off: () => void }>();

  /** Registers the rendered rows (or their handles), skipping disabled nodes. */
  function register(): void {
    const structure = collection();
    const present = new Set<string>();
    for (const { element, id } of rows()) {
      if (present.has(id)) continue;
      present.add(id);
      const off = structure.disabledOf.get(id) === true;
      const known = registered.get(id);
      if (known !== undefined && known.el === element && known.disabled === off) continue;
      known?.off();
      const offItem = dnd.item(id, element, { disabled: off });
      const handle = options.handleSelector === undefined ? null : element.querySelector<HTMLElement>(options.handleSelector);
      const offHandle = handle === null ? undefined : dnd.handle(id, handle);
      registered.set(id, {
        el: element,
        disabled: off,
        off: () => {
          offHandle?.();
          offItem();
        },
      });
    }
    for (const [id, known] of registered) {
      if (present.has(id)) continue;
      known.off();
      registered.delete(id);
    }
  }

  function clearDropFacts(): void {
    dropTarget?.row.removeAttribute("data-drop-position");
    dropTarget = undefined;
  }

  /** Writes the drop the engine's target asks for onto its row. */
  function showTarget(state: DragState<"move">): void {
    const result = state.phase === "dragging" ? resultOf(state) : null;
    const request = result === null || result.operation !== "move" || state.phase !== "dragging"
      ? undefined
      : requestFor(result.to, state.source);
    const row = request === undefined ? undefined : rows().find((candidate) => candidate.id === request.targetId)?.element;
    const same = request !== undefined && dropTarget !== undefined && row === dropTarget.row &&
      request.position === dropTarget.request.position && request.targetId === dropTarget.request.targetId;
    if (same) return;
    clearDropFacts();
    if (request !== undefined && row !== undefined) {
      dropTarget = { request, row };
      row.setAttribute("data-drop-position", request.position);
    }
  }

  const unsubscribe = dnd.state.subscribe(() => {
    const state = dnd.state.get();
    container.toggleAttribute("data-dragging", state.phase === "dragging");
    showTarget(state);
    if (state.phase !== "dragging") hover?.(null);
  });

  register();

  return {
    activeId() {
      const state = dnd.state.get();
      return state.phase === "dragging" ? state.source.primary : undefined;
    },
    drop() {
      return dropTarget?.request;
    },
    cancel() {
      dnd.cancel();
    },
    refresh() {
      // Rows the host re-rendered (an expansion, a data change) are measured afresh.
      register();
      zone.update(spec());
      if (dnd.state.get().phase !== "dragging") clearDropFacts();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      hover?.(null);
      clearDropFacts();
      container.removeAttribute("data-dragging");
      detachZone();
      dnd.dispose();
      registered.clear();
    },
  };
}
