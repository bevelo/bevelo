// The DOM half of a menu panel, written once for every adapter: the keyboard
// translation from the kernel's decisions into focus, and one panel's life
// while open (a roving focus engine, the panel's own listeners, the dismissals
// and the position against its anchor). Everything is rebuilt when the panel's
// element changes and torn down when it closes, because a closed panel is not a
// layer.
//
// @experimental — the shape may change in any minor release.

import type { DismissReason } from "@ui-kit/dom";
import type { Rect } from "../engines/positioning";
import type { Placement } from "../engines/positioning";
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

/** The row's searchable text: the visible label, in lower case. */
export function labelOf(element: HTMLElement): string {
  return element.querySelector("[data-menu-label]")?.textContent?.trim().toLowerCase() ?? "";
}

export function enabledIndex(panel: HTMLElement): number {
  const rows = [...panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)];
  return rows.findIndex((row) => !isItemDisabled(row));
}

export function isInsideMenu(
  target: EventTarget | null,
  store: MenuRuntimeStore,
  anchor: Element | undefined,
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
  if (anchor !== undefined && anchor.contains(target)) {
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
  const action = context.api.keydown({
    key: event.key,
    item: row?.getAttribute("data-menu-key") ?? undefined,
    panel: context.panelKey,
    isRoot: context.isRoot,
    entries,
    active,
  });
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
  if (item === null || isItemDisabled(item)) {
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
  readonly offset: number | undefined;
  readonly alignOffset: number | undefined;
  readonly padding: number | undefined;
  readonly boundary: (() => Rect | undefined) | undefined;
  readonly arrow: (() => HTMLElement | undefined) | undefined;
  readonly arrowPadding: number | undefined;
}

export interface MenuPanelSpec {
  readonly element: HTMLElement | null;
  readonly active: boolean;
  readonly anchor: Element | undefined;
  readonly placement: Placement;
  readonly position?: PanelPosition | undefined;
  readonly onDismiss: (reason: DismissReason, event: Event) => boolean | void;
  readonly handlers?: PanelHandlers | undefined;
}

export interface MenuPanel {
  /** Applies one commit of this panel. */
  sync(spec: MenuPanelSpec): void;
  dispose(): void;
}

/** One panel's DOM life, registered in the store under `key` while open. */
export function createMenuPanel(key: string, store: MenuRuntimeStore): MenuPanel {
  let element: HTMLElement | null = null;
  let engine: RovingFocus | undefined;
  let detach: (() => void) | undefined;
  let onDismiss: MenuPanelSpec["onDismiss"] = () => false;
  const anchored = createAnchoredPanel({
    isOpen: () => true,
    dismiss: (reason, event) => onDismiss(reason, event),
  });

  const teardown = (): void => {
    store.engines.delete(key);
    if (element === null) return;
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
        engine = createRovingFocus(panel, { itemSelector: MENU_ITEM_SELECTOR, orientation: "vertical", loop: true });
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
      anchored.sync(spec.element, {
        anchor: spec.anchor,
        placement: spec.placement,
        offset: spec.position?.offset,
        alignOffset: spec.position?.alignOffset,
        padding: spec.position?.padding,
        boundary: spec.position?.boundary,
        arrow: spec.position?.arrow,
        arrowPadding: spec.position?.arrowPadding,
      });
    },
    dispose: teardown,
  };
}
