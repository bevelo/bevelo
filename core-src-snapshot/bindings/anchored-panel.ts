// The DOM half of a panel positioned against an anchor: tooltip, hover card,
// select, combobox and popover. Each commit it advances the panel between
// closed and open, positions it against the anchor while open (rebuilding only
// when the anchor or the placement changed, since the engine fixes the placement
// at build time), and advances its entry and exit phases.
//
// While open it holds the dismissals the component owns and, for a modal panel,
// the focus it took, a focus trap, an inert page and a scroll lock. On close it
// releases them in that order and hands focus back, after the page is no longer
// inert, because an inert trigger cannot take focus.
//
// Every adapter keeps the panel element and calls `sync` after each commit and
// `dispose` when the panel goes away.
//
// @experimental — the shape may change in any minor release.

import { bindDismissals, bindLayerPresence, focusFirst, lockScroll, rememberFocus, setInertOuter, trapFocus } from "@ui-kit/dom";
import type { DismissReason, LayerPhase, LayerPresence } from "@ui-kit/dom";
import { positionElement } from "../engines/positioning";
import type { Placement, PositionBinding, PositionElementOptions } from "../engines/positioning";

/** What the panel's primitive offers. Both members are optional: a panel may own neither. */
export interface AnchoredPanelApi {
  isOpen(): boolean;
  /** Receives entry and exit phases; omitted, the panel has no presence. */
  setPhase?(phase: LayerPhase): void;
  /** Handles Escape and outside presses while open; answer false to decline. Omitted, the panel owns no dismissal. */
  dismiss?(reason: DismissReason, event: Event): boolean | void;
}

export interface AnchoredPanelOptions extends PositionElementOptions {
  /** The element to position against while open; undefined leaves the panel unpositioned. */
  readonly anchor: Element | undefined;
  /** Traps focus, makes the page inert and locks scroll while open, and hands focus back on close. */
  readonly modal?: boolean;
  /** Moves focus into the panel on open: its first tabbable, or the panel itself. */
  readonly focusOnOpen?: boolean;
  readonly reducedMotion?: () => boolean;
}

export interface AnchoredPanel {
  sync(panel: HTMLElement | null, options: AnchoredPanelOptions): void;
  dispose(): void;
}

type MutablePositionOptions = { -readonly [Key in keyof PositionElementOptions]: PositionElementOptions[Key] };

export function createAnchoredPanel(api: AnchoredPanelApi): AnchoredPanel {
  let element: HTMLElement | null = null;
  let presence: LayerPresence | undefined;
  let active = false;
  let releaseDismissals: (() => void) | undefined;
  let releaseTrap: (() => void) | undefined;
  let releaseInert: (() => void) | undefined;
  let releaseScroll: (() => void) | undefined;
  let releaseFocus: ReturnType<typeof rememberFocus> | undefined;
  // Kept from focus events: the close render may empty the panel before the
  // release runs, and the document cannot say where focus was then.
  let focusHeld = false;
  let binding: PositionBinding | undefined;
  let boundAnchor: Element | undefined;
  let boundPlacement: Placement | undefined;
  // Mutated in place and re-read by `binding.update()`, so a change to anything
  // but the placement applies on the next measurement without a rebuild.
  const position: MutablePositionOptions = {};
  let reduced: (() => boolean) | undefined;

  const onFocusIn = (): void => {
    focusHeld = true;
  };
  const onFocusOut = (event: FocusEvent): void => {
    const target = event.target;
    // A removed node loses focus with no related target; that is the panel's own
    // close emptying it, not a move to decide about.
    if (target instanceof Node && !target.isConnected) return;
    const next = event.relatedTarget;
    focusHeld = next instanceof Node && element !== null && element.contains(next);
  };

  const unposition = (): void => {
    binding?.destroy();
    binding = undefined;
    boundAnchor = undefined;
    boundPlacement = undefined;
  };

  const activate = (panel: HTMLElement, options: AnchoredPanelOptions): void => {
    active = true;
    const dismiss = api.dismiss;
    if (dismiss !== undefined) {
      releaseDismissals = bindDismissals(panel, (reason, event) => dismiss.call(api, reason, event));
    }
    if (options.modal === true) {
      releaseFocus = rememberFocus();
      focusHeld = true;
      panel.addEventListener("focusin", onFocusIn);
      panel.addEventListener("focusout", onFocusOut);
      releaseTrap = trapFocus(panel);
      releaseInert = setInertOuter(true, [panel]);
      releaseScroll = lockScroll(panel.ownerDocument);
    }
    if (options.focusOnOpen === true) focusFirst(panel, { fallback: panel });
  };

  const deactivate = (): void => {
    active = false;
    releaseDismissals?.();
    releaseDismissals = undefined;
    releaseTrap?.();
    releaseTrap = undefined;
    releaseScroll?.();
    releaseScroll = undefined;
    releaseInert?.();
    releaseInert = undefined;
    unposition();
    if (element !== null) {
      element.removeAttribute("data-placement");
      element.removeEventListener("focusin", onFocusIn);
      element.removeEventListener("focusout", onFocusOut);
      if (releaseFocus !== undefined) releaseFocus({ panel: element, tookFocus: true, focusInside: focusHeld });
    }
    releaseFocus = undefined;
    focusHeld = false;
  };

  return {
    sync(panel, options) {
      if (panel === null) return;
      reduced = options.reducedMotion;
      if (panel !== element) {
        presence?.stop();
        presence = undefined;
        if (active) deactivate();
        element = panel;
        const phase = api.setPhase;
        if (phase !== undefined) {
          presence = bindLayerPresence(panel, {
            isOpen: () => api.isOpen(),
            phase: (next) => phase.call(api, next),
            ...(reduced === undefined ? {} : { reducedMotion: () => reduced?.() ?? false }),
          });
        }
      }

      const open = api.isOpen();
      if (open && !active) activate(panel, options);
      else if (!open && active) deactivate();

      // A stale placement would put the stylesheet's arrow on a side that is no
      // longer true, so an unpositioned panel loses it.
      const against = open ? options.anchor : undefined;
      if (against === undefined) {
        unposition();
        panel.removeAttribute("data-placement");
      } else {
        position.offset = options.offset;
        position.alignOffset = options.alignOffset;
        position.padding = options.padding;
        position.boundary = options.boundary;
        position.arrow = options.arrow;
        position.arrowPadding = options.arrowPadding;
        if (binding !== undefined && boundAnchor === against && boundPlacement === options.placement) {
          binding.update();
        } else {
          binding?.destroy();
          position.placement = options.placement;
          binding = positionElement(against, panel, position);
          boundAnchor = against;
          boundPlacement = options.placement;
        }
      }

      presence?.update();
    },
    dispose() {
      presence?.stop();
      presence = undefined;
      if (active) deactivate();
      unposition();
      element = null;
    },
  };
}
