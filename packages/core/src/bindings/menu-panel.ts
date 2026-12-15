// The DOM half of a menu panel, written once for every adapter: the keyboard
// translation from the kernel's decisions into focus, and one panel's life
// while open (a roving focus engine, the panel's own listeners, the dismissals
// and the position against its anchor). Everything is rebuilt when the panel's
// element changes and torn down when it closes, because a closed panel is not a
// layer.
//
// @stable

import type { DismissalOptions, DismissReason } from "@bevelo/dom";
import { layerRoot } from "@bevelo/dom";
import type { Placement, PositionAnchor, PositionOffset, Rect } from "../engines/positioning";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus } from "../engines/roving";
import { MENU_ITEM_SELECTOR } from "../primitives/menu";
import type { PrimitiveMenuApi } from "../primitives/menu";
import { createAnchoredPanel } from "./anchored-panel";

export interface MenuRuntimeStore {
  readonly items: Map<string, HTMLElement>;
  readonly panels: Map<string, HTMLElement>;
  readonly engines: Map<string, RovingFocus>;
}

export interface PanelHandlers {
  readonly keydown: (event: Event) => void;
  readonly focusin: (event: Event) => void;
  readonly focusout: (event: Event) => void;
}

export function isItemDisabled(element: Element): boolean {
  return element.getAttribute("aria-disabled") === "true";
}

/** The row's searchable text, in lower case: the text it names for that, else its visible label. */
export function labelOf(element: HTMLElement): string {
  const named = element.getAttribute("data-label")?.trim() ?? "";
  if (named !== "") return named.toLowerCase();
  const text = element.querySelector("[data-menu-label]")?.textContent?.trim() ?? "";
  // A row whose content is only an icon has no label text, so typeahead takes its name.
  return (text === "" ? (element.getAttribute("aria-label") ?? "").trim() : text).toLowerCase();
}

/** Whether a row is rendered as a link, which keeps its own click. */
export function isLinkRow(element: Element): boolean {
  return element.matches("a[href], area[href]");
}

export function enabledIndex(panel: HTMLElement): number {
  const rows = [...panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)];
  return rows.findIndex((row) => !isItemDisabled(row));
}

export function lastEnabledIndex(panel: HTMLElement): number {
  const rows = [...panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)];
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (row !== undefined && !isItemDisabled(row)) {
      return index;
    }
  }
  return -1;
}

export function isInsideMenu(
  target: EventTarget | null,
  store: MenuRuntimeStore,
  anchor: PositionAnchor | undefined,
  surface: HTMLElement | null,
): boolean {
  if (!(target instanceof Node)) {
    return false;
  }
  for (const panel of store.panels.values()) {
    if (panel.contains(target)) {
      return true;
    }
  }
  if (anchor instanceof Element && anchor.contains(target)) {
    return true;
  }
  return surface !== null && surface.contains(target);
}

export interface KeyboardContext {
  readonly api: PrimitiveMenuApi;
  readonly store: MenuRuntimeStore;
  readonly panelKey: string;
  readonly isRoot: boolean;
  readonly panel: () => HTMLElement | null;
}

/**
 * One panel's keydown, translated from the kernel's decision into focus.
 *
 * The listener is attached natively so it sees the event on the panel before a
 * framework's delegated listener and can honour `defaultPrevented`: the roving
 * engine runs on the same element, and a key it already answered must not also
 * start a typeahead.
 */
export function handlePanelKeyDown(context: KeyboardContext, event: Event): void {
  if (!(event instanceof KeyboardEvent) || event.defaultPrevented || event.isComposing) {
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  const panel = context.panel();
  if (panel === null) {
    return;
  }
  const target = event.target;
  const closest = target instanceof Element ? target.closest(MENU_ITEM_SELECTOR) : null;
  const row = closest instanceof HTMLElement && panel.contains(closest) ? closest : null;
  const rows = [...panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)];
  const entries = rows.map((candidate) => ({
    label: labelOf(candidate),
    disabled: isItemDisabled(candidate),
  }));
  const active = row === null ? -1 : rows.indexOf(row);
  if (row !== null && isLinkRow(row) && (event.key === "Enter" || event.key === " ")) {
    // The link's own click both chooses the row and follows the link.
    event.preventDefault();
    row.click();
    return;
  }
  const action = context.api.keydown({
    key: event.key,
    item: row?.getAttribute("data-menu-key") ?? undefined,
    panel: context.panelKey,
    isRoot: context.isRoot,
    entries,
    active,
  });
  if (action?.type === "activate") {
    // An activation that closes the menu moves focus to the trigger during this
    // keydown; the key's default would then press that trigger and reopen it.
    event.preventDefault();
    return;
  }
  if (action?.type === "focus-entry") {
    const next = rows[action.index];
    if (next === undefined) {
      return;
    }
    const engine = context.store.engines.get(context.panelKey);
    if (engine !== undefined) {
      engine.focus(action.index);
      return;
    }
    next.focus();
  }
}

export function handlePanelFocusIn(context: KeyboardContext, event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }
  const item = target.closest("[data-menu-key]");
  if (item === null) {
    return;
  }
  context.api.setHighlighted(item.getAttribute("data-menu-key") ?? undefined);
}

export function handlePanelFocusOut(context: KeyboardContext, event: Event): void {
  const panel = event.currentTarget;
  const next = (event as FocusEvent).relatedTarget;
  if (!(panel instanceof Element)) {
    return;
  }
  if (next instanceof Node && panel.contains(next)) {
    return;
  }
  context.api.setHighlighted(undefined);
}

export function createPanelHandlers(get: () => KeyboardContext): PanelHandlers {
  return {
    keydown: (event) => handlePanelKeyDown(get(), event),
    focusin: (event) => handlePanelFocusIn(get(), event),
    focusout: (event) => handlePanelFocusOut(get(), event),
  };
}

/** The root panel's folded position inputs; a submenu keeps the engine defaults. */
export interface PanelPosition {
  readonly offset: PositionOffset | undefined;
  readonly alignOffset: PositionOffset | undefined;
  readonly padding: number | undefined;
  readonly boundary: (() => Rect | undefined) | undefined;
  readonly arrow: (() => HTMLElement | undefined) | undefined;
  readonly arrowPadding: number | undefined;
}

export interface MenuPanelSpec {
  readonly element: HTMLElement | null;
  readonly active: boolean;
  readonly anchor: PositionAnchor | undefined;
  readonly placement: Placement;
  readonly position?: PanelPosition | undefined;
  readonly onDismiss: (reason: DismissReason, event: Event) => boolean | void;
  readonly handlers?: PanelHandlers | undefined;
  /** Whether the arrows wrap at the ends. Defaults to true. */
  readonly loop?: boolean | undefined;
  /** How much of an outside press the panel keeps from the page. */
  readonly press?: Pick<DismissalOptions, "consume" | "shield"> | undefined;
  /** Keeps the panel in its host's flow: no positioning, top layer, or layer dismissal. */
  readonly inline?: boolean | undefined;
}

export interface MenuPanel {
  /** Applies one commit of this panel. */
  sync(spec: MenuPanelSpec): void;
  dispose(): void;
}

/**
 * The row that had focus when a panel's binding was torn down. Taking a panel
 * out of the top layer drops the focus inside it, so a binding that comes back
 * for the same element, as React's development remount does, puts it back.
 */
const focusAtTeardown = /* @__PURE__ */ new WeakMap<HTMLElement, HTMLElement>();

/** One panel's DOM life, registered in the store under `key` while open. */
export function createMenuPanel(key: string, store: MenuRuntimeStore): MenuPanel {
  let element: HTMLElement | null = null;
  let engine: RovingFocus | undefined;
  let detach: (() => void) | undefined;
  let onDismiss: MenuPanelSpec["onDismiss"] = () => false;
  let overlay = false;
  const anchored = createAnchoredPanel({
    isOpen: () => true,
    dismiss: (reason, event) => onDismiss(reason, event),
  });

  const restoreFocus = (panel: HTMLElement): void => {
    const row = focusAtTeardown.get(panel);
    focusAtTeardown.delete(panel);
    const active = panel.ownerDocument.activeElement;
    if (row !== undefined && panel.contains(row) && (active === null || active === panel.ownerDocument.body)) {
      row.focus({ preventScroll: true });
    }
  };

  const teardown = (): void => {
    store.engines.delete(key);
    if (element === null) return;
    const active = element.ownerDocument.activeElement;
    if (active instanceof HTMLElement && element.contains(active)) {
      focusAtTeardown.set(element, active);
    }
    detach?.();
    detach = undefined;
    anchored.dispose();
    engine?.destroy();
    engine = undefined;
    element.removeAttribute("data-placement");
    element = null;
  };

  return {
    sync(spec) {
      if (spec.element === null || !spec.active) {
        teardown();
        return;
      }
      onDismiss = spec.onDismiss;
      if (spec.element !== element) {
        teardown();
        const panel = spec.element;
        element = panel;
        engine = createRovingFocus(panel, {
          itemSelector: MENU_ITEM_SELECTOR,
          orientation: "vertical",
          loop: spec.loop ?? true,
          focusableWhenDisabled: true,
          // Tab leaves the menu, so no row is a tab stop.
          tabStop: false,
        });
        const handlers = spec.handlers;
        if (handlers !== undefined) {
          panel.addEventListener("keydown", handlers.keydown);
          panel.addEventListener("focusin", handlers.focusin);
          panel.addEventListener("focusout", handlers.focusout);
          detach = () => {
            panel.removeEventListener("keydown", handlers.keydown);
            panel.removeEventListener("focusin", handlers.focusin);
            panel.removeEventListener("focusout", handlers.focusout);
          };
        }
      }
      if (engine === undefined) return;
      store.engines.set(key, engine);
      engine.refresh();
      if (spec.inline === true) {
        if (overlay) {
          anchored.dispose();
          overlay = false;
        }
        spec.element.removeAttribute("data-placement");
      } else {
        anchored.sync(spec.element, {
          press: spec.press,
          anchor: spec.anchor,
          placement: spec.placement,
          offset: spec.position?.offset,
          alignOffset: spec.position?.alignOffset,
          padding: spec.position?.padding,
          boundary: spec.position?.boundary,
          arrow: spec.position?.arrow,
          arrowPadding: spec.position?.arrowPadding,
        });
        overlay = true;
      }
      restoreFocus(spec.element);
    },
    dispose: teardown,
  };
}

const LONG_PRESS_DELAY = 500;
const LONG_PRESS_SLOP = 8;
export const POINT_ANCHOR_ATTRIBUTE = "data-menu-point-anchor";

/** Creates or reuses a zero-sized fixed marker in the layer root at a viewport point. */
export function pointAnchor(doc: Document, existing: HTMLElement | null): HTMLElement {
  const marker =
    existing !== null && existing.hasAttribute(POINT_ANCHOR_ATTRIBUTE)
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
  return marker;
}

/** Writes attributes on the host's context area, remembering original values for teardown. */
export function writeSurface(
  element: HTMLElement,
  written: Map<string, string | null>,
  attrs: Record<string, string | undefined>,
): void {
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
}

export interface SurfaceAction {
  openFromContext(anchor: Element): void;
}

/** Binds contextmenu and touch long-press gestures onto a menu context trigger surface. */
export function bindSurface(
  element: HTMLElement,
  action: ((anchor: Element) => void) | { readonly current: SurfaceAction },
  anchorFor: (point: { x: number; y: number }) => HTMLElement,
  written: Map<string, string | null>,
): () => void {
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  let pressOrigin: { x: number; y: number } | undefined;

  const openFrom = (anchor: Element): void => {
    if (typeof action === "function") {
      action(anchor);
    } else {
      action.current.openFromContext(anchor);
    }
  };

  const cancelPress = (): void => {
    if (pressTimer !== undefined) {
      clearTimeout(pressTimer);
      pressTimer = undefined;
    }
    pressOrigin = undefined;
  };

  const onContextMenu = (event: Event): void => {
    if (event.defaultPrevented) {
      return;
    }
    event.preventDefault();
    const pointer = (event as PointerEvent).pointerType;
    const keyboard =
      (event as MouseEvent).button !== 2 && pointer !== "touch" && pointer !== "pen";
    const target = event.target;
    if (keyboard) {
      openFrom(target instanceof Element ? target : element);
      return;
    }
    const point = event as MouseEvent;
    openFrom(anchorFor({ x: point.clientX, y: point.clientY }));
  };

  const onPressStart = (event: Event): void => {
    const pointer = event as PointerEvent;
    if (pointer.pointerType !== "touch" || pointer.button > 0 || pointer.isPrimary === false) {
      return;
    }
    cancelPress();
    pressOrigin = { x: pointer.clientX, y: pointer.clientY };
    pressTimer = setTimeout(() => {
      pressTimer = undefined;
      const origin = pressOrigin;
      pressOrigin = undefined;
      if (origin === undefined) {
        return;
      }
      openFrom(anchorFor(origin));
    }, LONG_PRESS_DELAY);
  };

  const onPressMove = (event: Event): void => {
    const origin = pressOrigin;
    if (origin === undefined) {
      return;
    }
    const pointer = event as PointerEvent;
    if (
      Math.abs(pointer.clientX - origin.x) > LONG_PRESS_SLOP ||
      Math.abs(pointer.clientY - origin.y) > LONG_PRESS_SLOP
    ) {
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

  return () => {
    cancelPress();
    for (const [name, value] of written) {
      if (value === null) {
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, value);
      }
    }
    element.removeEventListener("contextmenu", onContextMenu);
    element.removeEventListener("pointerdown", onPressStart);
    element.removeEventListener("pointermove", onPressMove);
    element.removeEventListener("pointerup", onPressEnd);
    element.removeEventListener("pointercancel", onPressEnd);
    element.removeEventListener("pointerleave", onPressEnd);
  };
}
