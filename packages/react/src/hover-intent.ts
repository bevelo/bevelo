// The pointer and focus rules for an overlay that a trigger opens on hover: the
// hover card, and a popover with `openOnHover`.
//
// The rules are the hover card's, so they live here once. A trigger opens the
// overlay on pointer entry and asks it to close on pointer leave, unless the
// pointer is crossing to the overlay: then a bridge around the two boxes keeps it
// open until the pointer either arrives or leaves the bridge. Someone working
// inside the panel keeps it open. A touch never counts as a hover.
//
// The overlay's own api supplies the delays: show() opens after the open delay
// and hide() closes after the close delay, so this module only decides when to
// ask.
//
// Internal: not exported from any public subpath.

import { isKeyboardFocus, pointerBridge } from "@bevelo/core/primitives/tooltip";
import type { HoverPopupChangeDetails } from "@bevelo/core/primitives/tooltip";
import { watchPointerBridge } from "./compound-helpers";

/** The overlay's api, as the gestures use it. */
export interface HoverIntentApi {
  show(details?: HoverPopupChangeDetails): void;
  hide(details?: HoverPopupChangeDetails): void;
  close(details?: HoverPopupChangeDetails): void;
  isOpen(): boolean;
  cancel(): void;
}

/** What the gestures read from the overlay that owns them. */
export interface HoverIntentHost {
  readonly api: () => HoverIntentApi;
  /** The panel element, once it is mounted. */
  readonly panel: () => HTMLElement | null;
  /** Whether a node belongs to one of the overlay's triggers. */
  readonly isTrigger: (node: EventTarget | null) => boolean;
  /** Makes `trigger` the one the overlay is positioned against, before it opens for it. */
  readonly activate: (trigger: HTMLElement, event: Event) => void;
}

/** How the open overlay was opened, which decides what closes it. */
type Opener = "hover" | "keyboard" | "other";

export interface HoverIntent {
  enter(event: PointerEvent, trigger: HTMLElement): void;
  leave(event: PointerEvent, trigger: HTMLElement): void;
  enterPanel(event: PointerEvent): void;
  leavePanel(event: PointerEvent): void;
  focus(event: FocusEvent, trigger: HTMLElement): void;
  blur(event: FocusEvent): void;
  blurPanel(event: FocusEvent): void;
  /**
   * Called for a press on a trigger, before the press toggles anything. A hover
   * opened the overlay, so the press keeps it open: the return value is true
   * then, and the press must not toggle it. Any pending hover delay is dropped.
   */
  claimPress(): boolean;
  /** Whether a hover opened the overlay that is open now, so its focus stays where it was. */
  openedByHover(): boolean;
  /** Forgets how the overlay was opened, once it has closed. */
  forget(): void;
  dispose(): void;
}

export function createHoverIntent(host: () => HoverIntentHost): HoverIntent {
  let opener: Opener = "other";
  let stopBridge: (() => void) | undefined;

  const stopWatching = (): void => {
    stopBridge?.();
    stopBridge = undefined;
  };
  const inside = (node: EventTarget | null, el: HTMLElement | null): boolean =>
    node instanceof Node && el !== null && el.contains(node);
  // Someone working inside the panel keeps it open.
  const focusInPanel = (): boolean => {
    const el = host().panel();
    return el !== null && el.contains(el.ownerDocument.activeElement);
  };
  const hoverOut = (event: PointerEvent): void => {
    stopWatching();
    if (!focusInPanel()) {
      host().api().hide({ reason: "trigger-hover", event });
    }
  };

  return {
    enter(event, trigger) {
      if (event.pointerType === "touch") {
        return;
      }
      stopWatching();
      if (!host().api().isOpen()) {
        opener = "hover";
      }
      host().activate(trigger, event);
      host().api().show({ reason: "trigger-hover", event });
    },
    leave(event, trigger) {
      if (event.pointerType === "touch") {
        return;
      }
      if (!host().api().isOpen()) {
        // Drops a pending open, and with it the claim to whatever opens next.
        opener = "other";
        host().api().hide({ reason: "trigger-hover", event });
        return;
      }
      if (opener !== "hover") {
        return;
      }
      const to = host().panel();
      if (to !== null) {
        stopWatching();
        stopBridge = watchPointerBridge(
          trigger,
          to,
          event.clientX,
          event.clientY,
          pointerBridge,
          hoverOut,
        );
        if (stopBridge !== undefined) {
          return;
        }
      }
      hoverOut(event);
    },
    enterPanel(event) {
      if (event.pointerType === "touch") {
        return;
      }
      stopWatching();
      if (host().api().isOpen()) {
        // Cancels a pending close.
        host().api().show({ reason: "trigger-hover", event });
      }
    },
    leavePanel(event) {
      if (event.pointerType === "touch" || opener !== "hover" || host().isTrigger(event.relatedTarget)) {
        return;
      }
      hoverOut(event);
    },
    focus(event, trigger) {
      if (!isKeyboardFocus(trigger.ownerDocument)) {
        return;
      }
      opener = "keyboard";
      host().activate(trigger, event);
      host().api().show({ reason: "trigger-focus", event });
    },
    blur(event) {
      // Focus moving between two triggers of one overlay moves the overlay, it does not close it.
      if (host().isTrigger(event.relatedTarget) || inside(event.relatedTarget, host().panel())) {
        return;
      }
      if (!host().api().isOpen()) {
        // Drops a pending open, so focus that moved on cannot open it later.
        opener = "other";
        host().api().hide({ reason: "focus-out", event });
        return;
      }
      if (opener !== "hover") {
        host().api().close({ reason: "focus-out", event });
      }
    },
    blurPanel(event) {
      const to = event.relatedTarget;
      if (inside(to, host().panel()) || host().isTrigger(to) || (to === null && opener === "hover")) {
        return;
      }
      host().api().close({ reason: "focus-out", event });
    },
    claimPress() {
      const hoverOpened = opener === "hover";
      stopWatching();
      opener = "other";
      host().api().cancel();
      return hoverOpened && host().api().isOpen();
    },
    openedByHover() {
      return opener === "hover";
    },
    forget() {
      stopWatching();
      opener = "other";
    },
    dispose() {
      stopWatching();
    },
  };
}
