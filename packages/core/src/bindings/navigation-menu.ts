// The DOM half of the navigation menu, written once for every adapter. The
// adapter registers each trigger and panel by item id and hands over the bar,
// the viewport and the indicator; the surface keeps the viewport sized from the
// open panel and positioned against its trigger, the indicator on the open
// trigger, one resize observer on both, the dismissals, and the focus moves the
// primitive asks for.
//
// @experimental — the shape may change in any minor release.

import { focusFirst } from "@ui-kit/dom";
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
  /** A ref for one panel. */
  panel(id: string, node: Element | null): void;
  /** Applies the primitive's focus request, once per token. Call after each commit. */
  syncFocus(): void;
  /** Applies one commit of the viewport, its position and the indicator. */
  sync(elements: NavigationSurfaceElements, position: PositionElementOptions): void;
  dispose(): void;
}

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

export function createNavigationSurface(
  api: PrimitiveNavigationMenuApi,
  state: () => PrimitiveNavigationMenuState,
): NavigationSurface {
  const buttons = new Map<string, HTMLElement>();
  const panels = new Map<string, HTMLElement>();
  let elements: NavigationSurfaceElements = { nav: null, viewport: null, indicator: null };
  let appliedFocus = state().focusToken;
  let resize: ResizeObserver | undefined;
  let resizeTargets: HTMLElement[] = [];
  const anchored = createAnchoredPanel({
    isOpen: () => true,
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

  const syncIndicator = (): void => {
    const { nav, indicator } = elements;
    if (nav === null || indicator === null) return;
    const anchor = openParts().anchor;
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

  const measureViewport = (): void => {
    const viewport = elements.viewport;
    const panel = openParts().panel;
    if (viewport === null || panel === undefined) return;
    const box = panel.getBoundingClientRect();
    const frame = borderFrameOf(viewport);
    viewport.style.setProperty("--viewport-width", box.width + frame.width + "px");
    viewport.style.setProperty("--viewport-height", box.height + frame.height + "px");
  };

  let lastPosition: PositionElementOptions = {};
  const reposition = (): void => {
    const { viewport } = elements;
    const anchor = openParts().anchor;
    if (viewport !== null && anchor !== undefined) anchored.sync(viewport, { ...lastPosition, anchor });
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

  const releaseSurface = (): void => {
    anchored.dispose();
    retargetResize([]);
    elements.indicator?.removeAttribute("data-visible");
  };

  return {
    button(id, node) {
      if (node instanceof HTMLElement) buttons.set(id, node);
      else buttons.delete(id);
    },
    panel(id, node) {
      if (node instanceof HTMLElement) panels.set(id, node);
      else panels.delete(id);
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
      buttons.get(target)?.focus();
    },
    sync(next, position) {
      elements = next;
      lastPosition = position;
      const { nav, viewport } = next;
      const { anchor, panel } = openParts();
      if (nav === null || viewport === null || anchor === undefined || panel === undefined) {
        releaseSurface();
        return;
      }
      // The engine writes a transform in viewport coordinates, so the box is an
      // overlay: position fixed is what makes those coordinates mean what the
      // engine measured.
      viewport.style.position = "fixed";
      viewport.style.left = "0";
      viewport.style.top = "0";
      retargetResize([panel, anchor]);
      measureViewport();
      anchored.sync(viewport, { ...position, anchor });
      syncIndicator();
    },
    dispose() {
      releaseSurface();
      resize?.disconnect();
      resize = undefined;
      resizeTargets = [];
      buttons.clear();
      panels.clear();
    },
  };
}


// ---------------------------------------------------------------------------
// The slot-bound half: one runtime per instance, keyed on the api the slots
// share. Elements name themselves: a trigger carries `data-value`, a panel
// carries `data-menu-panel`, so the binds need no part address.
// ---------------------------------------------------------------------------

import type { PrimitiveBoundContext } from "../primitive";
import type { PrimitiveNavigationMenuOptions } from "../primitives/navigation-menu";

type Ctx = PrimitiveBoundContext<
  PrimitiveNavigationMenuOptions,
  PrimitiveNavigationMenuState,
  PrimitiveNavigationMenuApi
>;

interface NavigationRuntime {
  readonly surface: NavigationSurface;
  readonly elements: { nav: HTMLElement | null; viewport: HTMLElement | null; indicator: HTMLElement | null };
}

const runtimes = new WeakMap<object, NavigationRuntime>();

function navigationRuntime(api: PrimitiveNavigationMenuApi, state: () => PrimitiveNavigationMenuState): NavigationRuntime {
  let runtime = runtimes.get(api);
  if (runtime === undefined) {
    runtime = {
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

/** One commit of the whole surface: focus requests, then measurement. */
function syncRuntime(ctx: Ctx, runtime: NavigationRuntime): void {
  runtime.surface.syncFocus();
  runtime.surface.sync(runtime.elements, positionOf(ctx.options()));
}

/** A trigger registers under its item id so the surface can position and focus it.
 * Registration is a commit-time act rather than a bind-time one: some adapters
 * run refs before the kernel writes the part's attributes, and the id lives in
 * `data-value`, so the bind retries until the attribute lands. */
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
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    if (registered !== null) runtime.surface.button(registered, null);
  };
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
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    if (registered !== null) runtime.surface.panel(registered, null);
  };
}

/** The bar: the surface's frame of reference, and the sync driver for everything. */
export function bindNavigationRoot(el: HTMLElement, ctx: Ctx): () => void {
  const runtime = navigationRuntime(ctx.api, ctx.get);
  runtime.elements.nav = el;
  const sync = (): void => syncRuntime(ctx, runtime);
  sync();
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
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
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offCommit?.();
    if (runtime.elements.viewport === el) runtime.elements.viewport = null;
  };
}

/** The indicator registers and drives the sync; the open trigger is its anchor. */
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
