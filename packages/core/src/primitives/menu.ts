// A menu, on the headless kernel: the open state, the submenu chain, the
// checked copies, the typeahead prefix and the markup contract, with no element
// of its own.
//
// Three shapes share this module because they are one behaviour with a flag, not
// three components: the panel itself (role=menu), the submenus inside it
// (separate panels opened
// beside their row, by hover intent or by keys) and the checkbox/radio items
// (menuitems whose aria-checked is the command's state).
//
// ## What the kernel owns
//
// - **The open value and its reasons.** `open()` takes the reason the panel
//   appeared, so a context open reports the second argument adapters already
//   handle while every other open keeps the one-argument form.
// - **The open chain.** `openPath` is a list of item ids, shallowest first; each
//   prefix names a panel that is open too. Closing an ancestor closes every
//   descendant in the same call, so a chain can never leave one panel fading on
//   its own.
// - **The exit ledger.** A panel that leaves the chain is remembered in
//   `closing` until the adapter reports that its animation settled
//   (`api.endSubmenuExit`). The kernel cannot observe a node, so it records the
//   intent and the adapter reports back — the same split the tooltip uses for
//   its phase.
// - **Checked state.** A `checked` prop on an item is the controlled form and
//   wins outright; otherwise activating a checkbox/radio writes this instance's
//   own copy, radio siblings included.
// - **The typeahead prefix and its expiry** on the injected `schedule` clock,
//   and which row the prefix selects.
// - **The keyboard decision.** `api.keydown` returns what should happen
//   (`open-submenu`, `close-submenu`, `activate`, `close`, `focus-entry`);
//   moving DOM focus is the adapter's job, because the kernel has no node.
// - **The markup contract.** One slot per role — `root`, `item`, `separator`,
//   `group`, `group-label`, `indicator`, `icon`, `label`, `shortcut`, `arrow`,
//   `submenu` — addressed by position (`PartAddress.index`) except for the root.
//
// ## What it does not own, and the adapter does
//
// The portal, the position binding, the roving focus engine, the layer
// dismissals (Escape, outside press), the presence observer and focus movement.
// `api.setPhase`, `api.setHighlighted`, `api.endSubmenuExit` and
// `api.clearPendingFocus` are the seams those adapters report through. `anchor`,
// `placement` and `contextTrigger` are declared as options so a composition root
// routes them away from the element; the kernel never reads them.
//
// ## Why the tree is data, not markup
//
// A menu's rows are `items`, not host children, and the kernel cannot render
// children at all. So `menuTree()` is a pure function of state and
// options, exported for the adapters: both walk the same tree and call `part()`
// with the node's index. The address is what keeps two adapters' markup
// identical without either one owning the tree.
//
// @stable

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue, Child } from "../description";
import { isApplePlatform } from "../kernel/input";
import type { Placement, PopupPlacement, PositionAnchor } from "../engines/positioning";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { delayOf, resolveSchedule } from "./tooltip-logic";
import { isLinkRow } from "../bindings/menu-panel";
import { bindMenuContextSurface, bindMenuItem, bindMenuRootPanel, bindMenuSubmenuPanel } from "../bindings/menu-runtime";
import type { Schedule, ScheduleHandle } from "./tooltip-logic";
import { ariaFlag, ariaTrue, attrFlag } from "./internal-attrs";

// ---------------------------------------------------------------------------
// Items and the tree the adapters render
// ---------------------------------------------------------------------------

/** What an entry in the menu is. */
export type PrimitiveMenuItemKind =
  | "item"
  | "separator"
  | "group"
  | "submenu"
  | "checkbox"
  | "radio";

/** One entry of a menu. */
export interface PrimitiveMenuItem {
  /** Reported through onSelect and used to build the item's path key. */
  readonly id: string;
  /** Visible text; also the submenu panel's accessible name. */
  readonly label: string;
  /** Accessible name for a row whose content is only an icon, so `label` is empty. */
  readonly name?: string;
  /** Defaults to "item". */
  readonly kind?: PrimitiveMenuItemKind;
  /** A disabled item is visible and announced but cannot be activated. */
  readonly disabled?: boolean;
  /** Whether activating this item closes the menu. A command follows the
   * menu's `closeOnSelect`; a checkbox or radio item keeps the menu open, so
   * several can be set in one visit. */
  readonly closeOnSelect?: boolean;
  /** For a submenu: whether its arrows wrap at the ends. Defaults to true. */
  readonly loop?: boolean;
  /** Shortcut hint rendered after the label, and the item's `aria-keyshortcuts`;
   * keyboard handling is the host's. */
  readonly shortcut?: string;
  /** What a person must approve before an agent activates this item, for a
   * destructive one. People are not asked; the menu renders it as
   * `data-agent-confirm`. */
  readonly confirm?: string;
  /** The state of a checkbox or radio item. Omitted means unchecked. */
  readonly checked?: boolean;
  /** Content rendered before the label; composition by description. The
   * adapters convert it, the kernel only carries it. */
  readonly icon?: readonly Child[];
  /** Set by an adapter that renders its own markup into the icon part, so the
   * part is there even though `icon` carries nothing. */
  readonly hasIcon?: boolean;
  /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
  readonly mirror?: boolean;
  /** Children of a group (more items) or a submenu (the submenu's items). */
  readonly children?: readonly PrimitiveMenuItem[];
}

/** Where the panel is in its entry/exit cycle. */
export type PrimitiveMenuPhase = "idle" | "entering" | "exiting";

/** Why the panel opened, when something other than the host asked. */
export type PrimitiveMenuOpenReason = "context-menu";

/** Why the panel closed; the kernel does not act on it, the host can. */
export type PrimitiveMenuCloseReason =
  | "select"
  | "escape-key"
  | "outside-press"
  | "imperative"
  | "programmatic"
  /** Focus left the menu with Tab. */
  | "tab"
  /** The window lost focus to another window. */
  | "blur";

/** Which element an adapter should focus next. An edge of `none` names the
 * panel element itself, which leaves every row unfocused. */
export type PrimitiveMenuFocusTarget =
  | { readonly kind: "panel"; readonly key: string; readonly edge?: "first" | "last" | "none" }
  | { readonly kind: "item"; readonly key: string };

/** One row of a panel, as the kernel renders it. */
export interface PrimitiveMenuCommandNode {
  readonly kind: "item" | "submenu" | "checkbox" | "radio";
  /** Position among every command row in document order. */
  readonly index: number;
  /** The path key (`"help/docs"`) and its segments. */
  readonly key: string;
  readonly path: readonly string[];
  readonly depth: number;
  readonly item: PrimitiveMenuItem;
  readonly disabled: boolean;
  readonly checked: boolean | undefined;
  readonly expanded: boolean;
  /** The panel this row opens, when it is a submenu that is open or leaving. */
  readonly panel?: PrimitiveMenuPanelNode;
}

export interface PrimitiveMenuSeparatorNode {
  readonly kind: "separator";
  readonly index: number;
  readonly key: string;
  readonly path: readonly string[];
}

export interface PrimitiveMenuGroupNode {
  readonly kind: "group";
  readonly index: number;
  readonly key: string;
  readonly path: readonly string[];
  readonly item: PrimitiveMenuItem;
  readonly children: readonly PrimitiveMenuTreeNode[];
}

export type PrimitiveMenuTreeNode =
  | PrimitiveMenuCommandNode
  | PrimitiveMenuSeparatorNode
  | PrimitiveMenuGroupNode;

export interface PrimitiveMenuPanelNode {
  readonly kind: "panel";
  /** Position among every panel in document order (the root is not one). */
  readonly index: number;
  readonly key: string;
  readonly path: readonly string[];
  readonly depth: number;
  readonly label: string;
  readonly exiting: boolean;
  readonly children: readonly PrimitiveMenuTreeNode[];
}

/** The runtime key of the root panel: the empty path. */
export const MENU_ROOT_KEY = "";

/** The rows a panel's roving engine and typeahead walk, in document order. */
export const MENU_ITEM_SELECTOR =
  '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';

/** How long a typed typeahead prefix stays current. */
export const MENU_TYPEAHEAD_RESET_MS = 500;

/** Submenus open beside their trigger, never above or below it. */
export const MENU_SUBMENU_PLACEMENT: Placement = "right-start";

/** One entry the typeahead may land on. Labels are matched case-insensitively. */
export interface PrimitiveMenuTypeaheadEntry {
  readonly label: string;
  readonly disabled: boolean;
}

/** What the keyboard asks an adapter to do. */
export type PrimitiveMenuKeyAction =
  | { readonly type: "open-submenu"; readonly path: readonly string[] }
  | { readonly type: "close-submenu" }
  | { readonly type: "activate"; readonly path: readonly string[] }
  | { readonly type: "close"; readonly reason: PrimitiveMenuCloseReason }
  | { readonly type: "focus-entry"; readonly index: number };

/** What `api.keydown` needs to know about one key press. */
export interface PrimitiveMenuKeydownInput {
  readonly key: string;
  /** The focused row's path key, when the press landed on a row. */
  readonly item?: string | undefined;
  /** The panel's path key (`""` for the root panel). */
  readonly panel: string;
  readonly isRoot: boolean;
  /** The panel's rows in document order, for typeahead. */
  readonly entries?: readonly PrimitiveMenuTypeaheadEntry[] | undefined;
  /** The index of the currently focused entry, when there is one. */
  readonly active?: number | undefined;
}

function kindOf(item: PrimitiveMenuItem): PrimitiveMenuItemKind {
  return item.kind ?? "item";
}

function pathKey(path: readonly string[]): string {
  return path.join("/");
}

function pathSegments(key: string): readonly string[] {
  return key === "" ? [] : key.split("/");
}

/** The focus an open asks for: the root panel's first row, its last, or the
 * panel itself, which a pointer-driven open asks for so no row is highlighted. */
function rootFocus(options: {
  readonly focusOnOpen?: "first" | "last" | "panel" | undefined;
}): PrimitiveMenuFocusTarget {
  if (options.focusOnOpen === "last") {
    return { kind: "panel", key: MENU_ROOT_KEY, edge: "last" };
  }
  if (options.focusOnOpen === "panel") {
    return { kind: "panel", key: MENU_ROOT_KEY, edge: "none" };
  }
  return { kind: "panel", key: MENU_ROOT_KEY };
}

/** Every prefix of a chain, shallowest first: one per panel it describes. */
function chainPaths(chain: readonly string[]): readonly string[][] {
  return chain.map((_id, index) => chain.slice(0, index + 1));
}

/** Whether a path is still one of the chain's prefixes, i.e. still open. */
function belongsToChain(path: readonly string[], chain: readonly string[]): boolean {
  return path.length <= chain.length && path.every((id, index) => chain[index] === id);
}

interface ItemMatch {
  readonly item: PrimitiveMenuItem;
  readonly siblings: readonly PrimitiveMenuItem[];
  readonly panelPath: readonly string[];
}

function findInList(
  list: readonly PrimitiveMenuItem[],
  id: string,
): { readonly item: PrimitiveMenuItem; readonly siblings: readonly PrimitiveMenuItem[] } | undefined {
  for (const item of list) {
    if (item.id === id) {
      return { item, siblings: list };
    }
  }
  for (const item of list) {
    if (kindOf(item) !== "group") {
      continue;
    }
    const nested = findInList(item.children ?? [], id);
    if (nested !== undefined) {
      return nested;
    }
  }
  return undefined;
}

/** The entry a path names, with the siblings a radio group needs. */
export function findMenuItem(
  items: readonly PrimitiveMenuItem[],
  path: readonly string[],
): ItemMatch | undefined {
  if (path.length === 0) {
    return undefined;
  }
  let list = items;
  for (let index = 0; index < path.length - 1; index += 1) {
    const segment = path[index];
    if (segment === undefined) {
      return undefined;
    }
    const hit = findInList(list, segment);
    if (hit === undefined) {
      return undefined;
    }
    list = hit.item.children ?? [];
  }
  const last = path[path.length - 1];
  if (last === undefined) {
    return undefined;
  }
  const hit = findInList(list, last);
  if (hit === undefined) {
    return undefined;
  }
  return { item: hit.item, siblings: hit.siblings, panelPath: path.slice(0, -1) };
}

/** What a selection did to a checkable row, as the adapters report it. */
export type PrimitiveMenuCheckChange =
  | { readonly kind: "checkbox"; readonly value: string; readonly checked: boolean }
  | { readonly kind: "radio"; readonly value: string };

/** The path key segments of the first row with this id; groups and submenus
 * both name a segment, the way the rendered rows' keys do. */
function pathOfId(
  items: readonly PrimitiveMenuItem[],
  id: string,
  panelPath: readonly string[],
): { readonly item: PrimitiveMenuItem; readonly path: readonly string[] } | undefined {
  for (const item of items) {
    const kind = kindOf(item);
    if (item.id === id && kind !== "group" && kind !== "separator") {
      return { item, path: [...panelPath, item.id] };
    }
    if (kind === "group" || kind === "submenu") {
      const nested = pathOfId(item.children ?? [], id, [...panelPath, item.id]);
      if (nested !== undefined) {
        return nested;
      }
    }
  }
  return undefined;
}

/**
 * Turns an `onSelect` id into the checked-state change it made, for the
 * adapters' `onCheckedChange`/`onChange` reports. Called after the kernel
 * applied the selection: an uncontrolled checkbox reads its new state through
 * `isChecked`, and a controlled one (its `checked` is the host's) reports the
 * opposite of the host's value, which the host may or may not write back.
 * Undefined for a plain command, a submenu or an unknown id.
 */
export function menuCheckChange(
  items: readonly PrimitiveMenuItem[],
  id: string,
  isChecked: (key: string) => boolean,
): PrimitiveMenuCheckChange | undefined {
  const match = pathOfId(items, id, []);
  if (match === undefined) {
    return undefined;
  }
  const kind = kindOf(match.item);
  if (kind === "radio") {
    return { kind: "radio", value: id };
  }
  if (kind !== "checkbox") {
    return undefined;
  }
  const checked =
    match.item.checked === undefined ? isChecked(pathKey(match.path)) : !match.item.checked;
  return { kind: "checkbox", value: id, checked };
}

// ---------------------------------------------------------------------------
// Options, state, api
// ---------------------------------------------------------------------------

export type PrimitiveMenuOptions = {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** The anchor element, rectangle, point, selector or probe. Reserved: the adapter
   * reads it, the kernel never does. */
  anchor?: PositionAnchor;
  /** Commands, separators, groups and submenus. */
  items?: readonly PrimitiveMenuItem[];
  /** Preferred side for the root panel; flips when there is no room. Reserved. */
  placement?: PopupPlacement;
  /** Accessible name of the root panel. */
  label?: string;
  /** Asked when an item is chosen, by id, before it toggles or the menu
   * closes. `details.cancel()` refuses the choice: nothing toggles, `onSelect`
   * is not reported, and the menu stays open. */
  onBeforeSelect?: (id: string, details: ChangeDetails<"select">) => void;
  /** Reported when an item is activated, by id. */
  onSelect?: (id: string) => void;
  /** Reported whenever the open value changes. `details.reason` names the cause
   * and `details.cancel()` keeps the current open when the menu owns it. */
  onOpenChange?: (open: boolean, details?: ChangeDetails<string>) => void;
  /** A host-composed area that opens the menu at the pointer. Reserved: the
   * adapter binds the gestures and writes the part hook. */
  contextTrigger?: () => unknown;
  /** Whether activating an item closes the panel. */
  closeOnSelect?: boolean;
  /** Which row the next open focuses: the first, the last as ArrowUp on a
   * trigger asks, or `panel` for the panel itself with no row highlighted, as a
   * pointer-driven open asks. Defaults to the first. */
  focusOnOpen?: "first" | "last" | "panel";
  /** Renders the root panel where it is written: no portal, positioning,
   * top-layer promotion, focus restoration, or outside dismissal of its own. */
  inline?: boolean;
  /** Whether the root panel's arrows wrap at the ends. Defaults to true. */
  loop?: boolean;
  /** What the open menu keeps from the page: nothing (`false`), a press outside
   * it, which then only closes the menu (`"pointer"`), or everything (`true`):
   * the page is inert and does not scroll. Defaults to false. */
  modal?: boolean | "pointer";
  /** How the panels are placed: against their anchor, or as sheets the adapter
   * styles at the bottom of the screen, which cover the page as `modal` does.
   * Defaults to `"popover"`. */
  presentation?: "popover" | "sheet";
  /** How long a hover waits before a submenu opens, in milliseconds. */
  hoverDelay?: number;
  /** The clock hover intent and the typeahead expiry run on. Defaults to
   * setTimeout. */
  schedule?: Schedule;
  /** Positioning props for the root panel, resolved by the adapter. Reserved:
   * the panel binding reads them, the kernel never does. */
  position?: unknown;
  /** Host children, reserved so a composition root does not write them onto the
   * element. The kernel renders none. */
  children?: unknown;
};

export type PrimitiveMenuState = {
  open: boolean;
  /** The open submenu chain, shallowest first. */
  openPath: readonly string[];
  /** Panel keys on their way out, until an adapter reports them settled. */
  closing: readonly string[];
  /** Checked state this instance owns, keyed by item path. */
  checks: Record<string, boolean>;
  /** The row the keyboard is on, by path key. */
  highlighted: string | undefined;
  phase: PrimitiveMenuPhase;
  /** Whether the last open was asked for by a context surface. */
  contextOpen: boolean;
  /** The element an adapter should move focus to next, then clear. */
  pendingFocus: PrimitiveMenuFocusTarget | undefined;
};

export type PrimitiveMenuApi = {
  /** Opens the panel and asks the adapter to focus its first enabled row. */
  open(reason?: PrimitiveMenuOpenReason, event?: unknown): void;
  /** Closes the panel and every open submenu. */
  close(reason?: PrimitiveMenuCloseReason, event?: unknown): void;
  toggle(event?: unknown): void;
  /** What is on screen right now, controlled prop included. */
  isOpen(): boolean;
  /** The ids of the open submenu chain, shallowest first. */
  openPath(): readonly string[];
  /** Whether an item is checked, given the host's prop or this instance's copy. */
  isChecked(id: string): boolean;
  /** Closes every open submenu, leaving the root panel open. */
  closeSubmenus(): void;
  /** Closes the deepest open submenu and asks for focus to return to its row. */
  closeSubmenu(): void;
  /** The tree to render, a pure function of state and options. */
  nodes(): readonly PrimitiveMenuTreeNode[];
  /** Records the phase an adapter's presence observer reports. */
  setPhase(phase: PrimitiveMenuPhase): void;
  /** Records the row focus landed on (the adapter's focus handlers), closing any
   * submenu another row of its panel had open. */
  setHighlighted(key: string | undefined): void;
  /** Ends one panel's exit, so the adapter stops rendering it. */
  endSubmenuExit(key: string): void;
  /** Clears the focus request, but only the one the adapter just served. */
  clearPendingFocus(target: PrimitiveMenuFocusTarget): void;
  /** Activates a row by path key: a click, or Enter/Space. */
  activateItem(key: string): void;
  /** Activates a row without the panel closing: a host-driven activation. */
  selectItem(key: string): void;
  /** A pointer arrived on a row: closes unrelated panels, schedules a submenu. */
  hoverItem(key: string): void;
  /** A pointer left (with its key) or the instance is going away (without). */
  cancelHover(key?: string): void;
  /** The keyboard policy: what a key press on this panel asks for. */
  keydown(input: PrimitiveMenuKeydownInput): PrimitiveMenuKeyAction | undefined;
  /** Calls off every pending delay. The adapter calls this when it unmounts. */
  cancel(): void;
};

export function menuNodes(
  state: PrimitiveMenuState,
  options: PrimitiveMenuOptions,
): readonly PrimitiveMenuTreeNode[] {
  let commandIndex = 0;
  let separatorIndex = 0;
  let groupIndex = 0;
  let panelIndex = 0;

  const walk = (
    items: readonly PrimitiveMenuItem[],
    panelPath: readonly string[],
  ): PrimitiveMenuTreeNode[] => {
    const out: PrimitiveMenuTreeNode[] = [];
    for (const item of items) {
      const kind = kindOf(item);
      const path = [...panelPath, item.id];
      const key = pathKey(path);
      if (kind === "separator") {
        out.push({ kind: "separator", index: separatorIndex, key, path });
        separatorIndex += 1;
        continue;
      }
      if (kind === "group") {
        const index = groupIndex;
        groupIndex += 1;
        out.push({
          kind: "group",
          index,
          key,
          path,
          item,
          children: walk(item.children ?? [], path),
        });
        continue;
      }
      const index = commandIndex;
      commandIndex += 1;
      const checked =
        kind === "checkbox" || kind === "radio"
          ? item.checked ?? state.checks[key] ?? false
          : undefined;
      const expanded = kind === "submenu" && belongsToChain(path, state.openPath) &&
        state.openPath.length >= path.length;
      const exiting = kind === "submenu" && !expanded && state.closing.includes(key);
      // A panel takes its index before its children's panels take theirs, so
      // nested panels number in document order.
      const ownPanelIndex = panelIndex;
      if (kind === "submenu" && (expanded || exiting)) {
        panelIndex += 1;
      }
      const node: PrimitiveMenuCommandNode = {
        kind,
        index,
        key,
        path,
        depth: path.length,
        item,
        disabled: item.disabled === true,
        checked,
        expanded,
        ...(kind === "submenu" && (expanded || exiting)
          ? {
              panel: {
                kind: "panel" as const,
                index: ownPanelIndex,
                key,
                path,
                depth: path.length,
                label: item.label,
                exiting,
                children: walk(item.children ?? [], path),
              },
            }
          : {}),
      };
      out.push(node);
    }
    return out;
  };

  return walk(options.items ?? [], []);
}

/** The command rows of a tree, in document order (the order `index` names). */
export function menuCommandNodes(
  nodes: readonly PrimitiveMenuTreeNode[],
): PrimitiveMenuCommandNode[] {
  const out: PrimitiveMenuCommandNode[] = [];
  for (const node of nodes) {
    if (node.kind === "group") {
      out.push(...menuCommandNodes(node.children));
      continue;
    }
    if (node.kind === "separator") {
      continue;
    }
    out.push(node);
    if (node.panel !== undefined) {
      out.push(...menuCommandNodes(node.panel.children));
    }
  }
  return out;
}

/** The separator rows of a tree, in document order. */
export function menuSeparatorNodes(
  nodes: readonly PrimitiveMenuTreeNode[],
): PrimitiveMenuSeparatorNode[] {
  const out: PrimitiveMenuSeparatorNode[] = [];
  for (const node of nodes) {
    if (node.kind === "group") {
      out.push(...menuSeparatorNodes(node.children));
      continue;
    }
    if (node.kind === "separator") {
      out.push(node);
    }
  }
  return out;
}

/** The group rows of a tree, in document order. */
export function menuGroupNodes(
  nodes: readonly PrimitiveMenuTreeNode[],
): PrimitiveMenuGroupNode[] {
  const out: PrimitiveMenuGroupNode[] = [];
  for (const node of nodes) {
    if (node.kind !== "group") {
      continue;
    }
    out.push(node);
    out.push(...menuGroupNodes(node.children));
  }
  return out;
}

/** The submenu panels of a tree that are open or leaving, in document order. */
export function menuPanelNodes(
  nodes: readonly PrimitiveMenuTreeNode[],
): PrimitiveMenuPanelNode[] {
  const out: PrimitiveMenuPanelNode[] = [];
  for (const node of nodes) {
    if (node.kind === "group") {
      out.push(...menuPanelNodes(node.children));
      continue;
    }
    if (node.kind === "separator" || node.panel === undefined) {
      continue;
    }
    out.push(node.panel);
    out.push(...menuPanelNodes(node.panel.children));
  }
  return out;
}

export const menuPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveMenuOptions,
  PrimitiveMenuState,
  PrimitiveMenuApi
>({
  name: "menu",
  defaults: {
    defaultOpen: false,
    items: [],
    placement: "bottom-start",
    label: "",
    closeOnSelect: true,
    hoverDelay: 120,
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    anchor: "value",
    items: "value",
    placement: "string",
    label: "string",
    onBeforeSelect: "callback",
    onSelect: "callback",
    onOpenChange: "callback",
    contextTrigger: "callback",
    closeOnSelect: "boolean",
    focusOnOpen: "string",
    inline: "boolean",
    loop: "boolean",
    modal: "value",
    presentation: "string",
    hoverDelay: "number",
    schedule: "value",
    position: "value",
    children: "value",
  },
  controlled: ["open"],
  // Moving through the rows writes their attributes and renders nothing.
  live: ["highlighted"],
  state: (options) => {
    const open = options.open ?? options.defaultOpen === true;
    return {
      open,
      openPath: [],
      closing: [],
      checks: {},
      highlighted: undefined,
      phase: "idle",
      contextOpen: false,
      // A menu that mounts open focuses its first row.
      pendingFocus: open ? rootFocus(options) : undefined,
    };
  },
  // A host that controls `open` still gets the derived behaviour: opening asks
  // for the first row, and closing empties the chain into the exit ledger.
  sync: (options, state) => {
    const hostOpen = options.open;
    if (hostOpen === undefined || hostOpen === state.open) {
      return undefined;
    }
    if (hostOpen) {
      return { pendingFocus: rootFocus(options) };
    }
    const closing = new Set(state.closing);
    for (const path of chainPaths(state.openPath)) {
      closing.add(pathKey(path));
    }
    return {
      openPath: [],
      closing: [...closing],
      highlighted: undefined,
      contextOpen: false,
      pendingFocus: undefined,
    };
  },
  api: ({ get, set, options, emit, subscribe, whenKept }) => {
    let self: PrimitiveMenuApi;
    let hoverTimer: ScheduleHandle | undefined;
    let hoverKey: string | undefined;
    let typeaheadPrefix = "";
    let typeaheadTimer: ScheduleHandle | undefined;

    const isOpen = (): boolean => options().open ?? get().open;

    const cancelHover = (key?: string): void => {
      if (key !== undefined && hoverKey !== key) {
        return;
      }
      hoverTimer?.cancel();
      hoverTimer = undefined;
      hoverKey = undefined;
    };

    const clearTypeahead = (): void => {
      typeaheadPrefix = "";
      typeaheadTimer?.cancel();
      typeaheadTimer = undefined;
    };

    /** Remembers a typed prefix and starts its expiry on the injected clock. */
    const holdTypeahead = (prefix: string): void => {
      typeaheadPrefix = prefix;
      typeaheadTimer?.cancel();
      typeaheadTimer = resolveSchedule(options().schedule)(() => {
        typeaheadTimer = undefined;
        typeaheadPrefix = "";
      }, MENU_TYPEAHEAD_RESET_MS);
    };

    /** Whether an item's checked state belongs to the host. */
    const isControlledCheck = (item: PrimitiveMenuItem): boolean => item.checked !== undefined;

    const isCheckedAt = (key: string, item: PrimitiveMenuItem): boolean =>
      item.checked ?? get().checks[key] ?? false;

    /**
     * Replaces the open chain.
     *
     * Every panel that leaves the chain is recorded in `closing`; every panel
     * that rejoins it loses that record, which is why a re-open during an exit
     * cancels it instead of competing with it. The adapter is what notices the
     * element and reports when the exit settles.
     */
    const setOpenPath = (next: readonly string[]): void => {
      const previous = get().openPath;
      const closing = new Set(get().closing);
      for (const path of chainPaths(next)) {
        closing.delete(pathKey(path));
      }
      for (const path of chainPaths(previous)) {
        if (belongsToChain(path, next)) {
          continue;
        }
        closing.add(pathKey(path));
      }
      set({ openPath: [...next], closing: [...closing] });
    };

    const closeMenu = (reason: PrimitiveMenuCloseReason, event?: unknown): void => {
      const details = createDetails({ reason, ...(event === undefined ? {} : { event }) });
      emit("onOpenChange", false, details);
      // An inline menu has no close lifecycle of its own: the host surface
      // decides whether the close request closes anything.
      if (options().inline === true) {
        return;
      }
      // A controlled menu reports and nothing else; its open comes from the
      // host's props. An uncontrolled one honors the host's cancel.
      if (options().open !== undefined) {
        return;
      }
      if (details.canceled) {
        return;
      }
      cancelHover();
      clearTypeahead();
      setOpenPath([]);
      set({ open: false, highlighted: undefined, contextOpen: false, pendingFocus: undefined });
    };

    const openMenu = (reason?: PrimitiveMenuOpenReason, event?: unknown): void => {
      if (isOpen()) {
        return;
      }
      const details = createDetails({
        reason: reason ?? "imperative",
        ...(event === undefined ? {} : { event }),
      });
      emit("onOpenChange", true, details);
      if (options().open !== undefined) {
        return;
      }
      if (details.canceled) {
        return;
      }
      set({
        open: true,
        contextOpen: reason === "context-menu",
        pendingFocus: rootFocus(options()),
      });
    };

    const openSubmenu = (path: readonly string[], focus: boolean): void => {
      cancelHover();
      // A new panel is a new search surface: the prefix that found the parent
      // must not survive into its children.
      clearTypeahead();
      const current = get().openPath;
      const same = current.length === path.length &&
        path.every((id, index) => current[index] === id);
      if (!same) {
        setOpenPath(path);
      }
      if (focus) {
        set({ pendingFocus: { kind: "panel", key: pathKey(path) } });
      }
    };

    const closeSubmenu = (): void => {
      const current = get().openPath;
      const last = current[current.length - 1];
      if (last === undefined) {
        return;
      }
      cancelHover();
      clearTypeahead();
      setOpenPath(current.slice(0, -1));
      // Focus goes back to the row that opened the panel that just closed.
      set({ pendingFocus: { kind: "item", key: pathKey(current) } });
    };

    const toggleSubmenu = (path: readonly string[]): void => {
      const current = get().openPath;
      const openHere = current.length === path.length &&
        path.every((id, index) => current[index] === id);
      if (openHere) {
        closeSubmenu();
        return;
      }
      openSubmenu(path, true);
    };

    const scheduleSubmenuOpen = (path: readonly string[]): void => {
      const delay = Math.max(0, options().hoverDelay ?? 0);
      // Every move over the row reports a hover; the wait already running for
      // it keeps its start.
      if (hoverKey === pathKey(path)) {
        return;
      }
      cancelHover();
      if (delay === 0) {
        openSubmenu(path, false);
        return;
      }
      const key = pathKey(path);
      hoverKey = key;
      hoverTimer = resolveSchedule(options().schedule)(() => {
        hoverTimer = undefined;
        hoverKey = undefined;
        openSubmenu(path, false);
      }, delayOf(delay));
    };

    const select = (match: ItemMatch): void => {
      const kind = kindOf(match.item);
      const key = pathKey([...match.panelPath, match.item.id]);
      // The host can refuse the choice before anything happens: the item
      // keeps its state and the menu stays open.
      const details = createDetails({ reason: "select" });
      emit("onBeforeSelect", match.item.id, details);
      if (details.canceled) {
        return;
      }
      if (kind === "checkbox") {
        // A controlled item only reports: the host's value stays until (and
        // unless) the host writes a new one back.
        if (!isControlledCheck(match.item)) {
          const next = !isCheckedAt(key, match.item);
          set({ checks: { ...get().checks, [key]: next } });
        }
      } else if (kind === "radio") {
        const checks: Record<string, boolean> = { ...get().checks };
        for (const sibling of match.siblings) {
          if (kindOf(sibling) !== "radio" || isControlledCheck(sibling)) {
            continue;
          }
          checks[pathKey([...match.panelPath, sibling.id])] = sibling.id === match.item.id;
        }
        set({ checks });
      }
      emit("onSelect", match.item.id);
      const closes = match.item.closeOnSelect ?? (kind === "item" && options().closeOnSelect !== false);
      if (closes) {
        closeMenu("select");
      }
    };

    const activateItem = (key: string): void => {
      const path = pathSegments(key);
      const match = findMenuItem(options().items ?? [], path);
      if (match === undefined || match.item.disabled === true) {
        return;
      }
      if (kindOf(match.item) === "submenu") {
        toggleSubmenu(path);
        return;
      }
      select(match);
    };

    /**
     * Closes the submenus a row moved away from: every open panel that is not
     * the row's own panel, one of its ancestors, or the row's own submenu.
     */
    const closeAwayFrom = (path: readonly string[]): void => {
      const current = get().openPath;
      if (belongsToChain(path, current)) {
        return;
      }
      const panelPath = path.slice(0, -1);
      let keep = 0;
      while (keep < current.length && current[keep] === panelPath[keep]) {
        keep += 1;
      }
      if (keep < current.length) {
        setOpenPath(current.slice(0, keep));
      }
    };

    const hoverItem = (key: string): void => {
      const path = pathSegments(key);
      const match = findMenuItem(options().items ?? [], path);
      if (match === undefined) {
        return;
      }
      const kind = kindOf(match.item);
      closeAwayFrom(path);
      if (match.item.disabled === true) {
        cancelHover();
        return;
      }
      if (kind === "submenu") {
        const openHere = get().openPath.length === path.length &&
          path.every((id, index) => get().openPath[index] === id);
        if (!openHere) {
          scheduleSubmenuOpen(path);
        }
        return;
      }
      cancelHover();
    };

    const typeahead = (input: PrimitiveMenuKeydownInput): number | undefined => {
      const entries = input.entries;
      if (entries === undefined || entries.length === 0) {
        return undefined;
      }
      const character = input.key.toLowerCase();
      const extended = typeaheadPrefix + character;
      // Extend the prefix only while an entry can still match it. Disabled rows
      // count: they take focus, so a person can find them. Otherwise this
      // keystroke starts a new search, the "press the letter again to cycle" fallback.
      const prefix = entries.some(
        (entry) => entry.label.toLowerCase().startsWith(extended),
      )
        ? extended
        : character;
      holdTypeahead(prefix);
      const start = input.active ?? -1;
      for (let step = 1; step <= entries.length; step += 1) {
        const index = (start + step + entries.length) % entries.length;
        const entry = entries[index];
        if (entry === undefined) {
          continue;
        }
        if (entry.label.toLowerCase().startsWith(prefix)) {
          return index;
        }
      }
      return undefined;
    };

    const apiObject: PrimitiveMenuApi = {
      open: openMenu,
      close(reason?: PrimitiveMenuCloseReason, event?: unknown): void {
        if (!isOpen()) {
          return;
        }
        closeMenu(reason ?? "imperative", event);
      },
      toggle(event?: unknown): void {
        if (isOpen()) {
          closeMenu("imperative", event);
          return;
        }
        openMenu(undefined, event);
      },
      isOpen,
      openPath(): readonly string[] {
        return get().openPath;
      },
      isChecked(id: string): boolean {
        const match = findMenuItem(options().items ?? [], pathSegments(id));
        if (match === undefined) {
          return false;
        }
        return isCheckedAt(id, match.item);
      },
      closeSubmenus(): void {
        setOpenPath([]);
      },
      closeSubmenu,
      nodes(): readonly PrimitiveMenuTreeNode[] {
        return menuNodes(get(), options());
      },
      setPhase(phase: PrimitiveMenuPhase): void {
        set({ phase });
      },
      setHighlighted(key: string | undefined): void {
        if (key !== undefined) {
          // Moving to another row of a panel closes the submenu it had open.
          closeAwayFrom(pathSegments(key));
        }
        if (get().highlighted === key) {
          return;
        }
        set({ highlighted: key });
      },
      endSubmenuExit(key: string): void {
        const current = get().closing;
        if (!current.includes(key)) {
          return;
        }
        set({ closing: current.filter((entry) => entry !== key) });
      },
      clearPendingFocus(target: PrimitiveMenuFocusTarget): void {
        const pending = get().pendingFocus;
        if (pending === undefined || pending.kind !== target.kind || pending.key !== target.key) {
          return;
        }
        set({ pendingFocus: undefined });
      },
      activateItem,
      selectItem(key: string): void {
        const match = findMenuItem(options().items ?? [], pathSegments(key));
        if (match === undefined || match.item.disabled === true) {
          return;
        }
        if (kindOf(match.item) === "submenu") {
          toggleSubmenu(pathSegments(key));
          return;
        }
        select(match);
      },
      hoverItem,
      cancelHover,
      keydown(input: PrimitiveMenuKeydownInput): PrimitiveMenuKeyAction | undefined {
        const key = input.key;
        // Navigation keys break a typeahead run: the user is moving by position,
        // not typing a prefix.
        if (
          key === "ArrowUp" ||
          key === "ArrowDown" ||
          key === "ArrowLeft" ||
          key === "ArrowRight" ||
          key === "Home" ||
          key === "End"
        ) {
          clearTypeahead();
        }
        const path = input.item === undefined ? undefined : pathSegments(input.item);
        if (key === "ArrowRight") {
          if (path === undefined || input.item === undefined) {
            return undefined;
          }
          const match = findMenuItem(options().items ?? [], path);
          if (match === undefined || kindOf(match.item) !== "submenu" || match.item.disabled === true) {
            return undefined;
          }
          openSubmenu(path, true);
          return { type: "open-submenu", path };
        }
        if (key === "ArrowLeft") {
          if (input.isRoot) {
            return undefined;
          }
          closeSubmenu();
          return { type: "close-submenu" };
        }
        if (key === "Enter" || key === " " || key === "Spacebar") {
          if (input.item === undefined) {
            return undefined;
          }
          activateItem(input.item);
          return { type: "activate", path: path ?? [] };
        }
        if (key === "Tab") {
          // Closing before the browser moves focus is the point: the key is left
          // unclaimed, so focus goes wherever Tab normally goes.
          if (isOpen()) {
            closeMenu("tab");
          }
          return { type: "close", reason: "tab" };
        }
        if (key.length === 1) {
          const index = typeahead(input);
          if (index !== undefined) {
            return { type: "focus-entry", index };
          }
        }
        return undefined;
      },
      cancel(): void {
        cancelHover();
        clearTypeahead();
      },
    };
    // The context area answers to no element of the menu's own: a plain menu
    // renders nothing while closed, so this binding belongs to the instance.
    whenKept(() => bindMenuContextSurface({ api: self, get, options, subscribe }));
    self = apiObject;
    return apiObject;
  },
  slots: (state, options) => {
    const tree = menuNodes(state, options);
    const commands = menuCommandNodes(tree);
    const separators = menuSeparatorNodes(tree);
    const groups = menuGroupNodes(tree);
    const panels = menuPanelNodes(tree);

    const commandAt = (address: { readonly index?: number }): PrimitiveMenuCommandNode | undefined =>
      address.index === undefined ? undefined : commands[address.index];

    const hasIcon = (item: PrimitiveMenuItem): boolean =>
      item.hasIcon === true || (item.icon !== undefined && item.icon.length > 0);

    /** Whether any row of one panel has an icon. A submenu's rows are its own panel's. */
    const anyIcon = (items: readonly PrimitiveMenuItem[]): boolean =>
      items.some(
        (item) =>
          hasIcon(item) ||
          (item.kind === "group" && item.children !== undefined && anyIcon(item.children)),
      );

    const commandAttrs = (node: PrimitiveMenuCommandNode): Record<string, AttrValue> => {
      const submenu = node.kind === "submenu";
      const role =
        node.kind === "checkbox"
          ? "menuitemcheckbox"
          : node.kind === "radio"
            ? "menuitemradio"
            : "menuitem";
      return {
        role,
        // The kind decides the data-slot: a plain row is menu-item, a checked
        // one is menu-checkbox-item or menu-radio-item.
        "data-slot":
          node.kind === "checkbox"
            ? "menu-checkbox-item"
            : node.kind === "radio"
              ? "menu-radio-item"
              : "menu-item",
        "data-kind": node.kind,
        "data-menu-key": node.key,
        // The item is the part a host may want to own. The panel is the
        // component's root and keeps no marker; a submenu panel keeps the
        // data-menu-panel hook the stylesheet and the positioner already read.
        "data-part": "item",
        "data-value": node.item.id,
        "data-has-icon": hasIcon(node.item) ? "" : undefined,
        "aria-label": node.item.label === "" ? node.item.name : undefined,
        "aria-disabled": ariaTrue(node.disabled),
        "aria-checked": node.checked === undefined ? undefined : ariaFlag(node.checked),
        // The presence form of the same checked state, for attribute selectors.
        "data-checked": attrFlag(node.checked === true),
        "data-state": node.disabled ? "disabled" : submenu && node.expanded ? "open" : "closed",
        "data-disabled": attrFlag(node.disabled),
        "aria-haspopup": submenu ? "menu" : undefined,
        "aria-expanded": submenu ? ariaFlag(node.expanded) : undefined,
        "aria-keyshortcuts": keyShortcutsOf(node.item.shortcut),
        "data-agent-confirm": node.item.confirm,
      };
    };

    const commandState = (
      node: PrimitiveMenuCommandNode,
      current: PrimitiveMenuState,
    ): Record<string, unknown> => ({
      kind: node.kind,
      item: node.item,
      index: node.index,
      depth: node.depth,
      key: node.key,
      disabled: node.disabled,
      checked: node.checked,
      expanded: node.expanded,
      highlighted: current.highlighted === node.key,
    });

    /** The panel's own attributes, shared by the root and every submenu. */
    const panelAttrs = (panel: {
      readonly key: string;
      readonly label: string;
      readonly depth: number;
      readonly exiting: boolean;
    }): Record<string, AttrValue> => ({
      role: "menu",
      "aria-label": panel.label === "" ? undefined : panel.label,
      "data-state": panel.exiting ? "closed" : "open",
      "data-ending-style": attrFlag(panel.exiting),
      inert: attrFlag(panel.exiting),
      "data-slot": "menu-content",
      "data-presentation": options.presentation === "sheet" ? "sheet" : undefined,
      "data-menu-panel": panel.key,
      "data-depth": String(panel.depth),
      tabindex: -1,
    });

    return {
      root: {
        tag: "div",
        role: "menu",
        portal: options.inline !== true,
        state: () => {
          const open = state.open;
          const painted = open || state.phase === "exiting";
          return {
            open,
            phase: state.phase,
            state: open ? "open" : "closed",
            contextOpen: state.contextOpen,
            showing: painted || state.closing.length > 0,
          };
        },
        attrs: (): Record<string, AttrValue> => {
          const open = state.open;
          const current = state.phase;
          // The closing panel keeps its rows while it fades; the exit attributes
          // are what the stylesheets animate it with, and `inert` keeps
          // the dismissed panel out of the keyboard order.
          const painted = open || current === "exiting";
          return {
            role: "menu",
            "data-slot": "menu-content",
            "data-presentation": options.presentation === "sheet" ? "sheet" : undefined,
            "data-has-icons": anyIcon(options.items ?? []) ? "" : undefined,
            "aria-label": (options.label ?? "") === "" ? undefined : options.label,
            "data-state": open ? "open" : "closed",
            "data-starting-style": attrFlag(current === "entering"),
            "data-ending-style": attrFlag(current === "exiting"),
            inert: attrFlag(current === "exiting"),
            tabindex: -1,
            hidden: painted ? undefined : true,
          };
        },
        bind: bindMenuRootPanel,
      },
      item: {
        tag: "div",
        when: (_current, _options, address) => commandAt(address) !== undefined,
        state: (current, _options, address) => {
          const node = commandAt(address);
          return node === undefined ? {} : commandState(node, current);
        },
        attrs: (_current, _options, address) => {
          const node = commandAt(address);
          return node === undefined ? {} : commandAttrs(node);
        },
        // The stylesheet's hook for "the keyboard is on this row".
        live: (current, _options, address) => ({
          "data-highlighted": attrFlag(
            current.highlighted !== undefined && current.highlighted === commandAt(address)?.key,
          ),
        }),
        bind: bindMenuItem,
        on: (_current, _options, ctx, address) => {
          const node = commandAt(address);
          if (node === undefined) {
            return {};
          }
          return {
            click: (event) => {
              // An adapter may delegate events, so the row is found from the target.
              const target = event.target;
              const row = target instanceof Element ? target.closest(MENU_ITEM_SELECTOR) : null;
              // A framework may bubble a submenu's click to the row the submenu
              // was rendered under, which did not receive it.
              const key = row?.getAttribute("data-menu-key") ?? node.key;
              if (key !== node.key) return;
              if (node.disabled || row === null || !isLinkRow(row)) event.preventDefault();
              ctx.api.activateItem(node.key);
            },
            pointerleave: () => {
              ctx.api.cancelHover(node.key);
            },
          };
        },
      },
      indicator: {
        tag: "span",
        when: (_current, _options, address) => {
          const node = commandAt(address);
          return node !== undefined && (node.kind === "checkbox" || node.kind === "radio");
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const node = commandAt(address);
          const checked = node?.checked === true;
          return {
            "aria-hidden": "true",
            "data-part": "indicator",
            "data-slot": "menu-item-indicator",
            "data-checked": attrFlag(checked),
            "data-unchecked": attrFlag(!checked),
          };
        },
      },
      icon: {
        tag: "span",
        when: (_current, _options, address) => {
          const node = commandAt(address);
          return node !== undefined && hasIcon(node.item);
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          // An icon's own text, an SVG title or an emoji, is not the item's name.
          "aria-hidden": "true",
          "data-part": "icon",
          "data-slot": "menu-item-icon",
          "data-mirror": commandAt(address)?.item.mirror === true ? "" : undefined,
        }),
      },
      label: {
        tag: "span",
        when: (_current, _options, address) =>
          address.index !== undefined && groups[address.index] !== undefined,
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "label",
          "data-slot": "menu-group-label",
          "aria-hidden": "true",
        }),
      },
      shortcut: {
        tag: "span",
        when: (_current, _options, address) => {
          const node = commandAt(address);
          return node !== undefined && (node.item.shortcut ?? "") !== "";
        },
        attrs: (): Record<string, AttrValue> => ({
          // The item announces its keys through aria-keyshortcuts; the hint is
          // drawn, not read, so it stays out of the item's name.
          "aria-hidden": "true",
          "data-menu-shortcut": "",
          "data-slot": "menu-shortcut",
        }),
      },
      arrow: {
        tag: "span",
        when: (_current, _options, address) => commandAt(address)?.kind === "submenu",
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-menu-arrow": "",
          "data-part": "arrow",
          "data-slot": "menu-arrow",
        }),
      },
      separator: {
        tag: "div",
        role: "separator",
        when: (_current, _options, address) =>
          address.index !== undefined && separators[address.index] !== undefined,
        attrs: (): Record<string, AttrValue> => ({
          role: "separator",
          "data-slot": "menu-separator",
          "data-menu-separator": "",
        }),
      },
      group: {
        tag: "div",
        role: "group",
        when: (_current, _options, address) =>
          address.index !== undefined && groups[address.index] !== undefined,
        state: (_current, _options, address) => {
          const node = address.index === undefined ? undefined : groups[address.index];
          return node === undefined ? {} : { item: node.item, key: node.key };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const node = address.index === undefined ? undefined : groups[address.index];
          return {
            role: "group",
            // The group is named by the label the host supplied; the visible
            // label element repeats it for the eye, so it is hidden from the
            // accessibility tree to avoid announcing the name twice.
            "aria-label": node?.item.label,
            "data-slot": "menu-group",
            "data-menu-group": "",
          };
        },
      },
      submenu: {
        tag: "div",
        role: "menu",
        portal: true,
        when: (_current, _options, address) =>
          address.index !== undefined && panels[address.index] !== undefined,
        state: (_current, _options, address) => {
          const panel = address.index === undefined ? undefined : panels[address.index];
          return panel === undefined
            ? {}
            : {
                key: panel.key,
                depth: panel.depth,
                exiting: panel.exiting,
                state: panel.exiting ? "closed" : "open",
              };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const panel = address.index === undefined ? undefined : panels[address.index];
          if (panel === undefined) {
            return {};
          }
          return panelAttrs(panel);
        },
        bind: bindMenuSubmenuPanel,
      },
    } satisfies Record<string, SlotDefinition<PrimitiveMenuOptions, PrimitiveMenuState, PrimitiveMenuApi>>;
  },
  agent: {
    slot: ["root", "trigger", "submenu"],
    actions: {
      open: {},
      close: {},
      toggle: {},
      activateItem: { args: { key: "string" }, confirm: ([key], api) => confirmOfKey(api, key) },
      selectItem: { args: { key: "string" }, confirm: ([key], api) => confirmOfKey(api, key) },
    },
  },
});

/** The confirmation an item asks of an agent, by its key or its id. */
function confirmOfKey(api: PrimitiveMenuApi, key: unknown): string | undefined {
  const visit = (nodes: readonly PrimitiveMenuTreeNode[]): string | undefined => {
    for (const node of nodes) {
      if (node.kind !== "separator" && node.kind !== "group" && (node.key === key || node.item.id === key)) {
        return node.item.confirm;
      }
      const children =
        node.kind === "group" ? node.children : node.kind === "separator" ? undefined : node.panel?.children;
      const found = children === undefined ? undefined : visit(children);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };
  return visit(api.nodes());
}

/** A shortcut hint as `aria-keyshortcuts` spells it: "Ctrl+D" is "Control+D",
 * "backspace" is "Backspace", and "mod" is Meta on Apple platforms and Control
 * elsewhere. */
function keyShortcutsOf(shortcut: string | undefined): string | undefined {
  if (shortcut === undefined || shortcut.trim() === "") {
    return undefined;
  }
  const names: Record<string, string> = {
    mod: isApplePlatform() ? "Meta" : "Control",
    ctrl: "Control",
    control: "Control",
    cmd: "Meta",
    command: "Meta",
    meta: "Meta",
    "⌘": "Meta",
    alt: "Alt",
    option: "Alt",
    "⌥": "Alt",
    shift: "Shift",
    "⇧": "Shift",
    del: "Delete",
    esc: "Escape",
    enter: "Enter",
    "↵": "Enter",
    space: "Space",
    up: "ArrowUp",
    down: "ArrowDown",
    left: "ArrowLeft",
    right: "ArrowRight",
    arrowup: "ArrowUp",
    arrowdown: "ArrowDown",
    arrowleft: "ArrowLeft",
    arrowright: "ArrowRight",
    pageup: "PageUp",
    pagedown: "PageDown",
  };
  return shortcut
    .trim()
    .split("+")
    .map((key) => {
      const trimmed = key.trim();
      return names[trimmed.toLowerCase()] ?? trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    })
    .join("+");
}
