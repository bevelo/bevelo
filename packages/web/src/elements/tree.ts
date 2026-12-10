// <bevelo-tree> — strict custom element: a tree view of nested items with
// expand/collapse, roving focus and typeahead, rendered as the flat list of
// visible rows the primitive computes.
//
// Beside the primitive the element keeps the expanded, selected and checked
// lists the host leaves uncontrolled, and the async child loads. It always
// hands the primitive an `expanded` list, so the api's `expandAll`,
// `collapseAll` and `reveal` rewrite expansion without replaying presses.
//
// - `paths` (comma-separated, or a property) builds the tree when `items` is
//   left out.
// - `mode` is `single` (default), `multiple` or `none`; `default-value` seeds
//   the selection, and `selected` (an id, or a list property) controls it.
// - `checkboxes` renders an `input[data-part=checkbox]` per row;
//   `checked` / `default-checked` hold the ids; `bevelo-checked-change` reports.
// - The `loadChildren(id, { signal })` property runs each time a branch opens;
//   the row carries `aria-busy` and its indicator `data-loading` meanwhile, and
//   the indicator `data-failed` after a rejection. Mark an unloaded branch with
//   `branch: true` on its item.
// - `bevelo-action` reports `[id, { event }]` for a press in `single` and
//   `none` modes.
//
// @stable — follows semver.

import { initialTreeExpanded, treePrimitive } from "@bevelo/core/primitives/tree";
import type { PrimitiveTreeApi } from "@bevelo/core/primitives/tree";
import {
  toggleTreeId,
  treeAncestorIds,
  treeBranchIds,
  treeFromPaths,
  treeOpenedIds,
  treeSelectionIds,
  treeSelectStep,
} from "@bevelo/core";
import type { TreeItem } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

/** The element's api: the primitive's, plus whole-tree expansion, selection and reveal. */
export type TreeApi = PrimitiveTreeApi & {
  expandAll(): void;
  collapseAll(): void;
  setValue(value: string | readonly string[] | null): void;
  reveal(id: string): void;
};

/** Loads a branch's children when it opens; a rejection marks the branch failed. */
export type TreeLoadChildren = (id: string, details: { readonly signal: AbortSignal }) => Promise<void> | void;

/** The events `<bevelo-tree>` dispatches, with their details. */
export interface TreeEventMap extends HTMLElementEventMap {
  /** The expanded ids after a press or an api call. */
  "bevelo-change": CustomEvent<string[]>;
  /** The id a press selected (or toggled, in `multiple` mode). */
  "bevelo-select": CustomEvent<string>;
  /** `[id, { event }]` for a press in `single` and `none` modes. */
  "bevelo-action": CustomEvent<[string, { readonly event?: Event | undefined }]>;
  /** The checked ids after a checkbox toggles. */
  "bevelo-checked-change": CustomEvent<string[]>;
}

interface HostState {
  seeded: boolean;
  expanded: readonly string[];
  selected: readonly string[];
  checked: readonly string[];
  loading: readonly string[];
  failed: readonly string[];
  pathsKey: string | undefined;
  pathItems: readonly TreeItem[];
  items: readonly TreeItem[];
  mode: string | undefined;
  checkboxes: boolean;
  hostSelected: boolean;
  hostChecked: boolean;
  hostExpanded: boolean;
  readonly loads: Set<AbortController>;
  report: (callback: string, args: readonly unknown[]) => void;
  refresh: () => void;
}

const EMPTY_ITEMS: readonly TreeItem[] = [];
const states = new WeakMap<HTMLElement, HostState>();
// A server render has no host: the one synchronous render in flight uses this.
let serverState: HostState | undefined;

function freshState(): HostState {
  return {
    seeded: false,
    expanded: [],
    selected: [],
    checked: [],
    loading: [],
    failed: [],
    pathsKey: undefined,
    pathItems: EMPTY_ITEMS,
    items: EMPTY_ITEMS,
    mode: undefined,
    checkboxes: false,
    hostSelected: false,
    hostChecked: false,
    hostExpanded: false,
    loads: new Set(),
    report: () => {},
    refresh: () => {},
  };
}

function stateOf(host: HTMLElement | undefined): HostState {
  if (host === undefined) return (serverState ??= freshState());
  let state = states.get(host);
  if (state === undefined) {
    state = freshState();
    states.set(host, state);
  }
  return state;
}

function list(value: unknown): readonly string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? (value as readonly string[]) : undefined;
}

function load(host: HTMLElement | undefined, state: HostState, id: string, refresh: () => void): void {
  const loader = (host as { loadChildren?: TreeLoadChildren } | undefined)?.loadChildren;
  if (typeof loader !== "function") return;
  if (!state.loading.includes(id)) state.loading = [...state.loading, id];
  state.failed = state.failed.filter((entry) => entry !== id);
  const controller = new AbortController();
  state.loads.add(controller);
  const settle = (ok: boolean): void => {
    state.loads.delete(controller);
    state.loading = state.loading.filter((entry) => entry !== id);
    if (!ok && !state.failed.includes(id)) state.failed = [...state.failed, id];
    refresh();
  };
  new Promise<void>((resolve) => resolve(loader(id, { signal: controller.signal }))).then(
    () => settle(true),
    () => settle(false),
  );
}

function commitExpanded(
  host: HTMLElement | undefined,
  state: HostState,
  next: string[],
  loadOpened: boolean,
  refresh: () => void,
): void {
  const previous = state.expanded;
  if (!state.hostExpanded) state.expanded = next;
  state.report("onChange", [next]);
  if (loadOpened) for (const id of treeOpenedIds(previous, next)) load(host, state, id, refresh);
  refresh();
}

export const UiTreeElement = defineStrictElement(treePrimitive, {
  tag: "bevelo-tree",
  events: {
    onChange: "bevelo-change",
    onSelect: "bevelo-select",
    onAction: "bevelo-action",
    onCheckedChange: "bevelo-checked-change",
  },
  bindings: {
    paths: "list",
    mode: "text",
    defaultValue: "list",
    checkboxes: "boolean",
    checked: "list",
    defaultChecked: "list",
  },
  properties: ["loadChildren"],
  mapOptions: (options, host, _instance, refresh) => {
    const state = stateOf(host);
    const {
      paths,
      mode,
      defaultValue,
      checkboxes,
      checked,
      defaultChecked,
      onAction,
      onCheckedChange,
      onChange,
      onSelect,
      ...rest
    } = options;
    const pathList = list(paths);
    const key = pathList?.join("\n");
    if (key !== state.pathsKey) {
      state.pathsKey = key;
      state.pathItems = pathList === undefined ? EMPTY_ITEMS : treeFromPaths(pathList);
    }
    const items = (rest["items"] as readonly TreeItem[] | undefined) ?? state.pathItems;
    if (!state.seeded) {
      state.seeded = true;
      state.expanded = initialTreeExpanded(items, list(rest["defaultExpanded"]) ?? []);
      state.selected = treeSelectionIds(list(defaultValue));
      state.checked = list(defaultChecked) ?? [];
    }
    const hostExpanded = list(rest["expanded"]);
    const hostSelected = list(rest["selected"]);
    const hostChecked = list(checked);
    state.hostExpanded = hostExpanded !== undefined;
    state.hostSelected = hostSelected !== undefined;
    state.hostChecked = hostChecked !== undefined;
    if (hostExpanded !== undefined) state.expanded = hostExpanded;
    if (hostSelected !== undefined) state.selected = hostSelected;
    if (hostChecked !== undefined) state.checked = hostChecked;
    state.items = items;
    state.mode = typeof mode === "string" ? mode : undefined;
    state.checkboxes = checkboxes === true;
    const reporters: Record<string, unknown> = { onAction, onCheckedChange, onChange, onSelect };
    state.refresh = refresh;
    state.report = (callback, args) => {
      const reporter = reporters[callback];
      if (typeof reporter === "function") (reporter as (...values: unknown[]) => void)(...args);
    };
    return {
      ...rest,
      items,
      expanded: state.expanded,
      selected: state.selected[0],
      onChange: (next: string[]) => commitExpanded(host, state, next, true, refresh),
      onSelect: (id: string) => {
        const step = treeSelectStep(state.mode, state.selected, id);
        if (step.selected !== undefined && !state.hostSelected) state.selected = step.selected;
        if (step.select) state.report("onSelect", [id]);
        if (step.action) state.report("onAction", [id, { event: undefined }]);
        refresh();
      },
    };
  },
  extendApi: (base: PrimitiveTreeApi, host, refresh): TreeApi => {
    const state = stateOf(host);
    return {
      ...base,
      expandAll: () => commitExpanded(host, state, treeBranchIds(state.items), false, refresh),
      collapseAll: () => commitExpanded(host, state, [], false, refresh),
      setValue: (next) => {
        if (!state.hostSelected) state.selected = treeSelectionIds(next);
        if (typeof next === "string") state.report("onSelect", [next]);
        refresh();
      },
      reveal: (id) => {
        const ancestors = treeAncestorIds(state.items, id);
        if (ancestors.length > 0) {
          commitExpanded(host, state, [...new Set([...state.expanded, ...ancestors])], false, refresh);
        }
        base.focus(id);
      },
    };
  },
  compose: ({ part, instance, host }) => {
    const state = stateOf(host);
    const ids = (instance.api as { visibleIds(): readonly string[] }).visibleIds();
    const rows = ids.map((id, index) => {
      const address = { index };
      const row = instance.part("row", address)?.state as { label?: string; disabled?: boolean } | undefined;
      const label = row?.label ?? "";
      const disabled = row?.disabled === true;
      const selected = state.selected.includes(id);
      const loading = state.loading.includes(id);
      const failed = state.failed.includes(id);
      const checked = state.checked.includes(id);
      const children: StrictTreeChild[] = [
        part("indicator", ["▸"], { "data-loading": loading ? "" : undefined, "data-failed": failed ? "" : undefined }, address),
      ];
      if (state.checkboxes) {
        children.push({
          tag: "input",
          key: `${id}-checkbox`,
          attrs: {
            type: "checkbox",
            "data-slot": "tree-checkbox",
            "data-part": "checkbox",
            "data-checked": checked ? "" : undefined,
            "data-disabled": disabled ? "" : undefined,
            disabled: disabled ? "" : undefined,
            checked: checked ? "" : undefined,
            style: "appearance: none; margin: 0",
          },
          on: {
            click: (event) => event.stopPropagation(),
            change: () => {
              if (disabled || host === undefined) return;
              const next = toggleTreeId(state.checked, id);
              if (!state.hostChecked) state.checked = next;
              state.report("onCheckedChange", [next]);
              state.refresh();
            },
          },
        });
      }
      children.push(part("label", [label], {}, address));
      return part(
        "row",
        children,
        {
          key: id,
          "aria-selected": selected ? "true" : "false",
          "data-selected": selected ? "" : undefined,
          "aria-busy": loading ? "true" : undefined,
        },
        address,
      );
    });
    return [part("root", rows)];
  },
  afterRender: (host) => {
    // The `checked` attribute is only the default; the live property is what
    // a checkbox shows once the user has pressed it.
    for (const box of host.querySelectorAll<HTMLInputElement>("input[data-part='checkbox']")) {
      box.checked = box.hasAttribute("data-checked");
    }
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-tree": InstanceType<typeof UiTreeElement>;
  }
}
