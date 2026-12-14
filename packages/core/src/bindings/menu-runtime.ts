// The menu's element coordination, bound through the slots instead of wired in
// every adapter: item and panel element registration, the panels' positioning
// and dismissal runtime, the root's presence observer, the kernel's pending
// focus requests, the submenu exit watches, and the context area's gestures
// and attributes.
//
// One runtime per menu instance, keyed on the api every slot of the instance
// shares. Elements name themselves: an item carries `data-menu-key`, a submenu
// panel carries `data-menu-panel`, so the binds need no part address.
//
// Internal module: not a public subpath.

import { bindLayerPresence, lockScroll, rememberFocus, setInertOuter, trackFocusHeld, whenSettled } from "@bevelo/dom";
import type { LayerPresence } from "@bevelo/dom";
import type { PrimitiveBoundContext } from "../primitive";
import {
  MENU_ITEM_SELECTOR,
  MENU_ROOT_KEY,
  MENU_SUBMENU_PLACEMENT,
  findMenuItem,
} from "../primitives/menu";
import type {
  PrimitiveMenuApi,
  PrimitiveMenuFocusTarget,
  PrimitiveMenuOptions,
  PrimitiveMenuState,
} from "../primitives/menu";
import type { DismissReason } from "@bevelo/runtime";
import type { Placement, PositionAnchor } from "../engines/positioning";
import { pointInSafePolygon } from "../foundation/safe-traversal";
import type { SafeTraversalPoint } from "../foundation/safe-traversal";
import {
  POINT_ANCHOR_ATTRIBUTE,
  bindSurface,
  createMenuPanel,
  createPanelHandlers,
  enabledIndex,
  isInsideMenu,
  lastEnabledIndex,
  pointAnchor,
  writeSurface,
} from "./menu-panel";
import type { KeyboardContext, MenuRuntimeStore, PanelPosition } from "./menu-panel";

type Ctx = PrimitiveBoundContext<PrimitiveMenuOptions, PrimitiveMenuState, PrimitiveMenuApi>;

interface MenuRuntime {
  readonly store: MenuRuntimeStore;
  /** The anchor a context gesture synthesized, or null while the host's own applies. */
  contextAnchor: Element | null;
  /** The context area the gestures are bound to, with its teardown. */
  surfaceElement: HTMLElement | null;
  surfaceWritten: Map<string, string | null>;
  surfaceRelease: (() => void) | null;
  /** Whether the panel was open at the last sync, for the marker's lifecycle. */
  wasOpen: boolean;
  /** The root panel's position resync, while its binding is alive. */
  resyncPanel: (() => void) | null;
  /** Whether the current close came from a press outside the menu. */
  pressedOutside: boolean;
  /** The last outside press the menu closed for. */
  outsidePress: Event | undefined;
  /** Where the pointer was last seen over a row, to tell a move from a scroll. */
  pointer: SafeTraversalPoint | undefined;
  readonly safeArea: SafeArea;
}

/** How long the pointer may rest inside a safe area before the row under it wins. */
const SAFE_AREA_REST_MS = 300;

/**
 * Lets the pointer cross a panel's other rows on its way to the submenu it has
 * open. Moves inside the triangle from where the pointer left the submenu's
 * row to the submenu's near edge are ignored while they head toward it; once
 * the pointer rests, the row under it is hovered.
 */
interface SafeArea {
  start(apex: SafeTraversalPoint, panel: HTMLElement): void;
  stop(): void;
  /** Whether a move to `point` is ignored; `onRest` runs if the pointer rests there. */
  contains(point: SafeTraversalPoint, onRest: () => void): boolean;
}

function createSafeArea(): SafeArea {
  let apex: SafeTraversalPoint | undefined;
  let panel: HTMLElement | undefined;
  let last: SafeTraversalPoint | undefined;
  let rest: ReturnType<typeof setTimeout> | undefined;
  const stop = (): void => {
    apex = undefined;
    panel = undefined;
    last = undefined;
    clearTimeout(rest);
  };
  return {
    start(point, target) {
      stop();
      apex = point;
      last = point;
      panel = target;
    },
    stop,
    contains(point, onRest) {
      if (apex === undefined || panel === undefined || !panel.isConnected) {
        return false;
      }
      const rect = panel.getBoundingClientRect();
      const near = rect.left >= apex.x ? rect.left : rect.right;
      const inside = pointInSafePolygon(point, [
        apex,
        { x: near, y: rect.top - 8 },
        { x: near, y: rect.bottom + 8 },
      ]);
      const progressing = last === undefined || Math.abs(near - point.x) <= Math.abs(near - last.x) + 1;
      last = point;
      clearTimeout(rest);
      if (!inside || !progressing) {
        return false;
      }
      rest = setTimeout(() => {
        stop();
        onRest();
      }, SAFE_AREA_REST_MS);
      return true;
    },
  };
}

const runtimes = /* @__PURE__ */ new WeakMap<object, MenuRuntime>();

/** The one runtime every slot of a menu instance coordinates through. */
export function menuRuntime(api: object): MenuRuntime {
  let runtime = runtimes.get(api);
  if (runtime === undefined) {
    runtime = {
      store: { items: new Map(), panels: new Map(), engines: new Map() },
      contextAnchor: null,
      surfaceElement: null,
      surfaceWritten: new Map(),
      surfaceRelease: null,
      wasOpen: false,
      resyncPanel: null,
      pressedOutside: false,
      outsidePress: undefined,
      pointer: undefined,
      safeArea: createSafeArea(),
    };
    runtimes.set(api, runtime);
  }
  return runtime;
}

/** Drops the point marker a context open synthesized, if it is still around. */
function dropMarker(runtime: MenuRuntime): void {
  const marker = runtime.contextAnchor;
  if (marker !== null && marker.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
    marker.remove();
  }
  runtime.contextAnchor = null;
}

/** Registers the item element under its key so panels can position beside it.
 * Registration is a commit-time act rather than a bind-time one: some adapters
 * run refs before the kernel writes the part's attributes, and the key lives in
 * `data-menu-key`, so the bind retries until the attribute lands. */
export function bindMenuItem(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = menuRuntime(ctx.api);
  const { store } = runtime;
  let registered: string | null = null;
  const sync = (): void => {
    if (registered !== null) return;
    const key = el.getAttribute("data-menu-key");
    if (key !== null) {
      registered = key;
      store.items.set(key, el);
    }
  };
  sync();
  const offCommit = ctx.onCommit?.(sync);
  const onPointerMove = (event: PointerEvent): void => hoverRow(el, ctx, runtime, event);
  const onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    const key = el.getAttribute("data-menu-key");
    const submenu = key === null ? undefined : store.panels.get(key);
    if (el.getAttribute("aria-expanded") === "true" && submenu !== undefined) {
      runtime.safeArea.start({ x: event.clientX, y: event.clientY }, submenu);
    }
  };
  el.addEventListener("pointermove", onPointerMove);
  el.addEventListener("pointerleave", onPointerLeave);
  return () => {
    offCommit?.();
    el.removeEventListener("pointermove", onPointerMove);
    el.removeEventListener("pointerleave", onPointerLeave);
    if (registered !== null) store.items.delete(registered);
  };
}

/**
 * A pointer moving over a row focuses it and hovers it, which closes the
 * submenu another row had open and starts this row's own. A move that
 * crosses rows on its way to the open submenu waits instead. A pointermove
 * without movement, as when content scrolls under a resting pointer, leaves
 * focus where the keyboard put it.
 */
function hoverRow(el: HTMLElement, ctx: Ctx, runtime: MenuRuntime, event: PointerEvent): void {
  if (event.pointerType === "touch") return;
  const point = { x: event.clientX, y: event.clientY };
  const previous = runtime.pointer;
  runtime.pointer = point;
  const moved = previous === undefined || previous.x !== point.x || previous.y !== point.y;
  if (!moved && ctx.get().highlighted !== undefined) return;
  hoverAt(el, ctx, runtime, point);
}

/** Records the pointer over a panel's gaps, separators and labels, which no row
 * hears, so a return to the row it left counts as a move. */
function trackPanelPointer(el: HTMLElement, runtime: MenuRuntime): () => void {
  const onPointerMove = (event: PointerEvent): void => {
    const target = event.target;
    if (event.pointerType === "touch" || (target instanceof Element && target.closest(MENU_ITEM_SELECTOR) !== null)) {
      return;
    }
    runtime.pointer = { x: event.clientX, y: event.clientY };
  };
  el.addEventListener("pointermove", onPointerMove);
  return () => el.removeEventListener("pointermove", onPointerMove);
}

function hoverAt(el: HTMLElement, ctx: Ctx, runtime: MenuRuntime, point: SafeTraversalPoint): void {
  const key = el.getAttribute("data-menu-key");
  if (key === null) return;
  // The row of this panel whose submenu is open, if it is another row.
  const panel = el.closest('[role="menu"]');
  const openPath = ctx.api.openPath();
  const openRow = openPath
    .map((_id, index) => runtime.store.items.get(openPath.slice(0, index + 1).join("/")))
    .find((row) => row !== undefined && row.closest('[role="menu"]') === panel);
  if (openRow !== undefined && openRow !== el) {
    if (runtime.safeArea.contains(point, () => hoverAt(el, ctx, runtime, point))) return;
  }
  runtime.safeArea.stop();
  if (el.ownerDocument.activeElement !== el) {
    el.focus({ preventScroll: true });
  }
  ctx.api.hoverItem(key);
}

/** Reads the position props the host reserved in the options. */
function positionOf(options: PrimitiveMenuOptions): PanelPosition | undefined {
  // The host passes a thunk: object identities change every render, and the
  // kernel's payload diff exempts functions precisely so configuration like
  // this can flow without resynchronizing state.
  const position = (options as { position?: PanelPosition | (() => PanelPosition) }).position;
  if (typeof position === "function") return position();
  return position;
}

/** Reads the host's anchor option once, for one sync. */
function hostAnchor(ctx: Ctx): PositionAnchor | undefined {
  const read = ctx.options().anchor;
  return typeof read === "function" ? (read as () => PositionAnchor | undefined)() : read;
}

/** The focus the kernel asked for: a panel's first enabled row, or the row that
 * opened the submenu that just closed. Runs on the root panel's commit. */
function applyPendingFocus(el: HTMLElement, ctx: Ctx, runtime: MenuRuntime): void {
  const api = ctx.api;
  const target: PrimitiveMenuFocusTarget | undefined = ctx.get().pendingFocus;
  if (target === undefined) return;
  // A host can commit before it writes the attributes that show the panel, and
  // a row inside a hidden panel refuses focus: the request waits for the commit
  // that shows it.
  if (el.hidden && api.isOpen()) return;
  const { store } = runtime;
  if (target.kind === "item") {
    const item = store.items.get(target.key);
    if (item === undefined) {
      if (!api.isOpen()) api.clearPendingFocus(target);
      return;
    }
    item.focus();
    api.clearPendingFocus(target);
    return;
  }
  const panel = target.key === MENU_ROOT_KEY ? el : store.panels.get(target.key) ?? null;
  if (panel === null) {
    if (!api.isOpen()) api.clearPendingFocus(target);
    return;
  }
  if (target.edge === "none") {
    // The panel itself, with no row highlighted: an arrow then enters the rows
    // from the edge it points at.
    panel.focus({ preventScroll: true });
    api.clearPendingFocus(target);
    return;
  }
  const engine = store.engines.get(target.key);
  const index = target.edge === "last" ? lastEnabledIndex(panel) : enabledIndex(panel);
  if (index < 0) {
    // The request and the rows can land in different commits: a controlled
    // `open` arrives after the render that first asked for focus, so the panel
    // is empty here and its rows only exist on the next pass. The request
    // stays pending until there is something to focus, or until the menu
    // closes (which clears it).
    if (!api.isOpen()) api.clearPendingFocus(target);
    return;
  }
  if (engine !== undefined) {
    engine.focus(index);
  } else {
    panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)[index]?.focus();
  }
  api.clearPendingFocus(target);
}

/** The context area: gestures on the host's element, and its part hook written
 * with the open state, restored when the host points the prop elsewhere. */
function syncContextSurface(
  api: PrimitiveMenuApi,
  options: () => PrimitiveMenuOptions,
  runtime: MenuRuntime,
): void {
  const read = options().contextTrigger;
  const next = typeof read === "function" ? (read() as HTMLElement | null) : null;
  if (next !== runtime.surfaceElement) {
    runtime.surfaceRelease?.();
    runtime.surfaceRelease = null;
    runtime.surfaceElement = next;
    runtime.surfaceWritten = new Map();
    if (next !== null) {
      const action = {
        current: {
          openFromContext(anchor: Element): void {
            api.cancel();
            const previous = runtime.contextAnchor;
            if (previous !== null && previous !== anchor && previous.hasAttribute(POINT_ANCHOR_ATTRIBUTE)) {
              previous.remove();
            }
            runtime.contextAnchor = anchor;
            if (api.isOpen()) {
              runtime.resyncPanel?.();
              return;
            }
            api.open("context-menu");
          },
        },
      };
      runtime.surfaceRelease = bindSurface(
        next,
        action,
        () => pointAnchor(next.ownerDocument, runtime.contextAnchor as HTMLElement | null),
        runtime.surfaceWritten,
      );
    }
  }
  const current = runtime.surfaceElement;
  if (current !== null) {
    writeSurface(current, runtime.surfaceWritten, {
      // The part hook and the open state the menu stylesheet selects.
      "data-slot": "menu-context-trigger",
      "data-state": api.isOpen() && runtime.contextAnchor !== null ? "open" : "closed",
    });
  }
}

/**
 * The context area's whole life, bound to the instance rather than a slot: a
 * plain menu renders nothing while closed, so no element exists to carry this.
 * The gestures are how the menu opens at all, and the part hook has to be on
 * the host's element before the first one lands.
 */
export function bindMenuContextSurface(args: {
  api: PrimitiveMenuApi;
  get: () => PrimitiveMenuState;
  options: () => PrimitiveMenuOptions;
  subscribe: (listener: () => void) => () => void;
}): () => void {
  const { api, get, options, subscribe } = args;
  const runtime = menuRuntime(api);

  const sync = (): void => {
    // A closed menu has nothing left to position, and the point a context open
    // was anchored to belongs to that open: the marker goes with it.
    const now = api.isOpen();
    if (runtime.wasOpen && !now) {
      dropMarker(runtime);
    }
    runtime.wasOpen = now;
    if (now && !get().contextOpen && runtime.contextAnchor !== null) {
      // A host-driven open replaces whatever surface asked before: the panel
      // belongs to the host's anchor again.
      dropMarker(runtime);
    }
    syncContextSurface(api, options, runtime);
  };
  sync();
  const unsubscribe = subscribe(sync);
  return () => {
    unsubscribe();
    runtime.surfaceRelease?.();
    runtime.surfaceRelease = null;
    runtime.surfaceElement = null;
    dropMarker(runtime);
  };
}

/** Whether a press outside the menu only closes it, and never reaches the page. */
function keepsPress(options: PrimitiveMenuOptions): boolean {
  return options.modal === "pointer" || coversPage(options);
}

/** Whether the page behind the open menu is inert and does not scroll. */
function coversPage(options: PrimitiveMenuOptions): boolean {
  return options.modal === true || options.presentation === "sheet";
}

const KEPT_PRESS = { consume: "all" } as const;

/**
 * Closes the menu for a press outside it, and answers whether the menu kept the
 * press from the page. Focus is not handed back to the trigger: the user
 * pointed away from it.
 */
function closeFromOutside(ctx: Ctx, runtime: MenuRuntime, event: Event): boolean {
  if (ctx.options().inline === true) {
    // The host surface owns the close; only the menu's overlay submenus belong
    // to the menu itself.
    ctx.api.closeSubmenus();
    return false;
  }
  // One press reaches the root and every open submenu, and closes the menu once.
  if (runtime.outsidePress !== event) {
    runtime.outsidePress = event;
    runtime.pressedOutside = true;
    ctx.api.close("outside-press", event);
  }
  return keepsPress(ctx.options());
}

/** Whether focus is on a row or panel of the menu, submenus included. */
function focusInMenu(store: MenuRuntimeStore, doc: Document): boolean {
  const active = doc.activeElement;
  if (active === null) return false;
  for (const panel of store.panels.values()) {
    if (panel.contains(active)) return true;
  }
  return false;
}

/**
 * The root panel's whole DOM life: registration, the positioning and dismissal
 * runtime, the presence observer, the kernel's focus requests, the context
 * anchor's lifecycle and the context area itself.
 */
export function bindMenuRootPanel(el: HTMLElement, ctx: Ctx): () => void {
  const api = ctx.api;
  const runtime = menuRuntime(api);
  const { store } = runtime;
  store.panels.set(MENU_ROOT_KEY, el);

  const keyboard: KeyboardContext = {
    api,
    store,
    panelKey: MENU_ROOT_KEY,
    isRoot: true,
    panel: () => el,
  };
  const handlers = createPanelHandlers(() => keyboard);

  const panel = createMenuPanel(MENU_ROOT_KEY, store);
  const onDismiss = (reason: DismissReason, event: Event): boolean => {
    if (reason === "escape-key") {
      api.close("escape-key", event);
      return true;
    }
    if (isInsideMenu(event.target, store, hostAnchor(ctx), runtime.surfaceElement)) {
      // The trigger's press is the host's; closing here would make the same
      // click toggle the panel back open. The context area is the same deal
      // for a context open: a right-click there moves the panel.
      return false;
    }
    return closeFromOutside(ctx, runtime, event);
  };

  const sync = (): void => {
    panel.sync({
      element: el,
      active: ctx.get().open,
      press: keepsPress(ctx.options()) ? KEPT_PRESS : undefined,
      anchor: ctx.options().presentation === "sheet" ? undefined : runtime.contextAnchor ?? hostAnchor(ctx),
      placement: (ctx.options().placement ?? "bottom-start") as Placement,
      position: positionOf(ctx.options()),
      onDismiss,
      handlers,
      loop: ctx.options().loop,
      inline: ctx.options().inline === true,
    });
  };
  const presence: LayerPresence = bindLayerPresence(el, {
    isOpen: () => api.isOpen(),
    phase: (next) => api.setPhase(next),
  });

  // The menu button pattern: the element that opened the menu, usually its
  // trigger, gets focus back when the menu closes with focus inside it.
  let releaseFocus: ReturnType<typeof rememberFocus> | undefined;
  let focusTracker: ReturnType<typeof trackFocusHeld> | undefined;
  let wasOpen = false;
  let uncover: (() => void) | undefined;
  const cover = (): void => {
    const covers = ctx.options().inline !== true && api.isOpen() && coversPage(ctx.options());
    if (!covers) {
      uncover?.();
      uncover = undefined;
    } else if (uncover === undefined) {
      const releaseInert = setInertOuter(true, [el]);
      const releaseScroll = lockScroll(el.ownerDocument);
      uncover = () => {
        releaseScroll();
        releaseInert();
      };
    }
  };
  const followFocus = (): void => {
    const open = api.isOpen();
    if (open === wasOpen) return;
    wasOpen = open;
    if (open) {
      runtime.pressedOutside = false;
      if (ctx.options().inline !== true) {
        releaseFocus = rememberFocus(el.ownerDocument);
        focusTracker = trackFocusHeld(el);
      }
      return;
    }
    runtime.safeArea.stop();
    // The page takes focus back, so it cannot still be inert.
    cover();
    const held =
      ctx.options().inline !== true &&
      !runtime.pressedOutside &&
      (focusTracker?.held() === true || focusInMenu(store, el.ownerDocument));
    runtime.pressedOutside = false;
    focusTracker?.release();
    focusTracker = undefined;
    const release = releaseFocus;
    releaseFocus = undefined;
    release?.({ panel: el, tookFocus: true, focusInside: held });
  };
  followFocus();

  // Switching to another window closes the menu, as a native menu does.
  const view = el.ownerDocument.defaultView;
  const onWindowBlur = (event: Event): void => {
    if (event.target === view && api.isOpen() && ctx.options().inline !== true) {
      api.close("blur", event);
    }
  };
  view?.addEventListener("blur", onWindowBlur);
  const untrackPointer = trackPanelPointer(el, runtime);

  sync();
  cover();
  runtime.resyncPanel = sync;
  // A panel can mount already open, as an inline screen does when its host
  // returns to it; there is no later menu state commit to serve the request.
  applyPendingFocus(el, ctx, runtime);
  const offCommit = ctx.onCommit?.(() => {
    followFocus();
    presence.update();
    sync();
    cover();
    applyPendingFocus(el, ctx, runtime);
    syncContextSurface(api, ctx.options, runtime);
  });
  // Heard before the renderers, so the render that closes the menu already
  // carries its exit rather than `hidden`, and focus is still on the row the
  // close is about to remove.
  const offState = ctx.subscribeFirst?.(() => {
    followFocus();
    presence.update();
  });

  return () => {
    view?.removeEventListener("blur", onWindowBlur);
    untrackPointer();
    uncover?.();
    uncover = undefined;
    offCommit?.();
    offState?.();
    focusTracker?.release();
    focusTracker = undefined;
    releaseFocus = undefined;
    presence.stop();
    panel.dispose();
    store.panels.delete(MENU_ROOT_KEY);
    if (runtime.resyncPanel === sync) {
      runtime.resyncPanel = null;
    }
    api.cancel();
  };
}

/** A submenu sits up by its own top inset, so its first row lines up with the
 * row that opened it. */
function submenuPosition(el: HTMLElement): PanelPosition {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  const inset = style === undefined ? 0 : (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0);
  return {
    offset: undefined,
    alignOffset: -inset,
    padding: undefined,
    boundary: undefined,
    arrow: undefined,
    arrowPadding: undefined,
  };
}

/**
 * One submenu panel's DOM life: registration, positioning beside its row, its
 * own dismissal layer, and the exit watch that reports the animation settled.
 */
export function bindMenuSubmenuPanel(el: HTMLElement, ctx: Ctx): () => void {
  const api = ctx.api;
  // The key lives in `data-menu-panel`, which some adapters write only after
  // refs fire: read it lazily inside the sync rather than once at bind time.
  let key = el.getAttribute("data-menu-panel") ?? "";
  const runtime = menuRuntime(api);
  const { store } = runtime;
  if (key !== "") {
    store.panels.set(key, el);
  }

  const keyboard: KeyboardContext = {
    api,
    store,
    panelKey: key,
    isRoot: false,
    panel: () => el,
  };
  const handlers = createPanelHandlers(() => keyboard);

  const panel = createMenuPanel(key, store);
  const onDismiss = (reason: DismissReason, event: Event): boolean => {
    if (reason === "escape-key") {
      api.closeSubmenu();
      return true;
    }
    if (isInsideMenu(event.target, store, hostAnchor(ctx), runtime.surfaceElement)) {
      api.closeSubmenu();
      return false;
    }
    return closeFromOutside(ctx, runtime, event);
  };

  let wait: (() => void) | null = null;
  let registeredKey: string | null = key === "" ? null : key;
  const sync = (): void => {
    if (registeredKey === null) {
      const read = el.getAttribute("data-menu-panel");
      if (read !== null && read !== "") {
        key = read;
        registeredKey = read;
        store.panels.set(read, el);
      }
    }
    const exiting = ctx.get().closing.includes(key);
    panel.sync({
      element: el,
      active: !exiting,
      press: keepsPress(ctx.options()) ? KEPT_PRESS : undefined,
      anchor: ctx.options().presentation === "sheet" ? undefined : store.items.get(key) ?? undefined,
      placement: MENU_SUBMENU_PLACEMENT,
      position: submenuPosition(el),
      onDismiss,
      handlers,
      loop: findMenuItem(ctx.options().items ?? [], key.split("/"))?.item.loop,
    });
    // The exit is reported back rather than owned: the kernel records that the
    // panel left the chain, whenSettled decides when its animation is over,
    // and endSubmenuExit drops it from the tree.
    if (!exiting) {
      wait?.();
      wait = null;
      return;
    }
    if (!el.isConnected) {
      api.endSubmenuExit(key);
      return;
    }
    if (wait === null) {
      wait = whenSettled(el, () => {
        wait = null;
        api.endSubmenuExit(key);
      });
    }
  };
  sync();
  const offCommit = ctx.onCommit?.(sync);
  const untrackPointer = trackPanelPointer(el, runtime);

  return () => {
    untrackPointer();
    offCommit?.();
    wait?.();
    wait = null;
    panel.dispose();
    store.panels.delete(registeredKey ?? key);
  };
}
