// The bar a compound `Menubar` runs for the `Menu` children inside it.
//
// Two shapes carry the whole behaviour, and everything else reads them:
//
// 1. **A registry.** Each `Menu` inside the bar joins with one mutable entry:
//    its trigger element, its panel element, whether its trigger is disabled
//    and the trigger's text. The bar never holds a list of its own; it reads
//    the entries in document order, so a menu added, removed or reordered
//    needs no bookkeeping. The entry is also the menu's identity: its `token`
//    is what a `Menu` passes back when it asks the bar for something.
//
// 2. **A state machine**, `idle | armed | open`, over one open menu. `idle` is
//    "nothing open, pointing opens nothing"; `open(menu)` is "this menu's
//    panel is up, and pointing at another trigger hands over to it"; `armed`
//    is the state between the two that pointing at a disabled trigger leaves
//    behind, where nothing is open but the next trigger the pointer reaches
//    still opens. Without that third state the bar would need a pair of
//    booleans whose four combinations include one that cannot happen.
//
// Focus is DOM work and belongs to two engines, not to this module: the
// roving-focus engine owns the bar's single tab stop and its arrows, and each
// menu's own panel owns the rows. The one focus rule here is that the bar
// focuses a menu's trigger before opening it, which is what makes the menu
// hand focus back to that trigger when it closes.
//
// Internal module: not a public subpath.

import { createContext, useContext, useMemo, useRef, useState } from "react";
import type { Placement, SafeTraversalPoint } from "@bevelo/core";
import { createRovingFocus, layerRoot, pointInSafePolygon } from "@bevelo/core";
import type { RovingFocus } from "@bevelo/core";
import type { PrimitiveMenubarApi } from "@bevelo/core/primitives/menubar";
import { useIsomorphicLayoutEffect } from "./primitive";

/** Which row a menu's panel focuses when the bar opens it, or the panel itself. */
export type MenubarFocusOnOpen = "first" | "last" | "panel";

export type MenubarOrientation = "horizontal" | "vertical";

/** One menu's registration. The `Menu` owns it and writes its fields. */
export interface MenubarEntry {
  /** The menu's identity in the bar. */
  readonly token: object;
  /** The trigger button, once it is mounted. */
  trigger: HTMLElement | null;
  /** The menu's root panel, once it is mounted. */
  panel: HTMLElement | null;
  /** Whether the trigger refuses to open. */
  disabled: boolean;
  /** The trigger's text, which the bar's typeahead searches. */
  label: string;
}

/** What a `Menu` inside a bar reads from it and reports back to it. */
export interface MenubarBar {
  readonly disabled: boolean;
  readonly orientation: MenubarOrientation;
  /** Where a menu's panel goes, as the bar's direction and orientation place it. */
  readonly placement: Placement;
  /** The element every menu in the bar portals its panels into. */
  readonly container: HTMLElement | undefined;
  /** Joins the bar for as long as the menu is mounted. */
  readonly join: (entry: MenubarEntry) => () => void;
  /** Whether this menu is the open one. */
  readonly isOpen: (token: object) => boolean;
  /** How this menu's next open moves focus. */
  readonly focusOnOpen: (token: object) => MenubarFocusOnOpen;
  /** A press on this menu's trigger. */
  readonly press: (token: object) => void;
  /** A keyboard or shortcut request to open this menu at one of its ends. */
  readonly openAt: (token: object, edge: "first" | "last") => void;
  /** The menu closed itself: a choice, Escape, Tab or a press outside. */
  readonly reportClose: (token: object) => void;
  /** The pointer is over this menu's trigger. */
  readonly pointerOn: (token: object, point: SafeTraversalPoint) => void;
  /** The pointer left this menu's trigger. */
  readonly pointerOff: (token: object) => void;
}

const MenubarContext = createContext<MenubarBar | null>(null);

/** The bar a `Menu` sits in, or null when it stands on its own. */
export function useMenubar(): MenubarBar | null {
  return useContext(MenubarContext);
}

export const MenubarProvider = MenubarContext.Provider;

/** The rows the bar's tab stop moves between. */
const TRIGGER_SELECTOR = '[role="menuitem"]';

/** How long the pointer may rest on another trigger before it wins. */
const REST_MS = 300;

/** How far past a panel's near edge the corridor toward it reaches. */
const CORRIDOR_SLOP = 8;

/** How long a typed prefix stays current. */
const TYPEAHEAD_RESET_MS = 500;

type Phase = "idle" | "armed" | "open";

interface Machine {
  phase: Phase;
  /** The open menu's token, when the phase is `open`. */
  open: object | null;
  /** How the current open moved focus. */
  focus: MenubarFocusOnOpen;
  /** Whether the pointer crossing the trigger is what opened it. */
  byPointer: boolean;
}

/** What `Menubar` needs back from its bar. */
export interface MenubarBarHandle {
  readonly bar: MenubarBar;
  readonly api: PrimitiveMenubarApi;
  readonly ref: (element: HTMLElement | null) => void;
  readonly onKeyDown: (event: {
    readonly key: string;
    readonly target: EventTarget | null;
    readonly defaultPrevented: boolean;
    readonly altKey: boolean;
    readonly ctrlKey: boolean;
    readonly metaKey: boolean;
    readonly preventDefault: () => void;
  }) => void;
  /** `rtl` while the bar reads right to left, which flips its arrows. */
  readonly rtl: boolean;
}

/** The corridor from where the pointer came to the open panel's near edge. */
function headingForPanel(
  point: SafeTraversalPoint,
  apex: SafeTraversalPoint,
  panel: HTMLElement,
  orientation: MenubarOrientation,
): boolean {
  const rect = panel.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return false;
  }
  if (orientation === "horizontal") {
    const edge = rect.top >= apex.y ? rect.top : rect.bottom;
    return pointInSafePolygon(point, [
      apex,
      { x: rect.left - CORRIDOR_SLOP, y: edge },
      { x: rect.right + CORRIDOR_SLOP, y: edge },
    ]);
  }
  const edge = rect.left >= apex.x ? rect.left : rect.right;
  return pointInSafePolygon(point, [
    apex,
    { x: edge, y: rect.top - CORRIDOR_SLOP },
    { x: edge, y: rect.bottom + CORRIDOR_SLOP },
  ]);
}

/**
 * The bar itself: the registry, the machine, the roving tab stop, the pointer
 * hand-off and the arrows that cross from one open menu to the next.
 */
export function useMenubarBar(options: {
  readonly orientation: MenubarOrientation;
  readonly loop: boolean;
  readonly disabled: boolean;
}): MenubarBarHandle {
  const { orientation, loop, disabled } = options;
  const [view, setView] = useState<{
    readonly open: object | null;
    readonly focus: MenubarFocusOnOpen;
  }>({ open: null, focus: "first" });
  const [rtl, setRtl] = useState(false);
  const [container] = useState<HTMLElement | undefined>(() =>
    typeof document === "undefined" ? undefined : document.createElement("div"),
  );

  const root = useRef<HTMLElement | null>(null);
  const engine = useRef<RovingFocus | undefined>(undefined);
  const entries = useRef(new Map<object, MenubarEntry>());
  const machine = useRef<Machine>({ phase: "idle", open: null, focus: "first", byPointer: false });
  const pointer = useRef<{
    last: SafeTraversalPoint | undefined;
    apex: SafeTraversalPoint | undefined;
    rest: ReturnType<typeof setTimeout> | undefined;
  }>({ last: undefined, apex: undefined, rest: undefined });
  const typed = useRef<{ prefix: string; at: number }>({ prefix: "", at: 0 });
  const latest = useRef({ orientation, loop, disabled, rtl });
  latest.current = { orientation, loop, disabled, rtl };

  // The entries in document order, which is the order the triggers appear in.
  const ordered = (): MenubarEntry[] => {
    const list = [...entries.current.values()];
    return list.sort((a, b) => {
      if (a.trigger === null || b.trigger === null || a.trigger === b.trigger) {
        return 0;
      }
      return a.trigger.compareDocumentPosition(b.trigger) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
  };

  const entryOf = (token: object): MenubarEntry | undefined => entries.current.get(token);

  const triggers = (): HTMLElement[] => {
    const element = root.current;
    return element === null ? [] : [...element.querySelectorAll<HTMLElement>(TRIGGER_SELECTOR)];
  };

  /** Moves DOM focus and the bar's tab stop to a trigger. */
  const focusTrigger = (element: HTMLElement | null): void => {
    if (element === null) {
      return;
    }
    const index = triggers().indexOf(element);
    if (engine.current !== undefined && index >= 0) {
      engine.current.focus(index);
      return;
    }
    element.focus();
  };

  const cancelRest = (): void => {
    if (pointer.current.rest !== undefined) {
      clearTimeout(pointer.current.rest);
      pointer.current.rest = undefined;
    }
  };

  const apply = (next: Machine): void => {
    machine.current = next;
    setView({ open: next.open, focus: next.focus });
  };

  /** Opens one menu: its trigger takes focus first, so the menu hands focus
   * back to it when it closes, whatever closed it. */
  const openMenu = (entry: MenubarEntry, focus: MenubarFocusOnOpen, byPointer: boolean): void => {
    if (latest.current.disabled || entry.disabled) {
      return;
    }
    cancelRest();
    pointer.current.apex = pointer.current.last;
    focusTrigger(entry.trigger);
    apply({ phase: "open", open: entry.token, focus, byPointer });
  };

  /** Closes whatever is open and leaves the bar on one trigger, armed: nothing
   * is up, but the next trigger the pointer reaches still opens. */
  const closeOnto = (entry: MenubarEntry | undefined): void => {
    cancelRest();
    apply({ phase: "armed", open: null, focus: machine.current.focus, byPointer: false });
    focusTrigger(entry?.trigger ?? null);
  };

  const press = (token: object): void => {
    const entry = entryOf(token);
    if (entry === undefined || latest.current.disabled || entry.disabled) {
      return;
    }
    if (machine.current.open === token) {
      // The press that follows the pointer crossing the trigger is part of the
      // same gesture as the open it already caused: it keeps the menu, and
      // leaves focus where the menu put it.
      if (machine.current.byPointer) {
        machine.current = { ...machine.current, byPointer: false };
        return;
      }
      cancelRest();
      apply({ phase: "idle", open: null, focus: machine.current.focus, byPointer: false });
      focusTrigger(entry.trigger);
      return;
    }
    openMenu(entry, "first", false);
  };

  const openAt = (token: object, edge: "first" | "last"): void => {
    const entry = entryOf(token);
    if (entry === undefined || machine.current.open === token) {
      return;
    }
    openMenu(entry, edge, false);
  };

  const reportClose = (token: object): void => {
    if (machine.current.open !== token) {
      return;
    }
    cancelRest();
    apply({ phase: "idle", open: null, focus: machine.current.focus, byPointer: false });
  };

  const pointerOn = (token: object, point: SafeTraversalPoint): void => {
    const previous = pointer.current.last;
    pointer.current.last = point;
    const entry = entryOf(token);
    if (entry === undefined || latest.current.disabled) {
      return;
    }
    const current = machine.current;
    if (current.phase === "idle") {
      return;
    }
    if (current.open === token) {
      cancelRest();
      pointer.current.apex = point;
      return;
    }
    if (entry.disabled) {
      closeOnto(entry);
      return;
    }
    if (current.phase === "armed") {
      openMenu(entry, "panel", true);
      return;
    }
    const open = current.open === null ? undefined : entryOf(current.open);
    const apex = pointer.current.apex ?? previous;
    if (
      open?.panel != null &&
      apex !== undefined &&
      headingForPanel(point, apex, open.panel, latest.current.orientation)
    ) {
      // The pointer is crossing this trigger on its way to the open panel.
      // Resting here anyway is a change of mind, so it opens after a wait.
      cancelRest();
      pointer.current.rest = setTimeout(() => {
        pointer.current.rest = undefined;
        openMenu(entry, "panel", true);
      }, REST_MS);
      return;
    }
    openMenu(entry, "panel", true);
  };

  const pointerOff = (_token: object): void => {
    // Leaving the trigger abandons the open it was waiting to perform.
    cancelRest();
  };

  const join = (entry: MenubarEntry): (() => void) => {
    entries.current.set(entry.token, entry);
    engine.current?.refresh();
    return () => {
      entries.current.delete(entry.token);
      engine.current?.refresh();
    };
  };

  /** The trigger the next or previous menu in the bar belongs to. */
  const step = (token: object, delta: 1 | -1): MenubarEntry | undefined => {
    const list = ordered();
    const index = list.findIndex((entry) => entry.token === token);
    if (index < 0) {
      return undefined;
    }
    let next = index + delta;
    if (next < 0 || next >= list.length) {
      if (!latest.current.loop) {
        return undefined;
      }
      next = (next + list.length) % list.length;
    }
    return list[next];
  };

  /** Moves from the open menu to the one beside it: it opens, or, when its
   * trigger is disabled, the bar lands on it with nothing open. */
  const cross = (token: object, delta: 1 | -1): void => {
    const target = step(token, delta);
    if (target === undefined) {
      return;
    }
    if (target.disabled) {
      closeOnto(target);
      return;
    }
    openMenu(target, "first", false);
  };

  /** The next trigger whose text starts with the typed prefix. */
  const typeahead = (character: string, from: HTMLElement): HTMLElement | undefined => {
    const now = Date.now();
    const prefix =
      (now - typed.current.at > TYPEAHEAD_RESET_MS ? "" : typed.current.prefix) + character.toLowerCase();
    const list = ordered();
    const matching = list.some((entry) => entry.label.toLowerCase().startsWith(prefix));
    typed.current = { prefix: matching ? prefix : character.toLowerCase(), at: now };
    const search = typed.current.prefix;
    const start = list.findIndex((entry) => entry.trigger === from);
    for (let offset = 1; offset <= list.length; offset += 1) {
      const entry = list[(start + offset + list.length) % list.length];
      if (entry !== undefined && entry.label.toLowerCase().startsWith(search)) {
        return entry.trigger ?? undefined;
      }
    }
    return undefined;
  };

  const onKeyDown: MenubarBarHandle["onKeyDown"] = (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const target = event.target;
    const element = target instanceof Element ? target.closest(TRIGGER_SELECTOR) : null;
    if (!(element instanceof HTMLElement) || root.current?.contains(element) !== true) {
      return;
    }
    const entry = ordered().find((candidate) => candidate.trigger === element);
    if (entry === undefined) {
      return;
    }
    const horizontal = latest.current.orientation === "horizontal";
    const forward = latest.current.rtl ? "ArrowLeft" : "ArrowRight";
    const key = event.key;
    if (key === (horizontal ? "ArrowDown" : forward) || key === "Enter" || key === " ") {
      event.preventDefault();
      openAt(entry.token, "first");
      return;
    }
    if (horizontal && key === "ArrowUp") {
      event.preventDefault();
      openAt(entry.token, "last");
      return;
    }
    if (key.length === 1) {
      const hit = typeahead(key, element);
      if (hit !== undefined) {
        event.preventDefault();
        focusTrigger(hit);
      }
    }
  };

  const setRoot = (element: HTMLElement | null): void => {
    root.current = element;
  };

  // The bar's own tab stop and arrows, Home and End: one roving engine over the
  // triggers, which the kit shares with every other row of controls.
  useIsomorphicLayoutEffect(() => {
    const element = root.current;
    if (element === null) {
      return;
    }
    const instance = createRovingFocus(element, {
      itemSelector: TRIGGER_SELECTOR,
      orientation,
      loop,
      // A disabled menu is still announced and still reachable.
      focusableWhenDisabled: true,
    });
    engine.current = instance;
    return () => {
      engine.current = undefined;
      instance.destroy();
    };
  }, [orientation, loop]);

  // Menus come and go; the tab stop follows the triggers that are there now.
  useIsomorphicLayoutEffect(() => {
    engine.current?.refresh();
  });

  // Alignment is physical, so the bar reads its own direction and places its
  // menus from it.
  useIsomorphicLayoutEffect(() => {
    const element = root.current;
    const window = element?.ownerDocument.defaultView;
    if (element === null || window === undefined || window === null) {
      return;
    }
    setRtl(window.getComputedStyle(element).direction === "rtl");
  });

  // One element holds every panel of every menu in the bar, root panels and
  // submenus alike, so the arrows that cross from one menu to the next are a
  // single listener on something the bar owns. `display: contents` keeps it out
  // of layout and stacking: the panels sit in the layer root as they would
  // without it.
  useIsomorphicLayoutEffect(() => {
    if (container === undefined) {
      return;
    }
    container.style.display = "contents";
    layerRoot(container.ownerDocument).append(container);
    return () => {
      container.remove();
    };
  }, [container]);

  useIsomorphicLayoutEffect(() => {
    if (container === undefined) {
      return;
    }
    // Bubbling, so each panel's own keydown has already decided what the key
    // meant inside the menu: a submenu's row opens its submenu, and only the
    // keys the menu left alone cross to the menu beside it.
    const onPanelKeyDown = (event: KeyboardEvent): void => {
      const token = machine.current.open;
      if (
        token === null ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing
      ) {
        return;
      }
      const target = event.target;
      const panel = target instanceof Element ? target.closest('[role="menu"]') : null;
      if (panel === null) {
        return;
      }
      // Only a submenu panel names itself; the root panel of a menu does not.
      const inSubmenu = panel.hasAttribute("data-menu-panel");
      const row = target instanceof Element ? target.closest('[role^="menuitem"]') : null;
      const { orientation: axis, rtl: reading } = latest.current;
      const forward = reading ? "ArrowLeft" : "ArrowRight";
      const back = reading ? "ArrowRight" : "ArrowLeft";
      if (axis === "vertical") {
        if (event.key === back && !inSubmenu) {
          event.preventDefault();
          closeOnto(entryOf(token));
        }
        return;
      }
      if (event.key === forward) {
        if (
          row?.getAttribute("aria-haspopup") === "menu" &&
          row.getAttribute("aria-disabled") !== "true"
        ) {
          return;
        }
        event.preventDefault();
        cross(token, 1);
        return;
      }
      if (event.key === back && !inSubmenu) {
        event.preventDefault();
        cross(token, -1);
      }
    };
    container.addEventListener("keydown", onPanelKeyDown);
    return () => {
      container.removeEventListener("keydown", onPanelKeyDown);
    };
  }, [container]);

  useIsomorphicLayoutEffect(() => () => cancelRest(), []);

  const placement: Placement =
    orientation === "vertical"
      ? rtl
        ? "left-start"
        : "right-start"
      : rtl
        ? "bottom-end"
        : "bottom-start";

  const bar = useMemo<MenubarBar>(
    () => ({
      disabled,
      orientation,
      placement,
      container,
      join,
      isOpen: (token) => view.open === token,
      focusOnOpen: (token) => (view.open === token ? view.focus : "first"),
      press,
      openAt,
      reportClose,
      pointerOn,
      pointerOff,
    }),
    // The callbacks read their inputs through refs, so only what a `Menu`
    // renders from needs a new context value.
    [disabled, orientation, placement, container, view],
  );

  const api = useMemo<PrimitiveMenubarApi>(
    () => ({
      focusItem(value: string): void {
        const entry = ordered().find((candidate) => candidate.label === value);
        focusTrigger(entry?.trigger ?? null);
      },
      trackFocus(): void {
        // The roving engine already follows a focus it did not ask for.
      },
      get activeValue(): string {
        const stop = triggers().find((element) => element.getAttribute("tabindex") === "0");
        return ordered().find((entry) => entry.trigger === stop)?.label ?? "";
      },
      close(): void {
        const token = machine.current.open;
        if (token !== null) {
          reportClose(token);
        }
      },
      focus(): void {
        const stop = triggers().find((element) => element.getAttribute("tabindex") === "0");
        focusTrigger(stop ?? triggers()[0] ?? null);
      },
    }),
    [],
  );

  return { bar, api, ref: setRoot, onKeyDown, rtl };
}
