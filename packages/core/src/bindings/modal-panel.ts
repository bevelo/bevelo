// The DOM half of a panel that opens over the page: dialog, alert dialog,
// drawer and sheet. While the primitive says open, the panel holds a layer
// (inert page and scroll lock when modal), dismissal on Escape and outside
// presses, a focus trap when modal and the focus it took from the page; on close
// it releases them in that order and hands focus back. Entry and exit phases run
// on the panel and its backdrop.
//
// Every adapter keeps the elements and calls `sync` after each commit, which is
// the only moment an open or close is visible in the DOM, and `dispose` when the
// panel goes away.
//
// @stable

import { bindBackGesture, bindDismissals, bindFocusFlow, bindLayerPresence, bindPersistentLayer, focusFirst, promoteTopLayer, pushLayer, rememberFocus, trackFocusHeld, trapFocus } from "@bevelo/dom";
import type { DismissReason, Layer, LayerPhase, LayerPresence } from "@bevelo/dom";

/** What the panel's primitive offers the binding. */
export interface ModalPanelApi {
  isOpen(): boolean;
  setPanelPhase(phase: LayerPhase): void;
  setBackdropPhase(phase: LayerPhase): void;
  /**
   * Answers false to defer the dismissal: Escape stays unprevented and the press
   * reaches the page. `back` is the platform's back gesture.
   */
  dismiss(reason: DismissReason | "back", event: Event): boolean | void;
}

/**
 * Picks the element focus goes to on open. It is looked up with the panel
 * already in the page; answering nothing falls back to the first tabbable.
 */
export type InitialFocusResolver = (panel: HTMLElement) => HTMLElement | null | undefined;

/** Reads the elements outside a modal panel that stay usable while it is open. */
export type PersistentElements = () => readonly (HTMLElement | null | undefined)[];

export interface ModalPanelOptions {
  readonly modal: boolean;
  /**
   * Where focus goes on open: the first tabbable (the panel is the fallback), the panel,
   * nowhere, or the element a resolver picks inside the panel.
   */
  readonly initialFocus: "first" | "panel" | "none" | InitialFocusResolver;
  /** The host's reduced-motion answer; omitted, the document's media query decides. */
  readonly reducedMotion?: () => boolean;
  /**
   * The element that opens the panel. Focus returns to it on close when the
   * element focused before the open is gone, and a non-modal panel sits right
   * after it in the Tab order.
   */
  readonly trigger?: () => HTMLElement | null | undefined;
  /** The element promoted to the top layer in the panel's place; the panel stays focus-bearing inside it. */
  readonly host?: (panel: HTMLElement) => HTMLElement | null | undefined;
  /** Lets the host animate an element's exit. See `LayerPresenceOptions.settle`. */
  readonly exitMotion?: (element: HTMLElement, done: () => void) => (() => void) | undefined;
  /**
   * Whether an open panel and its backdrop are promoted to the browser's top
   * layer. An inline panel stays where it is written, so it is not.
   * @defaultValue true
   */
  readonly topLayer?: boolean;
  /**
   * Elements that stay usable while a modal panel is open: they are left out
   * of the inert pass, the focus trap lets focus into them, and a press on
   * them is not an outside press. Read when the layer opens.
   */
  readonly persistentElements?: () => readonly (HTMLElement | null | undefined)[];
}

export interface ModalPanel {
  /** Applies one commit: the panel and backdrop as rendered now, and the current options. */
  sync(panel: HTMLElement | null, backdrop: HTMLElement | null, options: ModalPanelOptions): void;
  /**
   * Moves the panel and backdrop phases to the primitive's open value. Call it
   * when that value changes, before the commit renders it, so the closing
   * commit already carries the exit.
   */
  advance(): void;
  /**
   * Releases everything and hands focus back. `focusInside` is passed when the
   * panel is already detached, because the document can no longer answer it.
   */
  dispose(focusInside?: boolean): void;
}

export function createModalPanel(api: ModalPanelApi): ModalPanel {
  let element: HTMLElement | null = null;
  let presence: LayerPresence | undefined;
  let backdrop: HTMLElement | null = null;
  let backdropPresence: LayerPresence | undefined;
  let layer: Layer | undefined;
  let layerModal: boolean | undefined;
  let releaseDismissals: (() => void) | undefined;
  let releaseTrap: (() => void) | undefined;
  let releasePanelTopLayer: (() => void) | undefined;
  let releaseBackdropTopLayer: (() => void) | undefined;
  let releaseFocus: ReturnType<typeof rememberFocus> | undefined;
  let tookFocus = false;
  // Whether focus is inside the panel, kept from focus events: a framework may
  // remove the panel before the release runs, and the document cannot answer then.
  let focusTracker: ReturnType<typeof trackFocusHeld> | undefined;
  let reduced: (() => boolean) | undefined;
  let trigger: (() => HTMLElement | null | undefined) | undefined;
  let host: ((panel: HTMLElement) => HTMLElement | null | undefined) | undefined;
  let exitMotion: ModalPanelOptions["exitMotion"];
  let releaseFlow: (() => void) | undefined;
  let releaseBackGesture: (() => void) | undefined;
  let releasePersistent: (() => void) | undefined;
  let topLayer = true;
  let persistentElements: ModalPanelOptions["persistentElements"];
  const currentTrigger = (): HTMLElement | null | undefined => trigger?.();

  // What holding the layer binds, released in the order it was bound.
  const releaseBindings = (): void => {
    releaseBackGesture?.();
    releaseBackGesture = undefined;
    releasePersistent?.();
    releasePersistent = undefined;
    releaseTrap?.();
    releaseTrap = undefined;
    releaseDismissals?.();
    releaseDismissals = undefined;
    releaseFlow?.();
    releaseFlow = undefined;
    releasePanelTopLayer?.();
    releasePanelTopLayer = undefined;
    releaseBackdropTopLayer?.();
    releaseBackdropTopLayer = undefined;
  };

  const releaseLayer = (restoreFocus: boolean, focusInside?: boolean): void => {
    releaseBindings();
    // Releasing the layer restores inertness and the scroll lock before focus is
    // handed back: a trigger that is still inert cannot take it.
    const held = focusTracker?.held() ?? false;
    focusTracker?.release();
    focusTracker = undefined;
    layer?.release();
    layer = undefined;
    layerModal = undefined;
    if (restoreFocus && element !== null) {
      releaseFocus?.({
        panel: element,
        tookFocus,
        focusInside: focusInside ?? held,
        ...(trigger === undefined ? {} : { fallback: currentTrigger }),
      });
    }
    releaseFocus = undefined;
    tookFocus = false;
  };

  const holdLayer = (node: HTMLElement, modal: boolean): void => {
    // Promote backdrop before panel so the panel sits above its backdrop inside the native Top Layer.
    if (topLayer && modal && backdrop !== null) {
      releaseBackdropTopLayer = promoteTopLayer(backdrop);
    }
    if (topLayer) {
      releasePanelTopLayer = promoteTopLayer(host?.(node) ?? node);
    }
    // Persistent elements are bound before the layer makes the page inert, so
    // the inert pass leaves them usable.
    const persistent = (persistentElements?.() ?? []).filter((el): el is HTMLElement => el instanceof HTMLElement);
    const unbinds = persistent.map((el) => bindPersistentLayer(el));
    releasePersistent = () => {
      for (const unbind of unbinds) unbind();
    };
    layer = pushLayer(node, { modal });
    layerModal = modal;
    releaseDismissals = bindDismissals(node, (reason, event) => api.dismiss(reason, event), {
      // A press that starts on the backdrop and ends inside, or a text
      // selection dragged out of a field, is not an outside press.
      outsidePress: "click",
      // A modal panel keeps an outside press off the page entirely.
      consume: modal ? "all" : "none",
      // A non-modal panel is part of the page: Escape is its own only while
      // focus is inside it.
      takesEscape: () => modal || node.contains(node.ownerDocument.activeElement),
    });
    releaseBackGesture = bindBackGesture(node.ownerDocument, (event) => {
      api.dismiss("back", event);
    });
    if (modal) releaseTrap = trapFocus(node);
    else releaseFlow = bindFocusFlow(node, currentTrigger);
  };

  const presenceOptions = (element: HTMLElement, phase: (next: LayerPhase) => void) => ({
    isOpen: () => api.isOpen(),
    phase,
    ...(reduced === undefined ? {} : { reducedMotion: () => reduced?.() ?? false }),
    settle: (done: () => void) => exitMotion?.(element, done),
  });

  return {
    sync(panel, nextBackdrop, options) {
      if (panel === null) return;
      reduced = options.reducedMotion;
      trigger = options.trigger;
      host = options.host;
      exitMotion = options.exitMotion;
      topLayer = options.topLayer ?? true;
      persistentElements = options.persistentElements;
      if (panel !== element) {
        presence?.stop();
        backdropPresence?.stop();
        backdropPresence = undefined;
        backdrop = null;
        if (element !== null) releaseLayer(false);
        element = panel;
        presence = bindLayerPresence(panel, presenceOptions(panel, (next) => api.setPanelPhase(next)));
      }
      presence?.update();

      if (nextBackdrop !== backdrop) {
        backdropPresence?.stop();
        backdropPresence = undefined;
        if (backdrop !== null && nextBackdrop === null) api.setBackdropPhase("idle");
        backdrop = nextBackdrop;
        if (nextBackdrop !== null) {
          backdropPresence = bindLayerPresence(nextBackdrop, presenceOptions(nextBackdrop, (next) => api.setBackdropPhase(next)));
        }
      }
      backdropPresence?.update();
      if (nextBackdrop !== null) {
        // Stacking order is document order in the layer root, and a portal is
        // appended, so the backdrop is moved before the panel once.
        const parent = panel.parentElement;
        if (parent !== null && nextBackdrop.parentElement === parent && nextBackdrop.nextSibling !== panel) {
          parent.insertBefore(nextBackdrop, panel);
        }
      }

      if (!api.isOpen()) {
        if (layer !== undefined) releaseLayer(true);
        return;
      }
      if (layer !== undefined && layerModal !== options.modal) {
        // The layer's modal option is fixed at push time: replace it, keeping
        // the remembered focus.
        releaseBindings();
        layer.release();
        holdLayer(panel, options.modal);
        return;
      }
      if (layer === undefined) {
        releaseFocus = rememberFocus();
        tookFocus = options.initialFocus !== "none";
        focusTracker = trackFocusHeld(panel, tookFocus);
        holdLayer(panel, options.modal);
        if (options.initialFocus === "panel") panel.focus();
        // The panel itself is the fallback: it opts into focus with tabindex -1
        // when nothing inside is tabbable.
        else if (options.initialFocus === "first") focusFirst(panel);
        else if (typeof options.initialFocus === "function") {
          const target = options.initialFocus(panel);
          if (target && panel.contains(target)) target.focus();
          // Nothing picked, or an element that cannot take focus.
          if (!panel.contains(panel.ownerDocument.activeElement)) focusFirst(panel);
        }
      }
    },
    advance() {
      presence?.update();
      backdropPresence?.update();
    },
    dispose(focusInside) {
      presence?.stop();
      presence = undefined;
      backdropPresence?.stop();
      backdropPresence = undefined;
      releaseLayer(true, focusInside);
      element = null;
      backdrop = null;
    },
  };
}
