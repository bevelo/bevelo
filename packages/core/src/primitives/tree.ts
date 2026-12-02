// The tree, on the headless kernel: a flat run of visible rows, the expansion
// set and one roving cursor. No DOM.
//
// `flattenTree` is the view-based component's own function (`../components/tree`,
// also re-exported from the package root), imported rather than copied: the two
// implementations can never disagree about which nodes are visible, what depth a
// row is or what "disabled" means down a subtree. Tree-grid imports the same
// function, which is why the two primitives ship together.
//
// What the primitive owns:
//
// - **Expansion.** `expanded` is controlled when the host supplies it; the
//   kernel's controlled latch keeps a local write out, and the request is still
//   reported through `onChange` (the older `onExpandedChange` is folded by the
//   kernel, one call per gesture). `defaultExpanded` plus each item's own
//   `expanded` flag seed the uncontrolled copy. One consequence of the kernel's
//   latch is deliberate: a host that supplies `expanded` and then removes the
//   prop keeps the last host value instead of falling back to the seed.
// - **The roving row.** It is the row the user moved to while it is visible and
//   enabled, else the nearest visible ancestor of it, else the host's selected
//   row, else the first usable row. The same rule the view-based component
//   applies, so a collapse under the cursor never leaves the tab stop on a row
//   that is no longer rendered.
// - **The keyboard.** Arrows, Home/End, ArrowRight/ArrowLeft (open, move into the
//   first child, close, move to the parent), Enter/Space to select, and the APG
//   type-ahead that moves focus without selecting. A key is claimed only when it
//   did something.
// - **The attributes and listeners.** `root`, one `row` per visible row (addressed
//   by index), the `indicator` a branch shows and the `label` span; all of them
//   the view-based component's markup and ARIA.
//
// What it does not own, because the kernel has no element (plan W1-11): moving
// DOM focus. The api's `focus(id)` moves the cursor; the adapter focuses the row
// whose `data-id` is the primitive's `focused`, because only it holds the node.
// A row press does both in the view-based component, which is why the adapter's
// click handler focuses after the primitive has decided.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindTreeRoot, focusTreeRow } from "../bindings/collection-behavior";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PrimitivePartContext, SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { flattenTree } from "./tree-logic";
import type { TreeItem, TreeRow } from "./tree-logic";

export type PrimitiveTreeOptions = {
  /** The data set. The primitive renders the visible part of it. */
  items?: readonly TreeItem[];
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded?: readonly string[];
  /** What is expanded when the host does not control it. */
  defaultExpanded?: readonly string[];
  /** The host's selected id; reported on, never changed here. */
  selected?: string;
  /** Disables the whole tree: no tab stop, no keys, no reports. */
  disabled?: boolean;
  /** Accessible name of the tree. */
  label?: string;
  /** Indentation per level, in pixels. */
  indent?: number;
  /** Reports the next expanded ids; the host owns what follows. */
  onChange?: (ids: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onExpandedChange?: (ids: string[]) => void;
  /** Reports a chosen row. The host owns the selection that follows. */
  onSelect?: (id: string) => void;
};

export type PrimitiveTreeState = {
  /** The host's ids when it controls expansion, else the tree's own. */
  expanded: readonly string[];
  /** The row the user moved to, if any. */
  focused: string | undefined;
};

export type PrimitiveTreeApi = {
  /** The ids the tree is expanded on as it renders them. */
  expandedIds(): string[];
  /** The ids of the rows visible right now. */
  visibleIds(): string[];
  /** Expands or collapses a row, exactly as a press on it would. */
  toggle(id: string): void;
  /** Moves the cursor to a row, as a click on it would (the adapter focuses). */
  focus(id: string): void;
  /** The row carrying the roving tab stop right now, if any. */
  rovingId(): string | undefined;
};

const EMPTY_ITEMS: readonly TreeItem[] = [];
const DEFAULT_INDENT = 16;

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function indentOf(options: PrimitiveTreeOptions): number {
  return Math.max(0, finite(options.indent ?? DEFAULT_INDENT));
}

/**
 * The ids a tree starts expanded: the prop defaults plus each item's own flag.
 *
 * Exported because tree-grid seeds its uncontrolled copy the same way; one
 * implementation means the two cannot start in different shapes.
 */
export function initialTreeExpanded(
  items: readonly TreeItem[],
  defaults: readonly string[],
): string[] {
  const ids = new Set(defaults);
  const walk = (list: readonly TreeItem[]): void => {
    for (const item of list) {
      if (item.expanded === true) ids.add(item.id);
      if (item.children !== undefined) walk(item.children);
    }
  };
  walk(items);
  return [...ids];
}

/** The ancestor ids of a node, outermost first; undefined when it is not there. */
function pathTo(items: readonly TreeItem[], id: string): string[] | undefined {
  for (const item of items) {
    if (item.id === id) return [];
    if (item.children !== undefined) {
      const rest = pathTo(item.children, id);
      if (rest !== undefined) return [item.id, ...rest];
    }
  }
  return undefined;
}

/**
 * The row carrying the roving tab stop.
 *
 * The last row the user moved to wins while it is visible and enabled. A host
 * that collapses an ancestor of the focused row would otherwise leave the tab
 * stop on a row that is no longer rendered, so focus falls back to the nearest
 * visible ancestor, then to the host's selection, then to the first usable row.
 */
function rovingIdOf(
  rows: readonly TreeRow[],
  items: readonly TreeItem[],
  focused: string | undefined,
  options: PrimitiveTreeOptions,
): string | undefined {
  if (options.disabled === true) return undefined;
  const enabled = rows.filter((row) => !row.disabled);
  if (enabled.length === 0) return undefined;

  if (focused !== undefined) {
    const focusedRow = rows.find((row) => row.item.id === focused);
    if (focusedRow !== undefined && !focusedRow.disabled) return focusedRow.item.id;
    // The focused row is gone (its ancestor collapsed) or disabled: walk the
    // data path to the nearest row that is still rendered and enabled.
    const path = pathTo(items, focused);
    if (path !== undefined) {
      for (let index = path.length - 1; index >= 0; index -= 1) {
        const id = path[index];
        if (id === undefined) continue;
        const ancestor = rows.find((row) => row.item.id === id);
        if (ancestor !== undefined && !ancestor.disabled) return ancestor.item.id;
      }
    }
  }

  const selected = options.selected;
  if (selected !== undefined) {
    const selectedRow = rows.find((row) => row.item.id === selected);
    if (selectedRow !== undefined && !selectedRow.disabled) return selectedRow.item.id;
  }
  return enabled[0]?.item.id;
}

interface TreeDerived {
  readonly items: readonly TreeItem[];
  readonly expanded: readonly string[];
  readonly disabled: boolean;
  readonly selected: string | undefined;
  readonly focused: string | undefined;
  readonly rows: TreeRow[];
  readonly rovingId: string | undefined;
}

let cache: TreeDerived | undefined;

/**
 * The rows and the tab stop for one (options, state) pair.
 *
 * A part is asked for once per row, so flattening inside the slot callbacks
 * would be quadratic. One slot keyed on the inputs that can change the answer
 * keeps it linear; the cache validates every input, so interleaved instances
 * recompute rather than receive another instance's rows.
 */
function derive(options: PrimitiveTreeOptions, state: PrimitiveTreeState): TreeDerived {
  const items = options.items ?? EMPTY_ITEMS;
  const disabled = options.disabled === true;
  if (
    cache !== undefined &&
    cache.items === items &&
    cache.expanded === state.expanded &&
    cache.disabled === disabled &&
    cache.selected === options.selected &&
    cache.focused === state.focused
  ) {
    return cache;
  }
  const rows = flattenTree(items, new Set(state.expanded), disabled);
  const rovingId = rovingIdOf(rows, items, state.focused, options);
  cache = {
    items,
    expanded: state.expanded,
    disabled,
    selected: options.selected,
    focused: state.focused,
    rows,
    rovingId,
  };
  return cache;
}

/** One visible row by address; an address past the end is no row. */
function rowAt(
  state: PrimitiveTreeState,
  options: PrimitiveTreeOptions,
  address: { readonly index?: number },
): TreeRow | undefined {
  return derive(options, state).rows[address.index ?? 0];
}

function rowAttributes(
  row: TreeRow,
  rovingId: string | undefined,
  options: PrimitiveTreeOptions,
): Record<string, AttrValue> {
  const selected = options.selected === row.item.id;
  const current = row.item.id === rovingId;
  return {
    role: "treeitem",
    "data-slot": "tree-item",
    "aria-level": row.level,
    // aria-expanded belongs to rows that own a subtree; on a leaf it would
    // claim children that do not exist.
    "aria-expanded": row.hasChildren ? (row.expanded ? "true" : "false") : undefined,
    // Written for every row, including the unselected ones: this is a
    // single-select tree, and "not selected" is information a screen reader
    // needs rather than the absence of an attribute.
    "aria-selected": selected ? "true" : "false",
    "aria-disabled": row.disabled ? "true" : undefined,
    tabindex: current ? 0 : -1,
    "data-id": row.item.id,
    "data-level": row.level,
    // Both states are written: a stylesheet has to be able to tell a collapsed
    // parent from an expanded one, unlike a plain boolean.
    "data-expanded": row.hasChildren ? (row.expanded ? "true" : "false") : undefined,
    "data-current": current ? "" : undefined,
    "data-selected": selected ? "" : undefined,
    "data-disabled": row.disabled ? "" : undefined,
    style: "padding-left: " + (row.level - 1) * indentOf(options) + "px",
  };
}

/** Selects a row, honouring disabled rows and the tree-level switch. */
function selectRow(
  ctx: PrimitivePartContext<PrimitiveTreeOptions, PrimitiveTreeState, PrimitiveTreeApi>,
  row: TreeRow,
): void {
  if (ctx.options.disabled === true || row.disabled) return;
  ctx.emit("onSelect", row.item.id);
}

function keyDown(
  ctx: PrimitivePartContext<PrimitiveTreeOptions, PrimitiveTreeState, PrimitiveTreeApi>,
  event: unknown,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined) return;
  const options = ctx.options;
  if (options.disabled === true) return;
  const derived = derive(options, ctx.state);
  const all = derived.rows;
  const enabled = all.filter((row) => !row.disabled);
  const currentId = derived.rovingId;
  if (currentId === undefined) return;
  const index = enabled.findIndex((row) => row.item.id === currentId);
  const current = all.find((row) => row.item.id === currentId);
  if (current === undefined || index === -1) return;

  const key = stroke.key;
  let handled = true;

  const focusAndSync = (targetId: string): void => {
    ctx.api.focus(targetId);
    focusTreeRow(ctx.api, targetId);
  };

  if (key === "ArrowDown") {
    focusAndSync(enabled[Math.min(index + 1, enabled.length - 1)]?.item.id ?? currentId);
  } else if (key === "ArrowUp") {
    focusAndSync(enabled[Math.max(index - 1, 0)]?.item.id ?? currentId);
  } else if (key === "Home") {
    focusAndSync(enabled[0]?.item.id ?? currentId);
  } else if (key === "End") {
    focusAndSync(enabled[enabled.length - 1]?.item.id ?? currentId);
  } else if (key === "ArrowRight") {
    if (current.hasChildren && !current.expanded) {
      ctx.api.toggle(current.item.id);
    } else if (current.hasChildren) {
      const from = all.indexOf(current);
      const firstChild = all
        .slice(from + 1)
        .find((row) => row.level === current.level + 1 && !row.disabled);
      if (firstChild !== undefined) focusAndSync(firstChild.item.id);
    }
  } else if (key === "ArrowLeft") {
    if (current.hasChildren && current.expanded) {
      ctx.api.toggle(current.item.id);
    } else if (current.parentId !== undefined) {
      const parent = all.find((row) => row.item.id === current.parentId);
      if (parent !== undefined && !parent.disabled) focusAndSync(parent.item.id);
    }
  } else if (key === "Enter" || key === " " || key === "Spacebar") {
    selectRow(ctx, current);
  } else if (key.length === 1 && !stroke.ctrlKey && !stroke.metaKey && !stroke.altKey) {
    // Type-ahead moves focus, not selection: APG asks for the find to be
    // non-destructive, and a tree that selected on every letter would fire
    // onSelect while the user is still typing the name.
    const needle = key.toLowerCase();
    for (let step = 1; step <= enabled.length; step += 1) {
      const candidate = enabled[(index + step) % enabled.length];
      if (candidate !== undefined && candidate.item.label.toLowerCase().startsWith(needle)) {
        focusAndSync(candidate.item.id);
        break;
      }
    }
  } else {
    handled = false;
  }

  if (handled) preventInputDefault(event);
}

export const treePrimitive = definePrimitive<
  PrimitiveTreeOptions,
  PrimitiveTreeState,
  PrimitiveTreeApi
>({
  name: "tree",
  defaults: {
    items: EMPTY_ITEMS,
    defaultExpanded: [],
    disabled: false,
    label: "",
    indent: DEFAULT_INDENT,
  },
  options: {
    items: "list",
    expanded: "list",
    defaultExpanded: "list",
    selected: "string",
    disabled: "boolean",
    label: "string",
    indent: "number",
    onChange: "callback",
    onExpandedChange: "callback",
    onSelect: "callback",
  },
  controlled: ["expanded"],
  aliasedAs: { onChange: ["onExpandedChange"] },
  state: (options) => ({
    expanded:
      options.expanded ??
      initialTreeExpanded(options.items ?? EMPTY_ITEMS, options.defaultExpanded ?? []),
    focused: undefined,
  }),
  api: ({ get, set, options, emit }) => {
    const setExpanded = (id: string, expand: boolean): void => {
      const current = get().expanded;
      const next = expand
        ? current.includes(id)
          ? [...current]
          : [...current, id]
        : current.filter((entry) => entry !== id);
      if (next.length === current.length && next.every((entry) => current.includes(entry))) {
        return;
      }
      // The kernel drops the write when the host controls the field; asking
      // first keeps the uncontrolled path explicit and the controlled one
      // report-only, exactly as the view-based component does.
      if (options().expanded === undefined) {
        set({ expanded: next });
      }
      emit("onChange", [...next]);
    };

    const visibleRows = (): TreeRow[] => derive(options(), get()).rows;

    return {
      expandedIds() {
        return [...get().expanded];
      },
      visibleIds() {
        return visibleRows().map((row) => row.item.id);
      },
      toggle(id) {
        const row = visibleRows().find((entry) => entry.item.id === id);
        if (row === undefined || !row.hasChildren || row.disabled) return;
        if (options().disabled === true) return;
        setExpanded(id, !row.expanded);
      },
      focus(id) {
        if (get().focused === id) return;
        set({ focused: id });
      },
      rovingId() {
        return derive(options(), get()).rovingId;
      },
    };
  },
  slots: (_state, options): Record<
    string,
    SlotDefinition<PrimitiveTreeOptions, PrimitiveTreeState, PrimitiveTreeApi>
  > => ({
    root: {
      tag: "ul",
      role: "tree",
      selects: (current, currentOptions) => [
        current.focused,
        currentOptions.disabled === true,
        currentOptions.label,
        currentOptions.selected,
        current.expanded,
      ],
      state: (current) => ({
        disabled: options.disabled === true,
        label: options.label ?? "",
        selected: options.selected,
        expanded: [...current.expanded],
      }),
      attrs: (): Record<string, AttrValue> => ({
        role: "tree",
        "data-slot": "tree",
        "aria-label": (options.label ?? "") === "" ? undefined : options.label,
        "data-disabled": options.disabled === true ? "" : undefined,
      }),
      bind: bindTreeRoot,
      on: (_current, _currentOptions, ctx) => ({
        keydown: (event) => keyDown(ctx, event),
      }),
    },
    row: {
      tag: "li",
      role: "treeitem",
      selects: (current, currentOptions, address) => [
        rowAt(current, currentOptions, address)?.item.id,
        rowAt(current, currentOptions, address)?.expanded,
        derive(currentOptions, current).rovingId,
        currentOptions.selected,
      ],
      state: (current, currentOptions, address) => {
        const row = rowAt(current, currentOptions, address);
        if (row === undefined) return {};
        const rovingId = derive(currentOptions, current).rovingId;
        return {
          id: row.item.id,
          label: row.item.label,
          level: row.level,
          hasChildren: row.hasChildren,
          expanded: row.expanded,
          disabled: row.disabled,
          selected: currentOptions.selected === row.item.id,
          tabStop: row.item.id === rovingId,
        };
      },
      attrs: (current, currentOptions, address) => {
        const row = rowAt(current, currentOptions, address);
        if (row === undefined) return {};
        return rowAttributes(row, derive(currentOptions, current).rovingId, currentOptions);
      },
      on: (current, currentOptions, ctx, address) => {
        const row = rowAt(current, currentOptions, address);
        if (row === undefined) return {};
        return {
          focus: () => ctx.api.focus(row.item.id),
          click: () => {
            if (currentOptions.disabled === true || row.disabled) return;
            // The primitive owns the cursor and the expansion; the core root
            // binding focuses the mounted row element synchronously.
            ctx.api.focus(row.item.id);
            focusTreeRow(ctx.api, row.item.id);
            if (row.hasChildren) ctx.api.toggle(row.item.id);
            selectRow(ctx, row);
          },
        };
      },
    },
    indicator: {
      tag: "span",
      when: (current, currentOptions, address) => rowAt(current, currentOptions, address)?.hasChildren === true,
      state: (current, currentOptions, address) => {
        const row = rowAt(current, currentOptions, address);
        return { expanded: row?.expanded === true, disabled: row?.disabled === true };
      },
      attrs: (current, currentOptions, address): Record<string, AttrValue> => {
        const row = rowAt(current, currentOptions, address);
        if (row === undefined) return {};
        return {
          "data-part": "indicator",
          "data-slot": "tree-indicator",
          "aria-hidden": "true",
          "data-expanded": row.expanded ? "" : undefined,
          "data-disabled": row.disabled ? "" : undefined,
        };
      },
    },
    label: {
      tag: "span",
      state: (current, currentOptions, address) => ({
        label: rowAt(current, currentOptions, address)?.item.label ?? "",
      }),
      attrs: (current, currentOptions, address): Record<string, AttrValue> => {
        const row = rowAt(current, currentOptions, address);
        if (row === undefined) return {};
        const selected = currentOptions.selected === row.item.id;
        const isCurrent = row.item.id === derive(currentOptions, current).rovingId;
        return {
          "data-part": "label",
          "data-slot": "tree-label",
          "data-selected": selected ? "" : undefined,
          "data-current": isCurrent ? "" : undefined,
          "data-disabled": row.disabled ? "" : undefined,
        };
      },
    },
  }),
  agent: {
    actions: ["toggle", "focus"],
  },
});
