// Shared DOM behavior for the dialog family (`dialogPrimitive` and
// `alertDialogPrimitive`): coordinates the single modal-panel binding (stacking,
// inert page, focus trap/restore, Escape/outside dismissal, presence phases)
// across the `root` panel and sibling `backdrop` slots.
//
// Internal module: not a public subpath.

import { prefersReducedMotion, resolveSource } from "@bevelo/dom";
import type { DismissReason } from "@bevelo/dom";
import type { ChangeSource } from "../kernel/details";
import type { LayerPhase } from "../layer";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { createModalPanel } from "./modal-panel";
import type { ModalPanel } from "./modal-panel";

/** The platform's reduced-motion preference, safe outside a browser document. */
export function readReducedMotion(doc?: Document): boolean {
  const target = doc ?? (typeof document === "undefined" ? undefined : document);
  return target === undefined ? false : prefersReducedMotion(target);
}

/** Finds the `[data-part="body"]` scroll region containing an event target. */
export function findSheetScrollBody(target: unknown): Element | undefined {
  if (typeof Element === "undefined" || !(target instanceof Element)) {
    return undefined;
  }
  return target.closest('[data-part="body"]') ?? undefined;
}

/** Reads scroll metrics from a sheet body element. */
export function readSheetScroll(body: unknown): {
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
} | undefined {
  if (typeof HTMLElement === "undefined" || !(body instanceof HTMLElement)) {
    return undefined;
  }
  return {
    scrollTop: body.scrollTop,
    scrollHeight: body.scrollHeight,
    clientHeight: body.clientHeight,
  };
}

/** Writes the vertical scroll offset onto a sheet body element. */
export function writeSheetScrollTop(body: unknown, value: number): void {
  if (typeof HTMLElement !== "undefined" && body instanceof HTMLElement) {
    body.scrollTop = value;
  }
}

interface DialogBindApi {
  isOpen(): boolean;
  setPanelPhase?(phase: LayerPhase): void;
  setPhase?(phase: LayerPhase): void;
  setBackdropPhase(phase: LayerPhase): void;
  dismiss(reason: DismissReason | "back", input?: { readonly source?: ChangeSource }): boolean | void;
  measure?(input: { container: number; content: number }): void;
}

interface DialogBindOptions extends PrimitiveOptions {
  modal?: boolean | undefined;
  initialFocus?: "first" | "panel" | "none" | ((panel: HTMLElement) => HTMLElement | null | undefined) | undefined;
  trigger?: (() => object | null | undefined) | undefined;
  reducedMotion?: boolean | undefined;
  side?: "top" | "right" | "bottom" | "left" | undefined;
  /** Whether the panel stays where it is written instead of the top layer. */
  inline?: boolean | undefined;
  /** Elements that stay usable while the modal panel is open. */
  persistentElements?: (() => readonly (HTMLElement | null | undefined)[]) | undefined;
}

/** Optional hooks a primitive's api offers the panel binding, for a drawer in sheet mode. */
interface LayerHooks {
  /** Whether the panel is modal right now; a drawer above its modal point is not. */
  modalNow?(): boolean;
  /** The element promoted to the top layer instead of the panel. */
  layerHost?(panel: HTMLElement): HTMLElement | null;
  /** Animates an element's exit; see the modal panel's `exitMotion`. */
  exitMotion?(element: HTMLElement, done: () => void): (() => void) | undefined;
}

interface DialogBindController {
  panelEl: HTMLElement | null;
  backdropEl: HTMLElement | null;
  disposePending: boolean;
  lastCtx: PrimitiveBoundContext<DialogBindOptions, unknown, DialogBindApi>;
  sync(): void;
  advance(): void;
  deferDispose(focusInside: boolean | undefined): void;
  disposeNow(): void;
}

const controllers = /* @__PURE__ */ new WeakMap<object, DialogBindController>();

function controllerFor<Options extends DialogBindOptions, State, Api extends DialogBindApi>(
  ctx: PrimitiveBoundContext<Options, State, Api>,
): DialogBindController {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    DialogBindOptions,
    unknown,
    DialogBindApi
  >;
  const existing = controllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    existing.lastCtx = typedCtx;
    return existing;
  }

  let controller!: DialogBindController;

  const panelBinding: ModalPanel = createModalPanel({
    isOpen: () => controller.lastCtx.api.isOpen(),
    setPanelPhase: (next) =>
      (controller.lastCtx.api.setPanelPhase ?? controller.lastCtx.api.setPhase)?.(next),
    setBackdropPhase: (next) => controller.lastCtx.api.setBackdropPhase(next),
    dismiss: (reason, event) =>
      controller.lastCtx.api.dismiss(reason, {
        source: resolveSource(event) as ChangeSource,
      }),
  });

  controller = {
    panelEl: null,
    backdropEl: null,
    disposePending: false,
    lastCtx: typedCtx,
    sync() {
      if (controller.panelEl === null || !controller.panelEl.isConnected) {
        return;
      }
      const opts = controller.lastCtx.options();
      const doc = controller.panelEl.ownerDocument;
      const hooks = controller.lastCtx.api as unknown as LayerHooks;
      panelBinding.sync(controller.panelEl, controller.backdropEl, {
        // A drawer in sheet mode can stop being modal while it rests above its modal point.
        modal: opts.modal !== false && (hooks.modalNow?.() ?? true),
        initialFocus: opts.initialFocus ?? "first",
        topLayer: opts.inline !== true,
        ...(opts.persistentElements === undefined ? {} : { persistentElements: opts.persistentElements }),
        trigger: opts.trigger as () => HTMLElement | null | undefined,
        host: (panel) => hooks.layerHost?.(panel) ?? null,
        exitMotion: (element, done) => hooks.exitMotion?.(element, done),
        reducedMotion: () => opts.reducedMotion ?? readReducedMotion(doc),
      });
    },
    advance() {
      if (controller.panelEl !== null && controller.panelEl.isConnected) {
        panelBinding.advance();
      }
    },
    deferDispose(focusInside) {
      controller.disposePending = true;
      queueMicrotask(() => {
        if (!controller.disposePending || controller.panelEl !== null) {
          return;
        }
        controller.disposePending = false;
        panelBinding.dispose(focusInside);
      });
    },
    disposeNow() {
      controller.disposePending = false;
      panelBinding.dispose(undefined);
    },
  };

  controllers.set(ctx.api as unknown as object, controller);
  return controller;
}

/**
 * Binds the dialog panel (`root` slot) to Core's modal-panel layer coordinator.
 */
export function bindDialogRoot<
  Options extends DialogBindOptions,
  State,
  Api extends DialogBindApi,
>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const ctrl = controllerFor(ctx);
  ctrl.disposePending = false;
  ctrl.panelEl = panelEl;
  ctrl.sync();
  if (!panelEl.isConnected) {
    queueMicrotask(() => {
      ctrl.sync();
    });
  }
  const offCommit = ctx.onCommit?.(() => {
    ctrl.sync();
  });
  const offState = ctx.subscribeFirst?.(() => {
    ctrl.advance();
  });
  return () => {
    offCommit?.();
    offState?.();
    const focusInside = panelEl.contains(panelEl.ownerDocument.activeElement);
    if (ctrl.panelEl === panelEl) {
      ctrl.panelEl = null;
    }
    ctrl.deferDispose(focusInside);
  };
}

/**
 * Binds the dialog backdrop (`backdrop` slot) so the panel controller positions
 * and tracks it as a sibling before the panel in the layer root.
 */
export function bindDialogBackdrop<
  Options extends DialogBindOptions,
  State,
  Api extends DialogBindApi,
>(
  backdropEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const ctrl = controllerFor(ctx);
  ctrl.backdropEl = backdropEl;
  ctrl.sync();
  const offCommit = ctx.onCommit?.(() => {
    ctrl.sync();
  });
  return () => {
    offCommit?.();
    if (ctrl.backdropEl === backdropEl) {
      ctrl.backdropEl = null;
    }
  };
}

/** How far, in px, a pointer travels before its press becomes a drag: a mouse is precise, a finger is not. */
const MOUSE_SLOP = 4;
const TOUCH_SLOP = 8;

/**
 * Attaches swipe pointer capture onto an element targeting the controller's
 * panel. The pointer is captured only once the press has travelled past the
 * slop: capturing on pointerdown would retarget the release, and with it the
 * click, from the button pressed to the panel.
 */
export function bindPanelCapture<
  Options extends DialogBindOptions,
  State,
  Api extends DialogBindApi,
>(
  targetEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const ctrl = controllerFor(ctx);
  let press: { id: number; x: number; y: number; slop: number } | null = null;
  let capturedId: number | null = null;

  const onPointerDown = (event: Event): void => {
    const { pointerId, clientX, clientY, pointerType, isPrimary } = event as PointerEvent;
    if (pointerId === undefined || isPrimary === false) {
      return;
    }
    // A release the panel heard under capture never reached this element; the
    // browser dropped that capture with it, so a new press starts clean.
    capturedId = null;
    press = {
      id: pointerId,
      x: clientX,
      y: clientY,
      slop: pointerType === "mouse" ? MOUSE_SLOP : TOUCH_SLOP,
    };
  };

  const onPointerMove = (event: Event): void => {
    const { pointerId, clientX, clientY } = event as PointerEvent;
    const node = ctrl.panelEl;
    if (press === null || pointerId !== press.id || capturedId !== null || node === null) {
      return;
    }
    if (Math.hypot(clientX - press.x, clientY - press.y) < press.slop) {
      return;
    }
    capturedId = pointerId;
    try {
      node.setPointerCapture(pointerId);
    } catch {
      // Synthetic events have no active pointer to capture.
    }
  };

  const releaseCapture = (event?: Event): void => {
    if (event !== undefined && (event as PointerEvent).pointerId !== press?.id) {
      return;
    }
    press = null;
    const held = capturedId;
    capturedId = null;
    if (held === null) {
      return;
    }
    try {
      ctrl.panelEl?.releasePointerCapture(held);
    } catch {
      // Capture was never held or already released.
    }
  };

  targetEl.addEventListener("pointerdown", onPointerDown);
  targetEl.addEventListener("pointermove", onPointerMove);
  targetEl.addEventListener("pointerup", releaseCapture);
  targetEl.addEventListener("pointercancel", releaseCapture);

  return () => {
    targetEl.removeEventListener("pointerdown", onPointerDown);
    targetEl.removeEventListener("pointermove", onPointerMove);
    targetEl.removeEventListener("pointerup", releaseCapture);
    targetEl.removeEventListener("pointercancel", releaseCapture);
    releaseCapture();
  };
}

/** Binds the `drawer` root panel: modal layer + swipe pointer capture. */
export function bindDrawerRoot<
  Options extends DialogBindOptions,
  State,
  Api extends DialogBindApi,
>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const offRoot = bindDialogRoot(panelEl, ctx);
  const offCapture = bindPanelCapture(panelEl, ctx);
  return () => {
    offCapture();
    offRoot();
  };
}

function measureSheetPanel(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<DialogBindOptions, unknown, DialogBindApi>,
): void {
  if (!panelEl.isConnected || !ctx.api.isOpen()) {
    return;
  }
  const state = ctx.get() as { measured?: boolean } | undefined;
  if (state?.measured === true) {
    return;
  }
  const side = ctx.options().side ?? "bottom";
  const win = panelEl.ownerDocument.defaultView;
  const raw =
    win === null
      ? 0
      : side === "bottom" || side === "top"
        ? win.innerHeight
        : win.innerWidth;
  const container = Number.isFinite(raw) ? raw : 0;
  ctx.api.measure?.({ container, content: panelEl.scrollHeight });
}

/** Binds the `sheet` root panel: modal layer, pointer capture, and detent measurement. */
export function bindSheetRoot<
  Options extends DialogBindOptions,
  State,
  Api extends DialogBindApi,
>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    DialogBindOptions,
    unknown,
    DialogBindApi
  >;
  const offDrawer = bindDrawerRoot(panelEl, ctx);
  measureSheetPanel(panelEl, typedCtx);
  const offCommit = ctx.onCommit?.(() => {
    measureSheetPanel(panelEl, typedCtx);
  });
  return () => {
    offCommit?.();
    offDrawer();
  };
}
