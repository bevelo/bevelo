// A menu: a panel of commands anchored to a trigger the host owns.
//
// Three shapes share this file because they are one behaviour with a flag, not
// three components: the panel itself (role=menu, portalled, positioned by the
// engine), the submenus inside it (separate panels opened to the right, by
// hover intent or by keys) and the checkbox/radio items (menuitems whose
// aria-checked is the command's state). A host that only wants commands uses
// kind "item" and never sees the rest.
//
// Decisions worth naming:
//
// - The host owns the trigger, as it does for popover. The panel is the menu;
//   api.open()/close()/toggle() are what a click handler calls. "anchor" is
//   read again on every reposition, so a moving trigger stays correct.
// - The panel is a portal, and so is every submenu panel. A submenu positioned
//   inside the parent panel would inherit the parent's transform, and viewport
//   coordinates from the positioning engine would then mean the wrong thing:
//   the engine's fixed-coordinate contract only holds for a panel that is a
//   sibling of the panel root, which is exactly what a layer-root portal is.
//   The description still nests the panel under its trigger so removing the
//   trigger removes the panel; only the DOM is flat.
// - One roving engine per panel, from ../engines/roving. Exactly one item per
//   panel carries tabindex=0, arrows move, Home/End jump, disabled items are
//   skipped. What the engine cannot know — Right opens a submenu, Left closes
//   it, Enter/Space activate, multi-character typeahead, Escape closes the
//   current level — is one keydown handler per panel beside it.
// - Escape is not handled by that keydown handler. Every open panel is a layer
//   through bindDismissals, so Escape closes the topmost level and nothing
//   else: two open panels cannot both close from one press.
// - Submenu panels open on hover only through the injected "schedule" prop,
//   like tooltip and hover-card, so a host (or a test) owns the clock. Opening
//   by key or by click focuses the first enabled item; opening by hover does
//   not, because the pointer has not asked to be moved.
// - Typeahead accumulates a prefix, not a keystroke: "ab" jumps to "About"
//   instead of treating the "b" as a fresh search. A prefix that stops matching
//   restarts from the last character (the usual "type the same letter again to
//   cycle" fallback), the buffer expires on the same injected "schedule" prop
//   after 500ms, and any navigation key clears it. The buffer is also cleared
//   whenever the open panel changes, so a submenu search does not inherit the
//   parent's prefix.
// - Checkbox and radio items keep their checked state in this component only
//   while the host does not pass "checked" on them: a menu command that reported
//   onSelect but never changed aria-checked would be a lie to a screen reader. A
//   host-supplied "checked" is the controlled form and wins outright — activating
//   the item reports onSelect and writes nothing — so a controlled list is
//   untouched by the internal copy, radio siblings included.
// - Tab closes the panel and is not claimed: leaving a menu with Tab is the APG
//   behaviour, and an overlay that prevented it would trap focus. Shift+Tab takes
//   the same path.
// - A submenu panel leaves the open chain the moment it closes, but not the
//   document: it keeps its node, marked closed and ending, until its own
//   animations settle. That is the deferred-removal contract the root panel gets
//   from the platform's presence helper, done per panel because a submenu panel
//   is only mounted while it is open and so has no element to bind one to. The
//   wait is cancelled by a re-open, and closing an ancestor takes every panel
//   under it: a chain that leaves never leaves one panel fading on its own, and
//   the chain the view opens from is always the whole truth.
// - A context menu's trigger is an area, not a button, so the host has to compose
//   it: it passes the element as `contextTrigger` and this component writes the
//   reference's `menu-context-trigger` part hook and the open state onto it,
//   binds the three gestures (right-click, long press, Shift+F10) and anchors the
//   panel at the pointer. The element is the host's, so every attribute written to
//   it is remembered and restored.
// - Ids are joined with "/" to name panels and items, so an id must not contain
//   a slash. A pathological id would only make two paths collide in the key
//   map; it would not corrupt the tree.
//
// It composes with menubar rather than replacing it: a menubar is a bar of
// triggers (one tab stop, no popup), and this is the popup each trigger opens.
//
// @stable — follows semver.

import { PANEL_SLOT, defineComponent, panelSlot, prop } from "../component";
import type { Slots } from "../component";
import { PLACEMENTS, positionElement } from "../engines/positioning";
import type { Placement, PositionBinding } from "../engines/positioning";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus } from "../engines/roving";
import {
  activeElement,
  bindDismissals,
  bindLayerPresence,
  ENDING_STYLE_ATTRIBUTE,
  layerRoot,
  STARTING_STYLE_ATTRIBUTE,
  whenSettled,
} from "../platform";
import type { LayerPhase, LayerPresence } from "../platform";
import type { Child, Description } from "../render";
import type { Cleanup } from "../signal";
import { scheduleWithTimeout } from "./tooltip";
import type { Schedule, ScheduleHandle } from "./tooltip";

/** What an entry in the menu is. */
export type MenuItemKind = "item" | "separator" | "group" | "submenu" | "checkbox" | "radio";

/** One entry of a menu. */
export interface MenuItem {
  /** Reported through onSelect and used to build the item's path key. */
  readonly id: string;
  /** Visible text; also the submenu panel's accessible name. */
  readonly label: string;
  /** Defaults to "item". */
  readonly kind?: MenuItemKind;
  /** A disabled item is visible and announced but cannot be activated. */
  readonly disabled?: boolean;
  /** Shortcut hint rendered after the label; keyboard handling is the host's. */
  readonly shortcut?: string;
  /** The state of a checkbox or radio item. Omitted means unchecked. */
  readonly checked?: boolean;
  /** Content rendered before the label; composition by description. */
  readonly icon?: readonly Child[];
  /** Children of a group (more items) or a submenu (the submenu's items). */
  readonly children?: readonly MenuItem[];
}

export type MenuStates = "closed" | "open";

/** The one surface besides the host's own call that can ask for an open. Kept
 * unexported because it is a literal the prop signature spells out: adapters
 * widen the second argument only when they report one. */
type MenuOpenReason = "context-menu";

/** Why the panel closed; the machine does not act on it, the host can. */
export type MenuCloseReason =
  | "select"
  | "escape-key"
  | "outside-press"
  | "programmatic"
  /** Focus left the menu with Tab. */
  | "tab";

export interface MenuEvents {
  /** `reason` names the surface that asked, when it was not the host. */
  open: { reason?: MenuOpenReason } | undefined;
  close: { reason: MenuCloseReason };
  toggle: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { open: boolean };
}

type NoContext = Record<never, never>;

/** The items a panel's roving engine walks, in document order. */
const ITEM_SELECTOR = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';

/** Submenus open beside their trigger, never above or below it. */
const SUBMENU_PLACEMENT: Placement = "right-start";

/** How long a typed typeahead prefix stays current. */
const TYPEAHEAD_RESET_MS = 500;

/** The runtime key of the root panel; submenu keys are prefixed so an item
 * called "root" cannot collide with it. */
const ROOT_KEY = "root:";
const SUB_PREFIX = "sub:";

/** How long a finger must rest on a context area before that counts as asking
 * for the menu, in milliseconds. The reference's hold, so the same press feels
 * the same. */
const LONG_PRESS_DELAY = 500;

/** How far a finger may drift during that rest, in pixels. Past this the gesture
 * is a scroll, not a long press. */
const LONG_PRESS_SLOP = 8;

/** The attribute that marks the anchor element a pointer open synthesizes. */
const POINT_ANCHOR_ATTRIBUTE = "data-menu-point-anchor";

function kindOf(item: MenuItem): MenuItemKind {
  return item.kind ?? "item";
}

function pathKey(path: readonly string[]): string {
  return path.join("/");
}

function runtimeKeyFor(path: readonly string[]): string {
  return SUB_PREFIX + pathKey(path);
}

function isItemDisabled(element: Element): boolean {
  return element.getAttribute("aria-disabled") === "true";
}

/** Fixed positioning is the engine's contract; the caller's stylesheet owns
 * everything else. Written once per element, never by a patch. */
function prepareFloating(element: HTMLElement): void {
  element.style.position = "fixed";
  element.style.left = "0";
  element.style.top = "0";
}

/** One open panel and the resources it borrowed. */
interface PanelRuntime {
  readonly element: HTMLElement;
  readonly engine: RovingFocus;
  releaseDismissals: () => void;
  binding?: PositionBinding | undefined;
  bindingAnchor?: Element | undefined;
  bindingPlacement?: Placement | undefined;
}

/** What a panel should look like this flush. */
interface PanelTarget {
  readonly element: HTMLElement;
  readonly anchor: Element | undefined;
  readonly placement: Placement;
  readonly root: boolean;
}

export const menu = defineComponent({
  name: "menu",
  props: {
    /** The host's value. A present value makes the panel controlled. */
    open: prop.data<boolean>(),
    /** What is open when the host does not control it. */
    defaultOpen: prop.boolean(false),
    /** The anchor element; read again on every reposition. */
    anchor: prop.fn<() => Element | undefined>(),
    /** Commands, separators, groups and submenus. */
    items: prop.list<MenuItem>([]),
    /** Preferred side for the root panel; flips when there is no room. */
    placement: prop.choice(PLACEMENTS, "bottom-start"),
    /** Accessible name of the root panel. */
    label: prop.text(""),
    /** Reports an activated item by id, before the panel closes. */
    onSelect: prop.fn<(id: string) => void>(),
    /** Reported whenever the open value changes.
     *
     * A second argument names the surface that asked, and is present only when
     * there is one to name: a context area reports `"context-menu"` for the open
     * it caused. Every other report keeps the one-argument form adapters already
     * handle, because every other open has exactly one cause (the host called the
     * api) and the closes are already classified by `onSelect` and the close
     * reasons. */
    onOpenChange: prop.fn<(open: boolean, reason?: MenuOpenReason) => void>(),
    /**
     * A host-composed area that opens the menu at the pointer.
     *
     * The element is the host's (a list, a canvas, a document body); this
     * component writes the reference's `menu-context-trigger` part hook and its
     * `data-state` onto it, and binds what a context menu must answer: a
     * right-click, a long press on touch, and Shift+F10 or the context-menu key.
     * A second right-click in the area moves the open panel there instead of
     * closing it.
     *
     * Give the area a tab stop. Shift+F10 and the context-menu key are delivered
     * to whatever has focus, so an area no keyboard user can reach cannot open
     * the menu from the keyboard. An omitted getter means the host opens the menu
     * itself, as before.
     */
    contextTrigger: prop.fn<() => HTMLElement | undefined>(),
    /** Whether activating an item closes the panel. */
    closeOnSelect: prop.boolean(true),
    /** How long a hover waits before a submenu opens, in milliseconds. */
    hoverDelay: prop.number(120),
    /** The clock hover intent, the typeahead expiry and the context area's long
     * press run on. Defaults to setTimeout. */
    schedule: prop.fn<Schedule>(),
  },
  setup({ props, scope, signal, machine }) {
    const slots: Slots = {};
    // The root panel's entry/exit phase, rendered by the view so a patch during
    // the exit cannot drop data-ending-style or restore `hidden` early.
    const phase = signal<LayerPhase>("idle");
    /** Reports an open change. The reason rides along only when there is one, so
     * every report an adapter already listens to keeps its one-argument shape. */
    const report = (open: boolean, reason?: MenuOpenReason): void => {
      const callback = props.peek().onOpenChange;
      if (!callback) {
        return;
      }
      if (reason === undefined) {
        callback(open);
      } else {
        callback(open, reason);
      }
    };

    const m = machine<MenuStates, NoContext, MenuEvents>({
      initial: props.peek().defaultOpen ? "open" : "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            open: {
              to: "open",
              effect: (_context, event) => report(true, event?.reason),
            },
            toggle: {
              to: "open",
              effect: () => report(true),
            },
            set: {
              guard: (_context, event) => event.open,
              to: "open",
            },
          },
        },
        open: {
          on: {
            // Closing by any route empties the chain: the submenus belong to the
            // panel, and a host that closes the menu through `open` or `toggle`
            // must not find one of them still marked open when it reopens.
            close: {
              to: "closed",
              effect: () => {
                setOpenPath([]);
                report(false);
              },
            },
            toggle: {
              to: "closed",
              effect: () => {
                setOpenPath([]);
                report(false);
              },
            },
            set: {
              guard: (_context, event) => !event.open,
              to: "closed",
              effect: () => setOpenPath([]),
            },
          },
        },
      },
    });

    // The open chain of submenus, shallowest first. Its length is the depth of
    // the open panel and every prefix names a panel that must be open too.
    const openPath = signal<readonly string[]>([]);
    // The submenu panels on their way out, by panel key. A panel leaves the chain
    // when it closes, but its node stays in the tree for the exit the stylesheet
    // animates, and this set is what the view reads to keep rendering it. The
    // waits live beside it because they are resources, not state: a re-open
    // cancels one rather than rendering anything from it.
    const closing = signal<ReadonlySet<string>>(new Set<string>());
    const closingWaits = new Map<string, Cleanup>();
    // Checked state this component owns. Keyed by item path, so two menus with
    // an item called "bold" do not share one checkbox.
    const checks = signal<Record<string, boolean>>({});
    // The item the keyboard is on, by path key. Focus is the truth here: the
    // roving engine moves DOM focus to items and nothing else does, so a
    // focusin on an item is exactly "this row is highlighted". It is the
    // reference's data-highlighted, written beside the roving tab stop the
    // engine already owns.
    //
    // The attribute is owned by the focus handlers rather than by a signal:
    // writing a signal from a focus event during the open flush would schedule
    // a second render in the middle of the reconcile pass that is moving focus,
    // and the patch would then replace the panel the pass had just positioned.
    // Plain variables keep the render free of that subscription; the view only
    // uses them to restore the attribute when a panel is rebuilt.
    let highlightedKey: string | undefined;
    let highlightedNode: HTMLElement | undefined;

    let pendingTimer: ScheduleHandle | undefined;
    let pendingPath: string | undefined;
    let pendingFocus: string | undefined;
    // The typeahead prefix and its expiry. One buffer for the menu: moving to
    // another panel (or closing) clears it, so a submenu search never inherits
    // the prefix that opened its parent.
    let typeaheadPrefix = "";
    let typeaheadTimer: ScheduleHandle | undefined;

    scope.effect(() => {
      const p = props();
      if (p.open !== undefined) {
        m.send("set", { open: p.open });
      }
    });

    const isOpen = (): boolean => {
      const machineOpen = m.state() === "open";
      const p = props();
      return p.open ?? machineOpen;
    };

    const resolveAnchor = (): Element | undefined => props.peek().anchor?.();

    const cancelPendingOpen = (): void => {
      pendingTimer?.cancel();
      pendingTimer = undefined;
      pendingPath = undefined;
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
      const schedule = props.peek().schedule ?? scheduleWithTimeout;
      typeaheadTimer = schedule(() => {
        typeaheadTimer = undefined;
        typeaheadPrefix = "";
      }, TYPEAHEAD_RESET_MS);
    };

    /** Writes the highlight onto the DOM, the way the roving engine writes
     * tabindex: the attribute is state the engine owns, not the view. */
    const highlightItem = (item: HTMLElement | undefined): void => {
      if (highlightedNode === item) {
        return;
      }
      highlightedNode?.removeAttribute("data-highlighted");
      highlightedNode = item;
      highlightedKey = item?.getAttribute("data-menu-key") ?? undefined;
      item?.setAttribute("data-highlighted", "");
    };

    /** The item a focus event landed on, if it is a real (enabled) menu item. */
    const onPanelFocusIn = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const item = target.closest<HTMLElement>("[data-menu-key]");
      if (item === null || isItemDisabled(item)) {
        return;
      }
      highlightItem(item);
    };

    /** Focus leaving the panel it started in clears the row: nothing is
     * highlighted while the keyboard is elsewhere. */
    const onPanelFocusOut = (event: Event): void => {
      const panel = event.currentTarget;
      const next = (event as FocusEvent).relatedTarget;
      if (!(panel instanceof Element)) {
        return;
      }
      if (next instanceof Node && panel.contains(next)) {
        return;
      }
      highlightItem(undefined);
    };

    const isSubmenuOpen = (path: readonly string[]): boolean => {
      const current = openPath();
      if (path.length === 0 || current.length < path.length) {
        return false;
      }
      return path.every((id, index) => current[index] === id);
    };

    /** Whether the item's checked state is the host's: a `checked` prop is the
     * controlled form, so the internal copy must never override it. */
    const isControlledCheck = (item: MenuItem): boolean => item.checked !== undefined;

    const isChecked = (key: string, item: MenuItem): boolean =>
      item.checked ?? checks()[key] ?? false;

    // ---------------------------------------------------------------------
    // The DOM side.
    // ---------------------------------------------------------------------
    let rootPanel: HTMLElement | undefined;

    // The host's context area, when it named one: the element, the attributes
    // this component wrote onto it (with the values it found), and the release
    // that removes the listeners and restores them.
    let surface: HTMLElement | undefined;
    let surfaceWritten: Map<string, string | null> | undefined;
    let surfaceRelease: Cleanup | undefined;
    // What an open panel is anchored to while the context area opened it: the
    // focused node for a keyboard request, a synthesized point marker otherwise.
    let contextAnchor: Element | undefined;
    // The long press in progress: where the finger landed and its pending clock.
    let pressTimer: ScheduleHandle | undefined;
    let pressOrigin: { x: number; y: number } | undefined;

    /**
     * The root panel's listeners, created once.
     *
     * render.ts rebinds a listener only when the function identity changes, and a
     * keydown listener that is removed and re-added after every patch lands
     * *after* the roving engine's own keydown listener on the same element. That
     * engine calls preventDefault for an arrow, and this handler skips a defaulted
     * event — so a rebind per render would silently stop arrow keys from clearing
     * the typeahead prefix. Stable identities keep the original order.
     */
    const panelHandlers = {
      keydown: (event: Event): void => {
        if (rootPanel) {
          onPanelKeyDown(event, rootPanel, ROOT_KEY, true);
        }
      },
      focusin: onPanelFocusIn,
      focusout: onPanelFocusOut,
    };
    const itemRefs = new Map<string, HTMLElement>();
    const panelRefs = new Map<string, HTMLElement>();
    const runtimes = new Map<string, PanelRuntime>();

    // ---------------------------------------------------------------------
    // Resolving an item from its path: keydown handlers only have an element.
    // ---------------------------------------------------------------------
    interface ItemMatch {
      readonly item: MenuItem;
      readonly siblings: readonly MenuItem[];
      readonly panelPath: readonly string[];
    }

    const findInList = (
      list: readonly MenuItem[],
      id: string,
    ): { item: MenuItem; siblings: readonly MenuItem[] } | undefined => {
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
        if (nested) {
          return nested;
        }
      }
      return undefined;
    };

    const findItem = (path: readonly string[]): ItemMatch | undefined => {
      if (path.length === 0) {
        return undefined;
      }
      let list = props.peek().items;
      for (let index = 0; index < path.length - 1; index += 1) {
        const segment = path[index];
        if (segment === undefined) {
          return undefined;
        }
        const hit = findInList(list, segment);
        if (!hit) {
          return undefined;
        }
        list = hit.item.children ?? [];
      }
      const last = path[path.length - 1];
      if (last === undefined) {
        return undefined;
      }
      const hit = findInList(list, last);
      if (!hit) {
        return undefined;
      }
      return { item: hit.item, siblings: hit.siblings, panelPath: path.slice(0, -1) };
    };

    // ---------------------------------------------------------------------
    // Submenu exits: a panel that leaves the chain keeps its node until its own
    // animations settle, the same deferred removal the root panel's presence
    // helper gives it.
    // ---------------------------------------------------------------------
    /** Every prefix of a chain, shallowest first: one per panel it describes. */
    const chainPaths = (chain: readonly string[]): string[][] =>
      chain.map((_id, index) => chain.slice(0, index + 1));

    /** Whether a path is still one of the chain's prefixes, i.e. still open. */
    const belongsToChain = (path: readonly string[], chain: readonly string[]): boolean =>
      path.length <= chain.length && path.every((id, index) => chain[index] === id);

    const dropClosing = (key: string): void => {
      const current = closing.peek();
      if (!current.has(key)) {
        return;
      }
      const next = new Set(current);
      next.delete(key);
      closing.set(next);
    };

    /** Ends one panel's exit: the view stops rendering it, so the next patch
     * removes its node. */
    const endSubmenuExit = (key: string): void => {
      closingWaits.delete(key);
      dropClosing(key);
    };

    /** Starts one panel's exit. The element is read here, before the patch that
     * drops the panel from the chain would delete it in the same flush. */
    const beginSubmenuExit = (key: string, element: HTMLElement): void => {
      if (closingWaits.has(key)) {
        return;
      }
      closing.update((current) => new Set(current).add(key));
      closingWaits.set(
        key,
        whenSettled(element, () => {
          endSubmenuExit(key);
        }),
      );
    };

    const cancelSubmenuExit = (key: string): void => {
      const wait = closingWaits.get(key);
      if (wait === undefined) {
        return;
      }
      // Forget the wait before running it: a cancelled exit settles nothing.
      closingWaits.delete(key);
      wait();
      dropClosing(key);
    };

    /**
     * Replaces the open chain.
     *
     * Every panel that leaves the chain gets an exit, and every panel that
     * rejoins it loses one — which is why a re-open during an exit cancels it
     * instead of competing with it: the view renders whatever the chain says is
     * open as open, whatever wait was still pending for that panel.
     *
     * The previous chain is read before the set because an outer panel's exit is
     * only correct if the panels under it leave too: closing an ancestor closes
     * the descendant in the same call, so no panel is left fading on its own.
     */
    const setOpenPath = (next: readonly string[]): void => {
      const previous = openPath.peek();
      for (const path of chainPaths(next)) {
        cancelSubmenuExit(pathKey(path));
      }
      for (const path of chainPaths(previous)) {
        if (belongsToChain(path, next)) {
          continue;
        }
        const key = pathKey(path);
        const element = panelRefs.get(key);
        if (element) {
          beginSubmenuExit(key, element);
        }
      }
      openPath.set([...next]);
    };

    // ---------------------------------------------------------------------
    // State changes.
    // ---------------------------------------------------------------------
    const focusTrigger = (path: readonly string[]): void => {
      itemRefs.get(pathKey(path))?.focus();
    };

    const closeSubmenu = (): void => {
      const current = openPath.peek();
      const last = current[current.length - 1];
      if (last === undefined) {
        return;
      }
      cancelPendingOpen();
      clearTypeahead();
      setOpenPath(current.slice(0, -1));
      focusTrigger(current);
    };

    const closeMenu = (reason: MenuCloseReason): void => {
      cancelPendingOpen();
      clearTypeahead();
      highlightItem(undefined);
      pendingFocus = undefined;
      setOpenPath([]);
      m.send("close", { reason });
    };

    const openSubmenu = (path: readonly string[], focus: boolean): void => {
      cancelPendingOpen();
      // A new panel is a new search surface: the prefix that found the parent
      // must not survive into its children.
      clearTypeahead();
      const current = openPath.peek();
      const same =
        current.length === path.length && path.every((id, index) => current[index] === id);
      if (!same) {
        setOpenPath([...path]);
      }
      if (focus) {
        pendingFocus = runtimeKeyFor(path);
      }
    };

    const toggleSubmenu = (path: readonly string[]): void => {
      if (openPath.peek().length === path.length && isSubmenuOpen(path)) {
        closeSubmenu();
        return;
      }
      openSubmenu(path, true);
    };

    const scheduleSubmenuOpen = (path: readonly string[]): void => {
      const p = props.peek();
      const delay = Math.max(0, p.hoverDelay);
      cancelPendingOpen();
      if (delay === 0) {
        openSubmenu(path, false);
        return;
      }
      const schedule = p.schedule ?? scheduleWithTimeout;
      pendingPath = pathKey(path);
      pendingTimer = schedule(() => {
        pendingTimer = undefined;
        pendingPath = undefined;
        openSubmenu(path, false);
      }, delay);
    };

    /** Hovering an entry closes the submenus that are not its own ancestry and
     * opens its own after the delay. Moving across a row of commands is
     * therefore one open at most, never a trail of stale panels. */
    const hoverEnter = (path: readonly string[], kind: MenuItemKind): void => {
      const current = openPath.peek();
      const panelPath = path.slice(0, -1);
      let keep = 0;
      while (keep < current.length && current[keep] === panelPath[keep]) {
        keep += 1;
      }
      if (keep < current.length) {
        setOpenPath(current.slice(0, keep));
      }
      if (kind === "submenu") {
        if (!isSubmenuOpen(path) || openPath.peek().length !== path.length) {
          scheduleSubmenuOpen(path);
        }
        return;
      }
      cancelPendingOpen();
    };

    const select = (match: ItemMatch): void => {
      const kind = kindOf(match.item);
      const key = pathKey([...match.panelPath, match.item.id]);
      if (kind === "checkbox") {
        // A controlled item only reports: the host's value stays until (and
        // unless) the host writes a new one back.
        if (!isControlledCheck(match.item)) {
          const next = !isChecked(key, match.item);
          checks.update((previous) => ({ ...previous, [key]: next }));
        }
      } else if (kind === "radio") {
        checks.update((previous) => {
          const next: Record<string, boolean> = { ...previous };
          for (const sibling of match.siblings) {
            if (kindOf(sibling) !== "radio" || isControlledCheck(sibling)) {
              continue;
            }
            next[pathKey([...match.panelPath, sibling.id])] = sibling.id === match.item.id;
          }
          return next;
        });
      }
      const p = props.peek();
      p.onSelect?.(match.item.id);
      if (p.closeOnSelect) {
        closeMenu("select");
      }
    };

    const activateItem = (path: readonly string[]): void => {
      const match = findItem(path);
      if (!match || match.item.disabled === true) {
        return;
      }
      if (kindOf(match.item) === "submenu") {
        toggleSubmenu(path);
        return;
      }
      select(match);
    };

    // ---------------------------------------------------------------------
    // Keyboard: everything the roving engine does not own.
    // ---------------------------------------------------------------------
    const typeahead = (event: KeyboardEvent, panel: HTMLElement, runtimeKey: string): void => {
      const runtime = runtimes.get(runtimeKey);
      if (!runtime) {
        return;
      }
      const items = [...panel.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];
      if (items.length === 0) {
        return;
      }
      const labelOf = (candidate: HTMLElement): string =>
        candidate.querySelector("[data-menu-label]")?.textContent?.trim().toLowerCase() ?? "";
      const character = event.key.toLowerCase();
      const extended = typeaheadPrefix + character;
      // Extend the prefix only while an enabled item can still match it.
      // Otherwise this keystroke starts a new search, which is the "press the
      // letter again to cycle" fallback every menu typeahead has.
      const prefix = items.some(
        (item) => !isItemDisabled(item) && labelOf(item).startsWith(extended),
      )
        ? extended
        : character;
      holdTypeahead(prefix);
      const active = activeElement();
      const start = items.findIndex((item) => item === active || item.contains(active));
      for (let step = 1; step <= items.length; step += 1) {
        const index = (start + step + items.length) % items.length;
        const candidate = items[index];
        if (!candidate || isItemDisabled(candidate)) {
          continue;
        }
        if (labelOf(candidate).startsWith(prefix)) {
          event.preventDefault();
          runtime.engine.focus(index);
          return;
        }
      }
    };

    const enabledIndex = (panel: HTMLElement): number => {
      const items = [...panel.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];
      return items.findIndex((item) => !isItemDisabled(item));
    };

    const onPanelKeyDown = (
      event: Event,
      panel: HTMLElement,
      runtimeKey: string,
      isRoot: boolean,
    ): void => {
      if (!(event instanceof KeyboardEvent) || event.defaultPrevented || event.isComposing) {
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      // Navigation keys break a typeahead run: the user is moving by position,
      // not typing a prefix.
      if (
        event.key === "ArrowUp" ||
        event.key === "ArrowDown" ||
        event.key === "ArrowLeft" ||
        event.key === "ArrowRight" ||
        event.key === "Home" ||
        event.key === "End"
      ) {
        clearTypeahead();
      }
      const target = event.target;
      const closest = target instanceof Element ? target.closest(ITEM_SELECTOR) : null;
      const element =
        closest instanceof HTMLElement && panel.contains(closest) ? closest : undefined;
      const key = element?.dataset["menuKey"];
      const path = key === undefined ? undefined : key.split("/");

      if (event.key === "ArrowRight") {
        if (element && element.getAttribute("aria-haspopup") === "menu" && path) {
          event.preventDefault();
          openSubmenu(path, true);
        }
        return;
      }
      if (event.key === "ArrowLeft") {
        if (!isRoot) {
          event.preventDefault();
          closeSubmenu();
        }
        return;
      }
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        if (element && path) {
          event.preventDefault();
          activateItem(path);
        }
        return;
      }
      if (event.key === "Tab") {
        // Closing before the browser moves focus is the whole point: the key
        // itself is left unclaimed, so focus goes wherever Tab normally goes.
        closeMenu("tab");
        return;
      }
      if (event.key.length === 1) {
        typeahead(event, panel, runtimeKey);
      }
    };

    // ---------------------------------------------------------------------
    // Dismissal.
    // ---------------------------------------------------------------------
    const isInsidePanel = (target: EventTarget | null): boolean => {
      if (!(target instanceof Node)) {
        return false;
      }
      if (rootPanel?.contains(target)) {
        return true;
      }
      for (const panel of panelRefs.values()) {
        if (panel.contains(target)) {
          return true;
        }
      }
      return false;
    };

    /** Whether a press landed on something the menu answers for: its panels, the
     * host's trigger, or the context area (which is the trigger of a context
     * open). A press there is the host's to act on, not a dismissal. */
    const isInsideMenu = (target: EventTarget | null): boolean => {
      if (isInsidePanel(target)) {
        return true;
      }
      if (!(target instanceof Node)) {
        return false;
      }
      const anchor = resolveAnchor();
      if (anchor && anchor.contains(target)) {
        return true;
      }
      return surface !== undefined && surface.contains(target);
    };

    const rootDismiss = (reason: "escape-key" | "outside-press", event: Event): boolean => {
      if (reason === "escape-key") {
        closeMenu("escape-key");
        return true;
      }
      if (isInsideMenu(event.target)) {
        // The trigger's press is the host's; closing here would make the same
        // click toggle the panel back open. The context area is the same deal for
        // a context open: a right-click there moves the panel, and the surface's
        // own handler decides what the press means.
        return false;
      }
      closeMenu("outside-press");
      return true;
    };

    /** A submenu is its own layer, so it is asked first. A press inside the
     * menu but outside this submenu closes only the submenu and is handed back
     * to the item under the pointer; a press outside everything closes both,
     * because no lower layer will be asked. */
    const submenuDismiss =
      () =>
      (reason: "escape-key" | "outside-press", event: Event): boolean => {
        if (reason === "escape-key") {
          closeSubmenu();
          return true;
        }
        if (isInsideMenu(event.target)) {
          closeSubmenu();
          return false;
        }
        closeMenu("outside-press");
        return true;
      };

    // ---------------------------------------------------------------------
    // Reconciliation: panels appear and disappear as the view patches, so the
    // engines, layers and position bindings are brought in line afterwards.
    // ---------------------------------------------------------------------
    const teardown = (runtimeKey: string): void => {
      const runtime = runtimes.get(runtimeKey);
      if (!runtime) {
        return;
      }
      runtime.releaseDismissals();
      runtime.binding?.destroy();
      runtime.engine.destroy();
      runtime.element.removeAttribute("data-placement");
      runtimes.delete(runtimeKey);
    };

    const desiredPanels = (): Map<string, PanelTarget> => {
      const desired = new Map<string, PanelTarget>();
      if (!isOpen() || !rootPanel) {
        return desired;
      }
      const p = props.peek();
      desired.set(ROOT_KEY, {
        element: rootPanel,
        // A context open anchors at the pointer (or at what the keyboard focused),
        // not at the host's anchor: that is where the user asked the panel to be.
        anchor: contextAnchor ?? resolveAnchor(),
        placement: p.placement,
        root: true,
      });
      const current = openPath.peek();
      for (let index = 0; index < current.length; index += 1) {
        const path = current.slice(0, index + 1);
        const panel = panelRefs.get(pathKey(path));
        const anchor = itemRefs.get(pathKey(path));
        if (!panel || !anchor) {
          continue;
        }
        desired.set(runtimeKeyFor(path), {
          element: panel,
          anchor,
          placement: SUBMENU_PLACEMENT,
          root: false,
        });
      }
      return desired;
    };

    const syncPosition = (target: PanelTarget, runtime: PanelRuntime): void => {
      if (!target.anchor) {
        runtime.binding?.destroy();
        runtime.binding = undefined;
        runtime.bindingAnchor = undefined;
        runtime.element.removeAttribute("data-placement");
        return;
      }
      if (
        runtime.binding &&
        runtime.bindingAnchor === target.anchor &&
        runtime.bindingPlacement === target.placement
      ) {
        runtime.binding.update();
        return;
      }
      runtime.binding?.destroy();
      runtime.binding = positionElement(target.anchor, target.element, {
        placement: target.placement,
      });
      runtime.bindingAnchor = target.anchor;
      runtime.bindingPlacement = target.placement;
    };

    let wasOpen = false;
    let mounted = false;
    let presence: LayerPresence | undefined;

    const reconcile = (): void => {
      if (!rootPanel) {
        return;
      }
      // Read (not peek) so a changed submenu chain schedules this effect even
      // though the view already read it for rendering.
      openPath();
      const open = isOpen();
      if (open && !wasOpen) {
        // Opening the panel moves focus to its first command: a menu is opened
        // to be used, and a screen reader has just been told it exists.
        pendingFocus = ROOT_KEY;
      }
      if (wasOpen && !open) {
        // The point a context open was anchored to belongs to that open: the
        // closing panel keeps its last transform, because a closed menu has
        // nothing left to position.
        releaseContextAnchor();
      }
      wasOpen = open;
      if (!open) {
        pendingFocus = undefined;
      }
      syncContextSurface();

      const desired = desiredPanels();
      for (const runtimeKey of [...runtimes.keys()]) {
        const target = desired.get(runtimeKey);
        const runtime = runtimes.get(runtimeKey);
        if (!target || !runtime || target.element !== runtime.element) {
          teardown(runtimeKey);
        }
      }

      for (const [runtimeKey, target] of desired) {
        let runtime = runtimes.get(runtimeKey);
        if (!runtime) {
          runtime = {
            element: target.element,
            engine: createRovingFocus(target.element, {
              itemSelector: ITEM_SELECTOR,
              orientation: "vertical",
              loop: true,
            }),
            releaseDismissals: bindDismissals(
              target.element,
              target.root ? rootDismiss : submenuDismiss(),
            ),
          };
          runtimes.set(runtimeKey, runtime);
        }
        runtime.engine.refresh();
        syncPosition(target, runtime);
      }

      if (pendingFocus !== undefined) {
        const target = desired.get(pendingFocus);
        const runtime = runtimes.get(pendingFocus);
        if (target && runtime) {
          pendingFocus = undefined;
          const index = enabledIndex(target.element);
          if (index >= 0) {
            runtime.engine.focus(index);
          } else if (target.root === false) {
            target.element.focus();
          }
        } else if (!open) {
          pendingFocus = undefined;
        }
      }
    };

    // ---------------------------------------------------------------------
    // The context surface.
    // ---------------------------------------------------------------------
    //
    // The reference's context menu is an area the host writes and the kit
    // animates: it has no element of its own to render. So this is the one place
    // where a part is *written* rather than described - the host's area gets the
    // reference's part hook and the open state, every write remembers what was
    // there, and the whole thing is reversible when the host points the prop
    // elsewhere or the menu is disposed.

    /** Writes attributes on the surface, remembering the host's value once per
     * name so the release restores exactly what it found. */
    const writeSurface = (attrs: Record<string, string | undefined>): void => {
      const element = surface;
      const written = surfaceWritten;
      if (!element || !written) {
        return;
      }
      for (const [name, value] of Object.entries(attrs)) {
        if (!written.has(name)) {
          written.set(name, element.getAttribute(name));
        }
        if (value === undefined) {
          element.removeAttribute(name);
        } else if (element.getAttribute(name) !== value) {
          element.setAttribute(name, value);
        }
      }
    };

    const cancelPress = (): void => {
      pressTimer?.cancel();
      pressTimer = undefined;
      pressOrigin = undefined;
    };

    /** Removes the synthesized point marker, when one is in the document. The
     * host element a keyboard open anchors to belongs to the host and is only
     * forgotten. */
    const releaseContextAnchor = (): void => {
      const anchor = contextAnchor;
      if (anchor?.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        anchor.remove();
      }
      contextAnchor = undefined;
    };

    /**
     * A zero-sized, fixed marker at a viewport point.
     *
     * The positioner reads an element's rect, and a right-click has no element to
     * read, so the point is given one: a hidden node in the layer root beside the
     * panel. Being fixed, it stays at the viewport point the user aimed at when
     * the page scrolls, and the panel keeps following it through the positioner's
     * own scroll listener. A second right-click moves this marker rather than
     * making another.
     */
    const pointAnchor = (point: { x: number; y: number }): HTMLElement => {
      const doc = surface?.ownerDocument ?? rootPanel?.ownerDocument ?? document;
      const existing = contextAnchor;
      const marker =
        existing instanceof HTMLElement && existing.hasAttribute(POINT_ANCHOR_ATTRIBUTE)
          ? existing
          : doc.createElement("div");
      if (!marker.isConnected) {
        marker.setAttribute(POINT_ANCHOR_ATTRIBUTE, "");
        marker.style.position = "fixed";
        marker.style.width = "0";
        marker.style.height = "0";
        marker.style.pointerEvents = "none";
        marker.style.visibility = "hidden";
        layerRoot(doc).append(marker);
      }
      marker.style.left = String(point.x) + "px";
      marker.style.top = String(point.y) + "px";
      return marker;
    };

    /** Moves an already open panel to a new anchor, without reopening it. */
    const moveRootTo = (anchor: Element): void => {
      const runtime = runtimes.get(ROOT_KEY);
      if (!runtime || !rootPanel) {
        return;
      }
      syncPosition(
        { element: rootPanel, anchor, placement: props.peek().placement, root: true },
        runtime,
      );
    };

    /** Opens the panel from the context area, or moves the open one there: a
     * second right-click repositions rather than closes, which is what a context
     * menu is for and what the reference does. */
    const openFromContext = (anchor: Element): void => {
      cancelPress();
      cancelPendingOpen();
      clearTypeahead();
      const previous = contextAnchor;
      if (previous !== anchor && previous?.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
        previous.remove();
      }
      contextAnchor = anchor;
      if (isOpen()) {
        moveRootTo(anchor);
        return;
      }
      m.send("open", { reason: "context-menu" });
    };

    /**
     * Binds the area's gestures: a right-click, a long press for a finger, and
     * the contextmenu event that Shift+F10 and the context-menu key fire at
     * whatever has focus.
     *
     * Nothing else about the area is the component's: the host keeps its markup,
     * its tab stop and its own handlers, and a host handler that prevents the
     * contextmenu event keeps the browser's own menu, because this one declines
     * an event that was already answered.
     */
    const bindSurface = (element: HTMLElement): void => {
      surface = element;
      surfaceWritten = new Map<string, string | null>();

      const onContextMenu = (event: Event): void => {
        if (event.defaultPrevented) {
          return;
        }
        event.preventDefault();
        const pointer = (event as PointerEvent).pointerType;
        // A right-click names its button. Shift+F10 and the context-menu key fire
        // this event with no pointer behind it, and open at what has focus.
        const keyboard =
          (event as MouseEvent).button !== 2 &&
          pointer !== "touch" &&
          pointer !== "pen";
        const target = event.target;
        if (keyboard) {
          openFromContext(target instanceof Element ? target : element);
          return;
        }
        const point = event as MouseEvent;
        openFromContext(pointAnchor({ x: point.clientX, y: point.clientY }));
      };

      const onPressStart = (event: Event): void => {
        const pointer = event as PointerEvent;
        // A finger has no right button to ask with, so holding is how a touch
        // user asks; a mouse or a pen is answered by the contextmenu event, and a
        // second finger is a pinch, not a request.
        if (
          pointer.pointerType !== "touch" ||
          pointer.button > 0 ||
          pointer.isPrimary === false
        ) {
          return;
        }
        cancelPress();
        pressOrigin = { x: pointer.clientX, y: pointer.clientY };
        const schedule = props.peek().schedule ?? scheduleWithTimeout;
        pressTimer = schedule(() => {
          pressTimer = undefined;
          const origin = pressOrigin;
          pressOrigin = undefined;
          if (!origin) {
            return;
          }
          openFromContext(pointAnchor(origin));
        }, LONG_PRESS_DELAY);
      };

      const onPressMove = (event: Event): void => {
        const origin = pressOrigin;
        if (!origin) {
          return;
        }
        const pointer = event as PointerEvent;
        if (
          Math.abs(pointer.clientX - origin.x) > LONG_PRESS_SLOP ||
          Math.abs(pointer.clientY - origin.y) > LONG_PRESS_SLOP
        ) {
          // A finger that moves is scrolling the page, not asking for this menu.
          cancelPress();
        }
      };

      const onPressEnd = (): void => {
        cancelPress();
      };

      element.addEventListener("contextmenu", onContextMenu);
      element.addEventListener("pointerdown", onPressStart);
      element.addEventListener("pointermove", onPressMove);
      element.addEventListener("pointerup", onPressEnd);
      element.addEventListener("pointercancel", onPressEnd);
      element.addEventListener("pointerleave", onPressEnd);

      const written = surfaceWritten;
      surfaceRelease = () => {
        cancelPress();
        element.removeEventListener("contextmenu", onContextMenu);
        element.removeEventListener("pointerdown", onPressStart);
        element.removeEventListener("pointermove", onPressMove);
        element.removeEventListener("pointerup", onPressEnd);
        element.removeEventListener("pointercancel", onPressEnd);
        element.removeEventListener("pointerleave", onPressEnd);
        for (const [name, value] of written) {
          if (value === null) {
            element.removeAttribute(name);
          } else {
            element.setAttribute(name, value);
          }
        }
      };
    };

    const unbindSurface = (): void => {
      surfaceRelease?.();
      surfaceRelease = undefined;
      surface = undefined;
      surfaceWritten = undefined;
    };

    /**
     * Brings the surface in line with the props and the open state this flush
     * rendered.
     *
     * Called from `reconcile` rather than an effect for the same reason the
     * panels are: the getter is the host's and may name a different element after
     * any patch, and the state written onto it is a function of the open value
     * that patch just painted.
     */
    const syncContextSurface = (): void => {
      const next = props.peek().contextTrigger?.() ?? undefined;
      if (next !== surface) {
        unbindSurface();
        if (next) {
          bindSurface(next);
        }
      }
      if (!next) {
        return;
      }
      writeSurface({
        // The reference's part hook, which is what its stylesheet's
        // menu-context-trigger rule selects, and the state that rule paints.
        "data-slot": "menu-context-trigger",
        "data-state": isOpen() && contextAnchor !== undefined ? "open" : "closed",
      });
    };

    // ---------------------------------------------------------------------
    // The view.
    // ---------------------------------------------------------------------
    const renderSubmenuPanel = (
      item: MenuItem,
      path: readonly string[],
      key: string,
      exiting: boolean,
    ): Description => {
      const runtimeKey = runtimeKeyFor(path);
      return {
        tag: "div",
        key: "panel:" + key,
        portal: true,
        attrs: {
          role: "menu",
          "aria-label": item.label,
          // A closing panel keeps its node for the exit the stylesheet animates,
          // marked exactly like the root panel's: closed, ending, and out of the
          // keyboard order and the accessibility tree. The key is what makes the
          // patch reuse the node instead of replacing it mid-animation.
          "data-state": exiting ? "closed" : "open",
          [ENDING_STYLE_ATTRIBUTE]: exiting ? "" : undefined,
          inert: exiting ? "" : undefined,
          "data-slot": "menu-content",
          "data-menu-panel": key,
          "data-depth": String(path.length),
          tabindex: -1,
        },
        on: {
          keydown: (event) => {
            const panel = panelRefs.get(key);
            if (panel) {
              onPanelKeyDown(event, panel, runtimeKey, false);
            }
          },
          focusin: onPanelFocusIn,
          focusout: onPanelFocusOut,
        },
        ref: (element) => {
          if (element instanceof HTMLElement) {
            prepareFloating(element);
            panelRefs.set(key, element);
            return;
          }
          panelRefs.delete(key);
        },
        children: renderItems(item.children ?? [], path),
      };
    };

    const renderItem = (
      item: MenuItem,
      kind: MenuItemKind,
      path: readonly string[],
      key: string,
    ): Description => {
      const disabled = item.disabled === true;
      const submenu = kind === "submenu";
      const checked = kind === "checkbox" || kind === "radio" ? isChecked(key, item) : undefined;
      const expanded = submenu && isSubmenuOpen(path);
      const role =
        kind === "checkbox" ? "menuitemcheckbox" : kind === "radio" ? "menuitemradio" : "menuitem";
      const attrs: Record<string, string | undefined> = {
        role,
        // The kind decides the reference part: a plain row is menu-item, a
        // checked one is menu-checkbox-item or menu-radio-item.
        "data-slot":
          kind === "checkbox"
            ? "menu-checkbox-item"
            : kind === "radio"
              ? "menu-radio-item"
              : "menu-item",
        "data-kind": kind,
        "data-menu-key": key,
        // The item is the part a host may want to own (its own row markup, its
        // own icon slot). The panel is the component's root and keeps no marker,
        // and a submenu panel is not the menu's panel: naming it "panel" would
        // make usePart("panel") resolve to a submenu - or throw while none is
        // open - so submenus keep the data-menu-panel hook the stylesheet and
        // the positioner already read.
        "data-part": "item",
        "data-value": item.id,
        "aria-disabled": disabled ? "true" : undefined,
        "aria-checked": checked === undefined ? undefined : checked ? "true" : "false",
        // The reference's presence form of the same checked state: menu
        // stylesheets key the check glyph and its slot on [data-checked].
        "data-checked": checked === true ? "" : undefined,
        "data-state": disabled ? "disabled" : submenu && expanded ? "open" : "closed",
        "data-disabled": disabled ? "" : undefined,
        // The reference's name for "the keyboard is on this row". A disabled
        // item can never be highlighted, because the roving engine never
        // focuses one. The focus handlers own the live attribute; this is only
        // what a rebuilt panel starts with.
        "data-highlighted": !disabled && highlightedKey === key ? "" : undefined,
        "aria-haspopup": submenu ? "menu" : undefined,
        "aria-expanded": submenu ? (expanded ? "true" : "false") : undefined,
      };
      const children: Child[] = [];
      if (kind === "checkbox" || kind === "radio") {
        // The mark inside a checkable row. It is the item's state drawn twice:
        // aria-checked is what a screen reader reads, and the glyph is what the
        // eye reads, so the indicator is hidden from the accessibility tree and
        // carries the same checked/unchecked presence attributes the stylesheet
        // keys the glyph on ([data-unchecked] is the space it keeps).
        children.push({
          tag: "span",
          attrs: {
            "aria-hidden": "true",
            "data-part": "indicator",
            "data-slot": "menu-item-indicator",
            "data-checked": checked === true ? "" : undefined,
            "data-unchecked": checked === true ? undefined : "",
          },
          children: [kind === "radio" ? "\u2022" : "\u2713"],
        });
      }
      if (item.icon) {
        // The host's icon is one part, not a run of loose siblings: the
        // reference marks the icon slot so a stylesheet can colour it, and a
        // wrapper keeps several icon children together on the row's flex axis.
        children.push({
          tag: "span",
          attrs: { "data-part": "icon", "data-slot": "menu-item-icon" },
          children: item.icon,
        });
      }
      children.push({ tag: "span", attrs: { "data-menu-label": "" }, children: [item.label] });
      if (item.shortcut !== undefined && item.shortcut !== "") {
        children.push({
          tag: "span",
          attrs: { "data-menu-shortcut": "", "data-slot": "menu-shortcut" },
          children: [item.shortcut],
        });
      }
      if (submenu) {
        children.push({
          tag: "span",
          attrs: {
            "aria-hidden": "true",
            "data-menu-arrow": "",
            "data-part": "arrow",
            "data-slot": "menu-arrow",
          },
          children: ["\u203a"],
        });
        // A panel the chain no longer names but whose exit is still playing stays
        // rendered, closed: the row it hangs from reports the truth (not
        // expanded) while the panel behind it fades.
        const exiting = !expanded && closing().has(key);
        if (expanded || exiting) {
          children.push(renderSubmenuPanel(item, path, key, exiting));
        }
      }
      return {
        tag: "div",
        key: "item:" + key,
        attrs,
        on: {
          click: (event) => {
            event.preventDefault();
            if (disabled) {
              return;
            }
            if (submenu) {
              toggleSubmenu(path);
              return;
            }
            const match = findItem(path);
            if (match) {
              select(match);
            }
          },
          pointerenter: () => hoverEnter(path, kind),
          pointerleave: () => {
            if (pendingPath === key) {
              cancelPendingOpen();
            }
          },
        },
        ref: (element) => {
          if (element instanceof HTMLElement) {
            itemRefs.set(key, element);
            return;
          }
          itemRefs.delete(key);
        },
        children,
      };
    };

    const renderItems = (items: readonly MenuItem[], panelPath: readonly string[]): Child[] => {
      const out: Child[] = [];
      for (const item of items) {
        const kind = kindOf(item);
        const path = [...panelPath, item.id];
        const key = pathKey(path);
        if (kind === "separator") {
          out.push({
            tag: "div",
            key: "separator:" + key,
            attrs: {
              role: "separator",
              "data-slot": "menu-separator",
              "data-menu-separator": "",
            },
          });
          continue;
        }
        if (kind === "group") {
          out.push({
            tag: "div",
            key: "group:" + key,
            attrs: {
              role: "group",
              // The group is named by the label the host supplied; the visible
              // label element repeats it for the eye, so it is hidden from the
              // accessibility tree to avoid announcing the name twice.
              "aria-label": item.label,
              "data-slot": "menu-group",
              "data-menu-group": "",
            },
            children: [
              ...(item.label === ""
                ? []
                : [
                    {
                      tag: "span",
                      attrs: {
                        "data-part": "label",
                        "data-slot": "menu-group-label",
                        "aria-hidden": "true",
                      },
                      children: [item.label],
                    },
                  ]),
              ...renderItems(item.children ?? [], path),
            ],
          });
          continue;
        }
        out.push(renderItem(item, kind, path, key));
      }
      return out;
    };

    return {
      slots,
      api: {
        /** Opens the panel and moves focus to its first enabled item. */
        open(): void {
          // The host asking from its own code replaces whatever surface asked
          // before: the panel belongs to the host's anchor again.
          if (!isOpen()) {
            releaseContextAnchor();
          }
          m.send("open", undefined);
        },
        /** Closes the panel and every open submenu. */
        close(): void {
          closeMenu("programmatic");
        },
        toggle(): void {
          if (!isOpen()) {
            releaseContextAnchor();
          }
          m.send("toggle", undefined);
        },
        /** What is on screen right now, controlled prop included. */
        isOpen,
        /** The ids of the open submenu chain, shallowest first. */
        openPath(): readonly string[] {
          return openPath.peek();
        },
        /** Whether an item is checked, given the host's prop or this
         * component's own copy. */
        isChecked(id: string): boolean {
          const match = findItem(id.split("/"));
          if (!match) {
            return false;
          }
          return isChecked(id, match.item);
        },
        /** Closes every open submenu, leaving the root panel open. */
        closeSubmenus(): void {
          setOpenPath([]);
        },
      },
      view() {
        // Read, not peek: the view must run for a submenu-chain change just as
        // it does for props or the open state, and — because effects run in the
        // order they subscribed — the view has to be queued before
        // reconcile's focus pass, which needs this flush's items in the DOM.
        openPath();
        // The same reason, for the panels that are leaving: their settle is what
        // finally drops their node, and it happens with no other state changing.
        closing();
        const p = props();
        const open = isOpen();
        const current = phase();
        // The closing panel keeps its rows while it fades; the exit attributes
        // are what the ported stylesheets animate it with, and `inert` keeps the
        // dismissed panel out of the keyboard order.
        //
        // The rows also stay while a submenu inside them is still leaving: those
        // panels are the rows' descendants in the description (they are portalled
        // in the DOM), so dropping them here would take a fading submenu down with
        // the panel on the same frame it started closing.
        const painted = open || current === "exiting";
        const showing = painted || closing().size > 0;
        const attrs: Record<string, string | number | boolean | undefined> = {
          role: "menu",
          "data-slot": "menu-content",
          "aria-label": p.label === "" ? undefined : p.label,
          "data-state": open ? "open" : "closed",
          [STARTING_STYLE_ATTRIBUTE]: current === "entering" ? "" : undefined,
          [ENDING_STYLE_ATTRIBUTE]: current === "exiting" ? "" : undefined,
          inert: current === "exiting" ? "" : undefined,
          tabindex: -1,
          hidden: painted ? undefined : true,
        };
        // Slots: the panel is the menu's own root, and its body is the item
        // list, so the host's parts are extra rows appended after the items. The
        // slot renders in both states and is keyed, because the list around it
        // changes length on open/close and only a key keeps the host's nodes
        // attached through that. Submenu panels get no slot: a host composes one
        // menu, and a submenu's body is the component's own.
        const children: Child[] = showing ? renderItems(p.items, []) : [];
        children.push(panelSlot(slots, "div", PANEL_SLOT));
        const description: Description = {
          tag: "div",
          portal: true,
          // The post-patch hook. Reconcile is called from here rather than from an
          // effect on purpose: an effect and the render effect are ordered by when
          // they last subscribed (which changes on every rerun), and the panels,
          // engines and focus pass reconcile owns must follow this patch, not
          // race it.
          ref: (element) => {
            if (element instanceof HTMLElement) {
              rootPanel = element;
              if (mounted) {
                reconcile();
                presence?.update();
              }
            } else {
              rootPanel = undefined;
            }
          },
          attrs,
          children,
        };
        if (showing) {
          description.on = panelHandlers;
        }
        return description;
      },
      mount(element) {
        rootPanel = element;
        prepareFloating(element);
        mounted = true;
        presence = bindLayerPresence(element, {
          isOpen,
          phase: (next) => phase.set(next),
        });
        // The initial patch is already applied; reconcile sees the first state.
        reconcile();
        presence.update();
        return () => {
          mounted = false;
          presence?.stop();
          presence = undefined;
          cancelPendingOpen();
          clearTypeahead();
          // The surface is the host's: give it back untouched, and drop the clock
          // a finger may have started.
          unbindSurface();
          releaseContextAnchor();
          // Exits in flight are this instance's timers; nothing will render again
          // to take the nodes away, so the waits are cancelled rather than left.
          for (const wait of closingWaits.values()) {
            wait();
          }
          closingWaits.clear();
          for (const runtimeKey of [...runtimes.keys()]) {
            teardown(runtimeKey);
          }
          // Submenu panels are appended to the shared layer root, not to this
          // element, so removing the menu would otherwise leave them on screen.
          for (const panel of panelRefs.values()) {
            panel.remove();
          }
          panelRefs.clear();
          itemRefs.clear();
          rootPanel = undefined;
        };
      },
    };
  },
});