// The floating panel a trigger session anchors to its match. The session owns
// when the panel is open; this binding owns the marker element, positioning,
// scroll/resize following and outside dismissal.
//
// Internal module: not a public subpath.

import { bindDismissals, layerRoot } from "@bevelo/dom";
import type { DismissReason } from "@bevelo/dom";
import { positionElement } from "../engines/positioning";
import type { PositionBinding } from "../engines/positioning";
import { createCaretAnchor } from "./caret-mirror";

/** What a trigger menu's panel needs from the session that owns it. */
export interface TriggerPanelApi {
  isOpen(): boolean;
  /** The text offset the panel anchors to, or null while there is no session. */
  anchorOffset(): number | null;
  field(): HTMLElement | null;
  /** The box at a text offset in the field, in viewport coordinates. */
  rectAt(offset: number): { readonly x: number; readonly y: number; readonly height: number } | null;
  dismiss(reason: DismissReason, event: Event): void;
}

export interface TriggerPanel {
  /** Applies one commit: the panel and the field as rendered now. */
  sync(panel: HTMLElement | null): void;
  dispose(): void;
}

/** How far below the trigger's line the panel starts, in pixels. */
const PANEL_OFFSET = 4;

/**
 * The panel a trigger menu floats under its match. While open it keeps a
 * zero-size marker on the trigger's box — not the caret's, so the list stays
 * where it opened as the query grows — positions the panel against it, follows
 * scrolls and resizes, and closes on a press outside the field and the panel.
 */
export function createTriggerPanel(api: TriggerPanelApi): TriggerPanel {
  let marker: HTMLElement | undefined;
  let panel: HTMLElement | undefined;
  let binding: PositionBinding | undefined;
  let releaseDismissals: (() => void) | undefined;
  let stopFollowing: (() => void) | undefined;

  const place = (): void => {
    const field = api.field();
    const offset = api.anchorOffset();
    if (panel === undefined || field === null || offset === null || marker === undefined) return;
    const box = api.rectAt(offset);
    const rect = field.getBoundingClientRect();
    const x = box === null ? rect.left : box.x;
    const y = box === null ? rect.top + rect.height : box.y;
    marker.style.left = `${x}px`;
    marker.style.top = `${y}px`;
    marker.style.height = `${Math.max(box?.height ?? 1, 1)}px`;
    if (binding === undefined) {
      binding = positionElement(marker, panel, { placement: "bottom-start", offset: PANEL_OFFSET });
      return;
    }
    binding.update();
  };

  const unposition = (): void => {
    binding?.destroy();
    binding = undefined;
  };

  const follow = (view: Window): void => {
    if (stopFollowing !== undefined) return;
    const onMove = (): void => {
      if (api.isOpen()) place();
    };
    view.addEventListener("scroll", onMove, true);
    view.addEventListener("resize", onMove);
    stopFollowing = () => {
      view.removeEventListener("scroll", onMove, true);
      view.removeEventListener("resize", onMove);
      stopFollowing = undefined;
    };
  };

  return {
    sync(next) {
      if (!api.isOpen() || next === null) {
        releaseDismissals?.();
        releaseDismissals = undefined;
        unposition();
        panel = undefined;
        return;
      }
      const document = next.ownerDocument;
      if (marker === undefined) {
        marker = createCaretAnchor(document);
        layerRoot(document).append(marker);
      }
      if (panel !== next) {
        unposition();
        panel = next;
        // The engine writes a transform in viewport coordinates, so the panel is
        // an overlay: position fixed is what makes those coordinates mean what
        // the engine measured.
        next.style.position = "fixed";
        next.style.left = "0";
        next.style.top = "0";
      }
      if (releaseDismissals === undefined) {
        releaseDismissals = bindDismissals(next, (reason, event) => api.dismiss(reason, event), {
          // A press in the field moves the caret, which decides on its own.
          inside: () => [api.field()],
          consume: "none",
          // Escape reaches the session through the field's keys.
          takesEscape: () => false,
        });
      }
      if (document.defaultView !== null) follow(document.defaultView);
      place();
    },
    dispose() {
      releaseDismissals?.();
      releaseDismissals = undefined;
      unposition();
      stopFollowing?.();
      marker?.remove();
      marker = undefined;
      panel = undefined;
    },
  };
}
