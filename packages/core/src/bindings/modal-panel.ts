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
// @experimental — the shape may change in any minor release.

import { bindDismissals, bindLayerPresence, focusFirst, pushLayer, rememberFocus, trapFocus } from "@ui-kit/dom";
import type { DismissReason, Layer, LayerPhase, LayerPresence } from "@ui-kit/dom";

/** What the panel's primitive offers the binding. */
export interface ModalPanelApi {
  isOpen(): boolean;
  setPanelPhase(phase: LayerPhase): void;
  setBackdropPhase(phase: LayerPhase): void;
  /** Answers false to defer the dismissal: Escape stays unprevented and the press reaches the page. */
  dismiss(reason: DismissReason, event: Event): boolean | void;
}

export interface ModalPanelOptions {
  readonly modal: boolean;
  /** Where focus goes on open: the first tabbable (the panel is the fallback), the panel, or nowhere. */
  readonly initialFocus: "first" | "panel" | "none";
  /** The host's reduced-motion answer; omitted, the document's media query decides. */
  readonly reducedMotion?: () => boolean;
}

export interface ModalPanel {
  /** Applies one commit: the panel and backdrop as rendered now, and the current options. */
  sync(panel: HTMLElement | null, backdrop: HTMLElement | null, options: ModalPanelOptions): void;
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
  let releaseFocus: ReturnType<typeof rememberFocus> | undefined;
  let tookFocus = false;
  // Whether focus is inside the panel, kept from focus events: a framework may
  // remove the panel before the release runs, and the document cannot answer then.
  let focusHeld = false;
  let reduced: (() => boolean) | undefined;

  const onFocusIn = (): void => {
    focusHeld = true;
  };
  const onFocusOut = (event: FocusEvent): void => {
    const target = event.target;
    // A removed node loses focus with no related target; that is the panel
    // closing, not a move to decide about.
    if (target instanceof Node && !target.isConnected) return;
    const next = event.relatedTarget;
    focusHeld = next instanceof Node && element !== null && element.contains(next);
  };

  const releaseLayer = (restoreFocus: boolean, focusInside?: boolean): void => {
    releaseTrap?.();
    releaseTrap = undefined;
    releaseDismissals?.();
    releaseDismissals = undefined;
    // Releasing the layer restores inertness and the scroll lock before focus is
    // handed back: a trigger that is still inert cannot take it.
    element?.removeEventListener("focusin", onFocusIn);
    element?.removeEventListener("focusout", onFocusOut);
    layer?.release();
    layer = undefined;
    layerModal = undefined;
    if (restoreFocus && element !== null) {
      releaseFocus?.({ panel: element, tookFocus, focusInside: focusInside ?? focusHeld });
    }
    releaseFocus = undefined;
    tookFocus = false;
    focusHeld = false;
  };

  const holdLayer = (node: HTMLElement, modal: boolean): void => {
    layer = pushLayer(node, { modal });
    layerModal = modal;
    releaseDismissals = bindDismissals(node, (reason, event) => api.dismiss(reason, event));
    if (modal) releaseTrap = trapFocus(node);
  };

  const presenceOptions = (phase: (next: LayerPhase) => void) => ({
    isOpen: () => api.isOpen(),
    phase,
    ...(reduced === undefined ? {} : { reducedMotion: () => reduced?.() ?? false }),
  });

  return {
    sync(panel, nextBackdrop, options) {
      if (panel === null) return;
      reduced = options.reducedMotion;
      if (panel !== element) {
        presence?.stop();
        backdropPresence?.stop();
        backdropPresence = undefined;
        backdrop = null;
        if (element !== null) releaseLayer(false);
        element = panel;
        presence = bindLayerPresence(panel, presenceOptions((next) => api.setPanelPhase(next)));
      }
      presence?.update();

      if (nextBackdrop !== backdrop) {
        backdropPresence?.stop();
        backdropPresence = undefined;
        if (backdrop !== null && nextBackdrop === null) api.setBackdropPhase("idle");
        backdrop = nextBackdrop;
        if (nextBackdrop !== null) {
          backdropPresence = bindLayerPresence(nextBackdrop, presenceOptions((next) => api.setBackdropPhase(next)));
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
        releaseTrap?.();
        releaseTrap = undefined;
        releaseDismissals?.();
        releaseDismissals = undefined;
        layer.release();
        holdLayer(panel, options.modal);
        return;
      }
      if (layer === undefined) {
        releaseFocus = rememberFocus();
        tookFocus = options.initialFocus !== "none";
        focusHeld = tookFocus;
        panel.addEventListener("focusin", onFocusIn);
        panel.addEventListener("focusout", onFocusOut);
        holdLayer(panel, options.modal);
        if (options.initialFocus === "panel") panel.focus();
        // The panel itself is the fallback: it opts into focus with tabindex -1
        // when nothing inside is tabbable.
        else if (options.initialFocus === "first") focusFirst(panel);
      }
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
