// The DOM half of the navigation menu, written once for every adapter. The
// adapter registers each item, trigger and panel by item id and hands over the
// bar, the viewport and the indicator; the surface keeps the viewport sized
// from the open panel and positioned against its trigger, the indicator on the
// item it belongs under, one resize observer on both, the dismissals, and the
// focus moves the primitive asks for.
//
// Three orders live here, because only the DOM knows them:
//
// - **The bar's own order.** The items in the list, read from the page, so an
//   item the host rendered without registering still counts.
// - **The Tab order while a panel is open.** The open panel's stops sit right
//   after its trigger, wherever the panel actually renders. Tab past either end
//   leaves the bar, which closes it.
// - **Arrow movement inside a panel.** Down and Up walk the panel's own stops,
//   except where the stop edits text and wants the key itself.
//
// @stable

import {
  directionOfKeyEvent,
  focusables,
  focusFirst,
  isTabbable,
  nextTabbable,
} from "@bevelo/dom";
import type { PrimitiveNavigationMenuApi, PrimitiveNavigationMenuState } from "../primitives/navigation-menu";
import type { PositionElementOptions } from "../engines/positioning";
import { createAnchoredPanel } from "./anchored-panel";

export interface NavigationSurfaceElements {
  readonly nav: HTMLElement | null;
  readonly viewport: HTMLElement | null;
  readonly indicator: HTMLElement | null;
}

export interface NavigationSurface {
  /** A ref for one trigger: the element, or null when it unmounts. */
  button(id: string, node: Element | null): void;
  /** A ref for one item's row, which holds its trigger or its link. */
  item(id: string, node: Element | null): void;
  /** A ref for one panel. */
  panel(id: string, node: Element | null): void;
  /** The panel element registered for an item, for a caller that walks its stops. */
  panelOf(id: string): HTMLElement | undefined;
  /** Applies the primitive's focus request, once per token. Call after each commit. */
  syncFocus(): void;
  /** Applies one commit of the viewport, its position and the indicator. */
  sync(elements: NavigationSurfaceElements, position: PositionElementOptions): void;
  /** Follows the item under the pointer, for an indicator with `indicatorFollowHover`. */
  hoverItem(id: string | undefined): void;
  dispose(): void;
}

const ITEM_SELECTOR = '[data-slot="navigation-menu-item"]';
const LIST_SELECTOR = '[data-slot="navigation-menu-list"]';
const LINK_SELECTOR = '[data-slot="navigation-menu-link"]';
const CONTENT_SELECTOR = '[data-slot="navigation-menu-content"]';

/** The border a `border-box` element adds around its padding box. */
function borderFrameOf(element: HTMLElement): { width: number; height: number } {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (!style || style.boxSizing !== "border-box") return { width: 0, height: 0 };
  const sum = (...names: string[]): number =>
    names.reduce((total, name) => total + (parseFloat(style.getPropertyValue(name)) || 0), 0);
  return {
    width: sum("border-left-width", "border-right-width"),
    height: sum("border-top-width", "border-bottom-width"),
  };
}

/** The rows of this bar's own list, in page order; a nested bar's rows are its own. */
function navigationItemsOf(nav: HTMLElement): HTMLElement[] {
  const list = nav.querySelector<HTMLElement>(LIST_SELECTOR);
  if (list === null) return [];
  return [...list.querySelectorAll<HTMLElement>(ITEM_SELECTOR)].filter(
    (item) => item.closest(LIST_SELECTOR) === list,
  );
}

/** The one element a row offers the keyboard: its trigger, or its link. */
function rowStop(item: HTMLElement): HTMLElement | undefined {
  return focusables(item).find((element) => isTabbable(element));
}

export function createNavigationSurface(
  api: PrimitiveNavigationMenuApi,
  state: () => PrimitiveNavigationMenuState,
): NavigationSurface {
  const buttons = new Map<string, HTMLElement>();
  const rows = new Map<string, HTMLElement>();
  const panels = new Map<string, HTMLElement>();
  let elements: NavigationSurfaceElements = { nav: null, viewport: null, indicator: null };
  let appliedFocus = state().focusToken;
  let resize: ResizeObserver | undefined;
  let resizeTargets: HTMLElement[] = [];
  let hovered: string | undefined;
  // Without a viewport the open panel is the positioned box itself. The last
  // one stays the anchored panel's element after it closes, so its exit and its
  // dismissals are released on the element they were taken on.
  let positionedPanel: HTMLElement | undefined;
  const anchored = createAnchoredPanel({
    isOpen: () => api.visibleOpenId() !== undefined,
    dismiss: (reason, event) => {
      if (reason === "escape-key") {
        api.dismiss("escape", event);
        return true;
      }
      // A press inside the bar belongs to the bar: the trigger's own click
      // toggles it, and closing here would make that click reopen the panel.
      if (elements.nav !== null && event.target instanceof Node && elements.nav.contains(event.target)) return false;
      api.dismiss("outside", event);
      return true;
    },
  });

  const openParts = (): { anchor: HTMLElement | undefined; panel: HTMLElement | undefined } => {
    const open = api.visibleOpenId();
    return {
      anchor: open === undefined ? undefined : buttons.get(open),
      panel: open === undefined ? undefined : panels.get(open),
    };
  };

  /** The element the indicator sits under: the hovered row, the open trigger, or the row marked as the current page. */
  const indicatorAnchor = (): HTMLElement | undefined => {
    if (hovered !== undefined) {
      const row = rows.get(hovered);
      if (row !== undefined) return rowStop(row) ?? row;
    }
    const open = openParts().anchor;
    if (open !== undefined) return open;
    const nav = elements.nav;
    if (nav === null) return undefined;
    for (const item of navigationItemsOf(nav)) {
      const current = item.querySelector<HTMLElement>("[data-current]");
      if (current !== null) return current;
    }
    return undefined;
  };

  const syncIndicator = (): void => {
    const { nav, indicator } = elements;
    if (nav === null || indicator === null) return;
    const anchor = indicatorAnchor();
    if (anchor === undefined) {
      indicator.removeAttribute("data-visible");
      return;
    }
    const box = anchor.getBoundingClientRect();
    const frame = nav.getBoundingClientRect();
    const left = box.left - frame.left + nav.scrollLeft;
    const top = box.top - frame.top + nav.scrollTop;
    indicator.style.setProperty("--active-item-left", left + "px");
    indicator.style.setProperty("--active-item-right", left + box.width + "px");
    indicator.style.setProperty("--active-item-top", top + "px");
    indicator.style.setProperty("--active-item-bottom", top + box.height + "px");
    indicator.style.setProperty("--active-item-width", box.width + "px");
    indicator.style.setProperty("--active-item-height", box.height + "px");
    indicator.setAttribute("data-visible", "");
  };

  /** The panel's size, as the shared viewport's own box. */
  const measureViewport = (): void => {
    const viewport = elements.viewport;
    const panel = openParts().panel;
    if (viewport === null || panel === undefined) return;
    const box = panel.getBoundingClientRect();
    const frame = borderFrameOf(viewport);
    viewport.style.setProperty("--viewport-width", box.width + frame.width + "px");
    viewport.style.setProperty("--viewport-height", box.height + frame.height + "px");
  };

  /** The box the engine positions: the shared viewport, or the panel itself. */
  const positionedElement = (): HTMLElement | null => {
    if (elements.viewport !== null) return elements.viewport;
    const panel = openParts().panel;
    if (panel !== undefined) positionedPanel = panel;
    return positionedPanel ?? null;
  };

  let lastPosition: PositionElementOptions = {};
  const reposition = (): void => {
    const box = positionedElement();
    const anchor = openParts().anchor;
    if (box !== null && anchor !== undefined) anchored.sync(box, { ...lastPosition, anchor });
  };

  const retargetResize = (targets: readonly (HTMLElement | undefined)[]): void => {
    if (typeof ResizeObserver === "undefined") return;
    const next = targets.filter((target): target is HTMLElement => target !== undefined);
    if (resize === undefined) {
      if (next.length === 0) return;
      resize = new ResizeObserver(() => {
        measureViewport();
        syncIndicator();
        reposition();
      });
    }
    for (const target of resizeTargets) if (!next.includes(target)) resize.unobserve(target);
    for (const target of next) if (!resizeTargets.includes(target)) resize.observe(target);
    resizeTargets = next;
  };

  return {
    button(id, node) {
      if (node instanceof HTMLElement) buttons.set(id, node);
      else buttons.delete(id);
    },
    item(id, node) {
      if (node instanceof HTMLElement) rows.set(id, node);
      else rows.delete(id);
    },
    panel(id, node) {
      if (node instanceof HTMLElement) {
        panels.set(id, node);
        return;
      }
      if (positionedPanel === panels.get(id)) positionedPanel = undefined;
      panels.delete(id);
    },
    panelOf(id) {
      return panels.get(id);
    },
    hoverItem(id) {
      if (hovered === id) return;
      hovered = id;
      syncIndicator();
    },
    syncFocus() {
      const current = state();
      if (current.focusToken === appliedFocus) return;
      appliedFocus = current.focusToken;
      const target = current.focusTarget;
      if (target === undefined) return;
      if (current.focusKind === "panel") {
        // A controlled host that declined the open has no visible panel to focus.
        if (api.visibleOpenId() !== target) return;
        const panel = panels.get(target);
        if (panel !== undefined) focusFirst(panel, { fallback: panel });
        return;
      }
      // Restoring focus is the close path: a controlled host that kept the panel
      // open must keep focus where it was.
      if (current.focusKind === "restore" && api.visibleOpenId() === target) return;
      const button = buttons.get(target);
      if (button !== undefined) {
        button.focus();
        return;
      }
      // A row with no trigger, like a plain link, is reached through its row.
      const row = rows.get(target);
      if (row !== undefined) rowStop(row)?.focus();
    },
    sync(next, position) {
      elements = next;
      lastPosition = position;
      const { anchor, panel } = openParts();
      const box = positionedElement();
      const live = anchor !== undefined && panel !== undefined;
      if (box !== null) {
        if (live) {
          // The engine writes a transform in viewport coordinates, so the box is
          // an overlay: position fixed is what makes those coordinates mean what
          // the engine measured.
          box.style.position = "fixed";
          box.style.left = "0";
          box.style.top = "0";
          retargetResize([panel, anchor]);
          measureViewport();
        } else {
          retargetResize([]);
        }
        anchored.sync(box, { ...position, anchor: live ? anchor : undefined });
      } else {
        retargetResize([]);
      }
      syncIndicator();
    },
    dispose() {
      anchored.dispose();
      retargetResize([]);
      elements.indicator?.removeAttribute("data-visible");
      resize?.disconnect();
      resize = undefined;
      resizeTargets = [];
      buttons.clear();
      rows.clear();
      panels.clear();
    },
  };
}


// ---------------------------------------------------------------------------
// The slot-bound half: one runtime per instance, keyed on the api the slots
// share. Elements name themselves: a row carries `data-item-value`, a trigger
// `data-value` and a panel `data-menu-panel`, so the binds need no part address.
// ---------------------------------------------------------------------------

import type { PrimitiveBoundContext } from "../primitive";
import type { PrimitiveNavigationMenuOptions } from "../primitives/navigation-menu";

type Ctx = PrimitiveBoundContext<
  PrimitiveNavigationMenuOptions,
  PrimitiveNavigationMenuState,
  PrimitiveNavigationMenuApi
>;

interface NavigationRuntime {
  readonly api: PrimitiveNavigationMenuApi;
  readonly surface: NavigationSurface;
  readonly elements: { nav: HTMLElement | null; viewport: HTMLElement | null; indicator: HTMLElement | null };
}

const runtimes = new WeakMap<object, NavigationRuntime>();

function navigationRuntime(api: PrimitiveNavigationMenuApi, state: () => PrimitiveNavigationMenuState): NavigationRuntime {
  let runtime = runtimes.get(api);
  if (runtime === undefined) {
    runtime = {
      api,
      surface: createNavigationSurface(api, state),
      elements: { nav: null, viewport: null, indicator: null },
    };
    runtimes.set(api, runtime);
  }
  return runtime;
}

/** Reads the position props the host reserved in the options. */
function positionOf(options: PrimitiveNavigationMenuOptions): PositionElementOptions {
  // The host passes a thunk: object identities change every render, and the
  // kernel's payload diff exempts functions precisely so configuration like
  // this can flow without resynchronizing state.
  const position = (options as { position?: PositionElementOptions | (() => PositionElementOptions) }).position;
  if (typeof position === "function") return position();
  return position ?? {};
}

/**
 * The bar's alignment is logical. The engine's is physical, so a bar read
 * right-to-left swaps the two ends before it measures.
 */
function mirrorPlacement(
  position: PositionElementOptions,
  nav: HTMLElement | null,
): PositionElementOptions {
  const placement = position.placement;
  if (nav === null || placement === undefined) return position;
  if (directionOfKeyEvent({ target: nav }) !== "rtl") return position;
  const mirrored = placement.endsWith("-start")
    ? placement.slice(0, -"-start".length) + "-end"
    : placement.endsWith("-end")
      ? placement.slice(0, -"-end".length) + "-start"
      : placement;
  return mirrored === placement
    ? position
    : { ...position, placement: mirrored as typeof placement };
}

/** One commit of the whole surface: focus requests, then measurement. */
function syncRuntime(ctx: Ctx, runtime: NavigationRuntime): void {
  runtime.surface.syncFocus();
  runtime.surface.sync(
    runtime.elements,
    mirrorPlacement(positionOf(ctx.options()), runtime.elements.nav),
  );
}

/** Whether a key press carries a modifier that means something else to the browser. */
function plainPress(event: KeyboardEvent): boolean {
  return !event.ctrlKey && !event.metaKey && !event.altKey;
}

/**
 * Where Tab goes while a panel is open: every row's own stop, with the open
 * panel's stops right after the row that opened it. The panel's stops belong
 * there however the page lays the panel out, which is what makes a shared
 * viewport read as part of the bar.
 */
function tabStops(nav: HTMLElement, panel: HTMLElement | undefined, openId: string | undefined): HTMLElement[] {
  const stops: HTMLElement[] = [];
  for (const item of navigationItemsOf(nav)) {
    const stop = rowStop(item);
    if (stop !== undefined) stops.push(stop);
    if (panel !== undefined && item.getAttribute("data-item-value") === openId) {
      stops.push(...focusables(panel).filter((element) => isTabbable(element)));
    }
  }
  return stops;
}

/** The last tab stop in the page before the bar. */
function previousTabbableOutside(nav: HTMLElement): HTMLElement | undefined {
  const body = nav.ownerDocument.body;
  if (body === null) return undefined;
  return focusables(body)
    .filter(
      (element) =>
        !nav.contains(element) &&
        (nav.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING) !== 0,
    )
    .at(-1);
}

/** Moves Tab and the panel's arrows along the orders only the page knows. */
function bindNavigationKeys(nav: HTMLElement, ctx: Ctx, runtime: NavigationRuntime): () => void {
  const api = ctx.api;
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || !plainPress(event)) return;
    const open = api.visibleOpenId();
    if (open === undefined) return;
    const panel = runtime.surface.panelOf(open);
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (event.key === "Tab") {
      const stops = tabStops(nav, panel, open);
      const from = stops.findIndex((stop) => stop === target || stop.contains(target));
      if (from === -1) return;
      event.preventDefault();
      const next = stops[from + (event.shiftKey ? -1 : 1)];
      if (next !== undefined) {
        next.focus();
        return;
      }
      // Tab past either end of the bar leaves it, and a bar nobody is in closes.
      api.dismiss("focus-out", event);
      const outside = event.shiftKey
        ? previousTabbableOutside(nav)
        : nextTabbable(nav, panel ?? undefined);
      outside?.focus();
      return;
    }
    if (panel === undefined || !panel.contains(target) || target.isContentEditable) return;
    const back = event.key === "ArrowUp";
    if (!back && event.key !== "ArrowDown") return;
    const stops = focusables(panel).filter((element) => isTabbable(element));
    const from = stops.indexOf(target);
    if (from === -1) return;
    const next = stops[Math.min(Math.max(from + (back ? -1 : 1), 0), stops.length - 1)];
    if (next === undefined) return;
    event.preventDefault();
    next.focus();
  };
  const onFocusOut = (event: FocusEvent): void => {
    const to = event.relatedTarget;
    const open = api.visibleOpenId();
    if (open === undefined) return;
    if (to instanceof Node && (nav.contains(to) || runtime.surface.panelOf(open)?.contains(to) === true)) return;
    if (to === null) return;
    api.dismiss("focus-out", event);
  };
  const onClick = (event: MouseEvent): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest(LINK_SELECTOR);
    // Only a link inside a panel closes the bar; a top-level one is the page
    // the bar already sits on.
    if (link === null || link.closest(CONTENT_SELECTOR) === null) return;
    api.selectLink(event);
  };
  const onPointerOver = (event: PointerEvent): void => {
    if (event.pointerType === "touch" || ctx.options().indicatorFollowHover !== true) return;
    const target = event.target;
    const row = target instanceof Element ? target.closest<HTMLElement>(ITEM_SELECTOR) : null;
    const value = row?.getAttribute("data-item-value");
    runtime.surface.hoverItem(row !== null && value !== null ? value ?? undefined : undefined);
  };
  const onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    runtime.surface.hoverItem(undefined);
  };
  nav.addEventListener("keydown", onKeyDown);
  nav.addEventListener("focusout", onFocusOut);
  nav.addEventListener("click", onClick);
  nav.addEventListener("pointerover", onPointerOver);
  nav.addEventListener("pointerleave", onPointerLeave);
  return () => {
    nav.removeEventListener("keydown", onKeyDown);
    nav.removeEventListener("focusout", onFocusOut);
    nav.removeEventListener("click", onClick);
    nav.removeEventListener("pointerover", onPointerOver);
    nav.removeEventListener("pointerleave", onPointerLeave);
  };
}

/**
 * Whether a node the pointer moved to is still on the bar's surface: the row
 * strip, the open panel or the viewport. A pointer crossing from a trigger into
 * the panel it opened never leaves, so a zero close delay cannot fire between
 * the two elements.
 */
function onSurface(runtime: NavigationRuntime, to: Node): boolean {
  const { nav, viewport } = runtime.elements;
  if (viewport?.contains(to) === true) return true;
  const open = runtime.api.visibleOpenId();
  const panel = open === undefined ? null : runtime.surface.panelOf(open);
  if (panel?.contains(to) === true) return true;
  const list = nav?.querySelector<HTMLElement>(LIST_SELECTOR) ?? null;
  return list?.contains(to) === true;
}

/** A trigger registers under its item id so the surface can position and focus it.
 * Registration is a commit-time act rather than a bind-time one: some adapters
 * run refs before the kernel writes the part's attributes, and the id lives in
 * `data-value`, so the bind retries until the attribute lands. It also owns the
 * hover, where the pointer's own destination says whether it left the bar. */
export function bindNavigationTrigger(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = navigationRuntime(ctx.api, ctx.get);
  let registered: string | null = null;
  const sync = (): void => {
    if (registered === null) {
      const id = el.getAttribute("data-value");
      if (id !== null) {
        registered = id;
        runtime.surface.button(id, el);
      }
    }
    syncRuntime(ctx, runtime);
  };
  sync();
  // A touch has no resting pointer: a tap is the whole gesture, and the slot's
  // click handler owns it.
  const onOver = (event: PointerEvent): void => {
    if (event.pointerType === "touch" || registered === null) return;
    ctx.api.hover(registered);
  };
  const onOut = (event: PointerEvent): void => {
    if (event.pointerType === "touch" || registered === null) return;
    const to = event.relatedTarget;
    // Still on the bar's surface: either inside this trigger, or on the way to
    // the panel it opened.
    if (to instanceof Node && (el.contains(to) || onSurface(runtime, to))) return;
    ctx.api.leave(registered);
  };
  // Both pairs: the bubbling one and the row's own. A host that synthesizes
  // enter and leave from over and out delivers only one of them, and either
  // answer is the same intent read twice.
  for (const type of ["pointerover", "pointerenter"]) el.addEventListener(type, onOver as EventListener);
  for (const type of ["pointerout", "pointerleave"]) el.addEventListener(type, onOut as EventListener);
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    for (const type of ["pointerover", "pointerenter"]) el.removeEventListener(type, onOver as EventListener);
    for (const type of ["pointerout", "pointerleave"]) el.removeEventListener(type, onOut as EventListener);
    if (registered !== null) runtime.surface.button(registered, null);
  };
}

/** A row registers under its item id so the arrows and the indicator can reach
 * what it holds, whether that is a trigger or a plain link. */
export function bindNavigationItem(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = navigationRuntime(ctx.api, ctx.get);
  let registered: string | null = null;
  const sync = (): void => {
    if (registered === null) {
      const id = el.getAttribute("data-item-value");
      if (id !== null) {
        registered = id;
        runtime.surface.item(id, el);
      }
    }
  };
  sync();
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    if (registered !== null) runtime.surface.item(registered, null);
  };
}

/**
 * Whether the keyboard is inside the open panel. Someone working in there keeps
 * it open, so the pointer leaving the surface closes nothing.
 */
function worksInPanel(el: HTMLElement, runtime: NavigationRuntime): boolean {
  const active = el.ownerDocument.activeElement;
  if (!(active instanceof Node)) return false;
  const open = runtime.api.visibleOpenId();
  const panel = open === undefined ? null : runtime.surface.panelOf(open);
  return panel?.contains(active) === true;
}

/** A panel registers under its item id so the viewport can size itself from it.
 * Commit-time registration for the same reason as the trigger's. */
export function bindNavigationPanel(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = navigationRuntime(ctx.api, ctx.get);
  let registered: string | null = null;
  const sync = (): void => {
    if (registered === null) {
      const id = el.getAttribute("data-menu-panel");
      if (id !== null) {
        registered = id;
        runtime.surface.panel(id, el);
      }
    }
    syncRuntime(ctx, runtime);
  };
  sync();
  const onBeforeMatch = (): void => {
    const id = el.getAttribute("data-menu-panel");
    if (id !== null) ctx.api.found(id);
  };
  const onEnter = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") ctx.api.enterSurface();
  };
  const onLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    const to = event.relatedTarget;
    const runtimeElements = runtime.elements;
    if (
      to instanceof Node &&
      (runtimeElements.nav?.contains(to) === true || runtimeElements.viewport?.contains(to) === true)
    ) {
      return;
    }
    if (worksInPanel(el, runtime)) return;
    ctx.api.leaveSurface();
  };
  el.addEventListener("beforematch", onBeforeMatch);
  el.addEventListener("pointerenter", onEnter);
  el.addEventListener("pointerleave", onLeave);
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    el.removeEventListener("beforematch", onBeforeMatch);
    el.removeEventListener("pointerenter", onEnter);
    el.removeEventListener("pointerleave", onLeave);
    if (registered !== null) runtime.surface.panel(registered, null);
  };
}

/** The bar: the surface's frame of reference, and the sync driver for everything. */
export function bindNavigationRoot(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = navigationRuntime(ctx.api, ctx.get);
  runtime.elements.nav = el;
  const releaseKeys = bindNavigationKeys(el, ctx, runtime);
  const sync = (): void => syncRuntime(ctx, runtime);
  sync();
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    releaseKeys();
    if (runtime.elements.nav === el) runtime.elements.nav = null;
    runtime.surface.dispose();
    runtimes.delete(ctx.api);
    ctx.api.cancel();
  };
}

/** The viewport registers and drives the sync; its own measurement is the point. */
export function bindNavigationViewport(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = navigationRuntime(ctx.api, ctx.get);
  runtime.elements.viewport = el;
  const sync = (): void => syncRuntime(ctx, runtime);
  sync();
  const onEnter = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") ctx.api.enterSurface();
  };
  const onLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    const to = event.relatedTarget;
    if (to instanceof Node && runtime.elements.nav?.contains(to) === true) return;
    if (worksInPanel(el, runtime)) return;
    ctx.api.leaveSurface();
  };
  el.addEventListener("pointerenter", onEnter);
  el.addEventListener("pointerleave", onLeave);
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    el.removeEventListener("pointerenter", onEnter);
    el.removeEventListener("pointerleave", onLeave);
    if (runtime.elements.viewport === el) runtime.elements.viewport = null;
  };
}

/** The indicator registers and drives the sync; the item it belongs under is its anchor. */
export function bindNavigationIndicator(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = navigationRuntime(ctx.api, ctx.get);
  runtime.elements.indicator = el;
  const sync = (): void => syncRuntime(ctx, runtime);
  sync();
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    if (runtime.elements.indicator === el) runtime.elements.indicator = null;
  };
}
