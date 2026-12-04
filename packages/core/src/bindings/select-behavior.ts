// Shared DOM behavior for `selectPrimitive`: anchored positioning, Escape and
// outside-press dismissal, the focus moves a `focusToken` asks for, a press on
// the trigger that drags to an option, the form around the select, and
// single-shot disabled open dismissal.
//
// Focus goes where the primitive's model puts it: the trigger while the list
// is closed; while it is open, the active option, or the trigger with
// `virtualFocus`, or the search field when there is one. While focus is on the
// options it follows the active one as the keys and the pointer move it.
//
// Internal module: not a public subpath.

import { resolvePlacement } from "../engines/placement-props";
import type { Placement } from "../engines/positioning";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { createAnchoredPanel } from "./anchored-panel";
import type { AnchoredPanel } from "./anchored-panel";

interface SelectBindApi {
  close(): void;
  dismiss(): void;
  isOpen(): boolean;
  isDisabled(): boolean;
  press(): boolean;
  releasePress(): void;
  select(value: string, event?: unknown): void;
  reset(): void;
  setFormDisabled(disabled: boolean): void;
  activeEntry(): { readonly index: number } | undefined;
  optionId(index: number): string;
}

interface SelectBindOptions extends PrimitiveOptions {
  open?: boolean;
  disabled?: boolean;
  searchable?: boolean;
  virtualFocus?: boolean;
  alignItemWithTrigger?: boolean;
  form?: string;
  placement?: Placement;
  offset?: number;
  alignOffset?: number;
  padding?: unknown;
  boundary?: unknown;
  arrow?: () => unknown;
  arrowPadding?: number;
}

interface SelectBindState {
  readonly open: boolean;
  readonly focusToken: number;
}

type SelectContext = PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>;

interface SelectBindController {
  triggerEl: HTMLElement | null;
  panelEl: HTMLElement | null;
  searchEl: HTMLInputElement | null;
  lastFocus: number;
  dismissedFor: boolean;
  readonly panelBinding: AnchoredPanel;
  syncPosition(ctx: SelectContext): void;
  syncFocus(ctx: SelectContext): void;
  syncDisabledDismiss(ctx: SelectContext): void;
}

// How long a press, or how far a drag, before releasing over an option chooses it.
const HOLD_MS = 200;
const DRAG_PX = 4;

const controllers = new WeakMap<object, SelectBindController>();

/** Whether focus moves to the options while the list is open. */
function focusInList(opts: SelectBindOptions): boolean {
  return opts.virtualFocus !== true && opts.searchable !== true;
}

/** The active option's element in the panel, or the listbox when none is. */
function activeElementIn(panel: HTMLElement, api: SelectBindApi): HTMLElement | null {
  const entry = api.activeEntry();
  if (entry !== undefined) {
    const id = api.optionId(entry.index);
    for (const option of panel.querySelectorAll<HTMLElement>('[role="option"]')) {
      if (option.id === id) {
        return option;
      }
    }
  }
  return panel.matches('[role="listbox"]') ? panel : panel.querySelector<HTMLElement>('[role="listbox"]');
}

/** Whether a disabled fieldset disables `el`: one around it, outside its first legend. */
function inDisabledFieldset(el: HTMLElement): boolean {
  for (let fieldset = el.parentElement?.closest("fieldset"); fieldset; fieldset = fieldset.parentElement?.closest("fieldset")) {
    if (!(fieldset as HTMLFieldSetElement).disabled) {
      continue;
    }
    const legend = fieldset.querySelector(":scope > legend");
    if (legend === null || !legend.contains(el)) {
      return true;
    }
  }
  return false;
}

/**
 * The offset below the trigger that puts the selected option's middle on the
 * trigger's middle, or undefined when no option is selected.
 */
function alignedOffset(trigger: HTMLElement | null, panel: HTMLElement): number | undefined {
  const selected = panel.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
  if (trigger === null || selected === null) {
    return undefined;
  }
  const anchor = trigger.getBoundingClientRect();
  const item = selected.getBoundingClientRect();
  const top = item.top - panel.getBoundingClientRect().top;
  return -(anchor.height / 2) - top - item.height / 2;
}

function controllerFor(ctx: SelectContext): SelectBindController {
  const existing = controllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    return existing;
  }

  let controller!: SelectBindController;

  const panelBinding = createAnchoredPanel({
    isOpen: () => true,
    dismiss: (reason, event) => {
      const trigger = controller.triggerEl;
      const target = event.target;
      if (
        reason === "outside-press" &&
        trigger !== null &&
        target instanceof Node &&
        trigger.contains(target)
      ) {
        return false;
      }
      if (reason === "escape-key") {
        ctx.api.close();
      } else {
        ctx.api.dismiss();
      }
      return true;
    },
  });

  controller = {
    triggerEl: null,
    panelEl: null,
    searchEl: null,
    lastFocus: ctx.get().focusToken,
    dismissedFor: false,
    panelBinding,
    syncPosition(currentCtx) {
      const node = controller.panelEl;
      if (node === null) {
        panelBinding.dispose();
        return;
      }
      if (!node.isConnected) {
        return;
      }
      const opts = currentCtx.options();
      const resolved = resolvePlacement({
        placement: opts.placement,
        defaultPlacement: "bottom",
        defaultOffset: 8,
      });
      const aligned = opts.alignItemWithTrigger === true ? alignedOffset(controller.triggerEl, node) : undefined;
      panelBinding.sync(node, {
        anchor: controller.triggerEl ?? undefined,
        placement: aligned === undefined ? resolved.placement : "bottom-start",
        offset: aligned ?? opts.offset ?? resolved.offset ?? 8,
        alignOffset: opts.alignOffset,
        padding: (opts.padding as never) ?? resolved.padding,
        boundary: (opts.boundary as never) ?? resolved.boundary,
        arrow: opts.arrow as (() => HTMLElement | undefined) | undefined,
        arrowPadding: opts.arrowPadding,
      });
    },
    syncFocus(currentCtx) {
      const opts = currentCtx.options();
      const api = currentCtx.api;
      const isOpen = api.isOpen();
      const panel = controller.panelEl;
      const target = (): HTMLElement | null => {
        if (!isOpen) {
          return controller.triggerEl;
        }
        if (opts.searchable === true) {
          return controller.searchEl;
        }
        if (opts.virtualFocus === true) {
          return controller.triggerEl;
        }
        return panel === null ? null : activeElementIn(panel, api);
      };
      const token = currentCtx.get().focusToken;
      if (token !== controller.lastFocus) {
        const element = target();
        if (element !== null && element.isConnected) {
          controller.lastFocus = token;
          element.focus({ preventScroll: !isOpen });
        }
        return;
      }
      if (!isOpen || panel === null) {
        return;
      }
      const doc = panel.ownerDocument;
      const focused = doc.activeElement;
      if (opts.searchable === true) {
        const search = controller.searchEl;
        if (search !== null && search.isConnected && focused !== search) {
          search.focus();
        }
        return;
      }
      if (!focusInList(opts)) {
        return;
      }
      // Focus follows the active option while it is in the list, or when the
      // option it was on left the page.
      if (focused !== null && focused !== doc.body && !panel.contains(focused)) {
        return;
      }
      const element = activeElementIn(panel, api);
      if (element !== null && element.isConnected && focused !== element) {
        element.focus();
      }
    },
    syncDisabledDismiss(currentCtx) {
      const opts = currentCtx.options();
      if (opts.disabled !== true) {
        controller.dismissedFor = false;
        return;
      }
      const state = currentCtx.get();
      const requestedOpen = opts.open ?? state.open;
      if (requestedOpen === true && !controller.dismissedFor) {
        controller.dismissedFor = true;
        currentCtx.api.dismiss();
      }
    },
  };

  controllers.set(ctx.api as unknown as object, controller);
  return controller;
}

/** Runs `sync` after every render and live change, and after each commit. */
function follow(ctx: SelectContext, sync: () => void): () => void {
  const offSub = ctx.subscribe(sync);
  const offLive = ctx.subscribeLive(sync);
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offSub();
    offLive();
    offCommit?.();
  };
}

/** Binds the root: disabled open dismissal, a form reset and a disabled fieldset. */
export function bindSelectRoot<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as SelectContext;
  const ctrl = controllerFor(typedCtx);
  ctrl.syncDisabledDismiss(typedCtx);
  const offSub = ctx.subscribe(() => ctrl.syncDisabledDismiss(typedCtx));
  const offCommit = ctx.onCommit?.(() => ctrl.syncDisabledDismiss(typedCtx));

  const doc = el.ownerDocument;
  const id = typedCtx.options().form;
  const owner = id === undefined || id === "" ? el.closest("form") : doc.getElementById(id);
  const form = owner instanceof HTMLFormElement ? owner : null;
  const onReset = (): void => typedCtx.api.reset();
  form?.addEventListener("reset", onReset);

  const fieldset = el.parentElement?.closest("fieldset") ?? null;
  const syncFieldset = (): void => typedCtx.api.setFormDisabled(inDisabledFieldset(el));
  syncFieldset();
  const fieldsetObserver = new MutationObserver(syncFieldset);
  if (fieldset !== null) {
    fieldsetObserver.observe(fieldset, { attributes: true, attributeFilter: ["disabled"] });
  }
  return () => {
    offSub();
    offCommit?.();
    form?.removeEventListener("reset", onReset);
    fieldsetObserver.disconnect();
  };
}

/**
 * Binds the trigger (`button` slot): the anchor, focus moves, and a primary
 * press that opens the list at once. Releasing that press over an option
 * after dragging or holding chooses it; a quick click never does.
 */
export function bindSelectButton<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  buttonEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as SelectContext;
  const ctrl = controllerFor(typedCtx);
  ctrl.triggerEl = buttonEl;
  const sync = (): void => ctrl.syncFocus(typedCtx);
  sync();
  if (!buttonEl.isConnected) {
    queueMicrotask(sync);
  }
  const off = follow(typedCtx, sync);

  const view = buttonEl.ownerDocument.defaultView;
  let offRelease: (() => void) | undefined;
  const onPointerDown = (down: PointerEvent): void => {
    if (down.button !== 0 || down.pointerType !== "mouse" || down.defaultPrevented || typedCtx.api.isDisabled()) {
      return;
    }
    // The list takes focus on open, and the trigger on close: the press must not move it.
    down.preventDefault();
    const opening = typedCtx.api.press();
    offRelease?.();
    const onPointerUp = (up: PointerEvent): void => {
      offRelease?.();
      const target = up.composedPath()[0];
      const onTrigger = target instanceof Node && buttonEl.contains(target);
      // A release off the trigger sends it no click.
      if (!onTrigger) {
        typedCtx.api.releasePress();
      }
      if (!opening || onTrigger || !(target instanceof Element)) {
        return;
      }
      const held = up.timeStamp - down.timeStamp >= HOLD_MS;
      const moved = Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY) > DRAG_PX;
      if (!held && !moved) {
        return;
      }
      const option = target.closest<HTMLElement>('[role="option"]');
      const value = option?.getAttribute("data-value");
      if (
        option !== null &&
        option !== undefined &&
        value !== null &&
        value !== undefined &&
        ctrl.panelEl?.contains(option) === true &&
        option.getAttribute("aria-disabled") !== "true"
      ) {
        typedCtx.api.select(value, up);
      }
    };
    view?.addEventListener("pointerup", onPointerUp, true);
    offRelease = () => {
      view?.removeEventListener("pointerup", onPointerUp, true);
      offRelease = undefined;
    };
  };
  buttonEl.addEventListener("pointerdown", onPointerDown);
  return () => {
    off();
    offRelease?.();
    buttonEl.removeEventListener("pointerdown", onPointerDown);
    if (ctrl.triggerEl === buttonEl) {
      ctrl.triggerEl = null;
    }
  };
}

/**
 * Binds the floating panel (`content` slot): its position and dismissals.
 * Tab from inside hands focus back to the trigger first, so it moves on from
 * there. While focus stays on the trigger or in the search field, a press in
 * the panel does not take it.
 */
export function bindSelectContent<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as SelectContext;
  const ctrl = controllerFor(typedCtx);
  ctrl.panelEl = panelEl;
  const sync = (): void => {
    ctrl.syncPosition(typedCtx);
    ctrl.syncFocus(typedCtx);
  };
  sync();
  if (!panelEl.isConnected) {
    queueMicrotask(sync);
  }
  const offSub = ctx.subscribe(sync);
  const offCommit = ctx.onCommit?.(sync);
  // A close that asks for focus moves it to the trigger before the panel
  // leaves the page, so it never falls to the body with the option it was on.
  const offFirst = ctx.subscribeFirst?.(() => {
    const token = typedCtx.get().focusToken;
    const trigger = ctrl.triggerEl;
    if (
      typedCtx.api.isOpen() ||
      token === ctrl.lastFocus ||
      trigger === null ||
      !panelEl.contains(panelEl.ownerDocument.activeElement)
    ) {
      return;
    }
    ctrl.lastFocus = token;
    trigger.focus({ preventScroll: true });
  });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Tab" || event.defaultPrevented || !typedCtx.api.isOpen()) {
      return;
    }
    ctrl.triggerEl?.focus({ preventScroll: true });
    typedCtx.api.dismiss();
  };
  const onMouseDown = (event: MouseEvent): void => {
    if (focusInList(typedCtx.options())) {
      return;
    }
    if (event.target !== ctrl.searchEl) {
      event.preventDefault();
    }
  };
  panelEl.addEventListener("keydown", onKeyDown);
  panelEl.addEventListener("mousedown", onMouseDown);
  return () => {
    offSub();
    offCommit?.();
    offFirst?.();
    panelEl.removeEventListener("keydown", onKeyDown);
    panelEl.removeEventListener("mousedown", onMouseDown);
    if (ctrl.panelEl === panelEl) {
      ctrl.panelEl = null;
      ctrl.panelBinding.dispose();
    }
  };
}

/** Binds the optional search field (`input` slot) so it receives focus when opened. */
export function bindSelectInput<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  inputEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as SelectContext;
  const ctrl = controllerFor(typedCtx);
  ctrl.searchEl = inputEl as HTMLInputElement;
  const sync = (): void => ctrl.syncFocus(typedCtx);
  sync();
  if (!inputEl.isConnected) {
    queueMicrotask(sync);
  }
  const offSub = ctx.subscribe(sync);
  const offCommit = ctx.onCommit?.(sync);
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.searchEl === inputEl) {
      ctrl.searchEl = null;
    }
  };
}
