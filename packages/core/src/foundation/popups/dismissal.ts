// What a gesture does to the open layers: close one, ask first, or leave it
// alone.
//
// The decision is a function of a snapshot, not of the stack's internals, so a
// host can test its own policy against a list it built by hand, and so a
// component can ask "would this close me" without performing the close. The
// layer stack supplies the ordering; this module supplies the rules.
//
// Three rules are the whole of it, and each replaces something a component
// currently decides on its own:
//
// 1. Which layer hears the gesture. Escape goes to the layer that accepts it
//    (which may be under a decoration); everything else goes to the innermost
//    layer, because a press belongs to what is on top. A gesture that is "inside"
//    the popup — a press on the panel, a scroll of the list, focus moving within
//    the card — is not a dismissal at all, and the host answers that question
//    because containment is a DOM fact.
// 2. Which gestures are deliberate. Escape and an outside press are things a
//    person does on purpose, so a layer that is holding unsaved work gets to ask
//    before it closes. Focus leaving and the page scrolling are incidental: a
//    layer that holds work is not asked to discard it by a scroll, and a layer
//    that refuses is silently left open.
// 3. A refusal is not a dismissal. The verdict says "ask" and leaves the decision
//    — and the question — to the host, which is the only place that knows what
//    discarding means.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { escapeOwner, topLayer } from "./layers";
import type { LayerEntry } from "./layers";

/** The gestures a layer can be dismissed by. */
export type DismissKind = "outside-press" | "escape-key" | "focus-out" | "scroll";

/** Why a gesture dismissed nothing. */
export type IgnoreReason =
  /** No layer is open. */
  | "no-open-layer"
  /** A modal layer declined Escape, so nothing beneath it may hear the key. */
  | "held-by-modal"
  /** The gesture happened inside the popup it was tested against. */
  | "inside-event"
  /** The layer the gesture belongs to does not accept that kind. */
  | "not-accepted"
  /** The layer holds work and the gesture was not a deliberate attempt to close. */
  | "refused";

/** What a caller has to know before asking. */
export interface DismissalRequest {
  readonly kind: DismissKind;
  /**
   * Whether the gesture landed inside the popup, as the host measured it. For an
   * outside press this is the panel's subtree (portalled parts included); for a
   * scroll it is the popup's own scroll container; for focus-out it is a move to
   * another element inside the popup. Escape has no inside.
   */
  readonly inside?: boolean | undefined;
  /**
   * Whether the layer that would close is holding work it will not discard. A
   * function rather than a value because the answer belongs to the layer the
   * stack picks, which the caller does not know before asking.
   */
  readonly refuses?: ((layer: LayerEntry) => boolean) | undefined;
}

/** What a gesture should do. */
export type DismissalVerdict =
  | { readonly action: "ignore"; readonly reason: IgnoreReason }
  | { readonly action: "ask"; readonly layer: LayerEntry; readonly kind: DismissKind }
  | { readonly action: "close"; readonly layer: LayerEntry; readonly kind: DismissKind };

/** Whether a layer accepts one kind of dismissal. */
export function acceptsDismissal(layer: LayerEntry, kind: DismissKind): boolean {
  switch (kind) {
    case "escape-key":
      return layer.escape;
    case "outside-press":
      return layer.outsidePress;
    case "focus-out":
      return layer.focusOut;
    default:
      return layer.scroll;
  }
}

/**
 * What one gesture does, given the open layers and the host's answer about
 * containment and refusal.
 *
 * A layer that refuses Escape or an outside press produces "ask": the host shows
 * its "discard changes?" and only then closes, and the gesture is consumed so it
 * cannot also act on the page. Incidental gestures are refused silently, because
 * a host modal with unsaved work must not raise a dialog because the user
 * scrolled.
 */
export function decideDismissal(
  layers: readonly LayerEntry[],
  request: DismissalRequest,
): DismissalVerdict {
  const layer = request.kind === "escape-key" ? escapeOwner(layers) : topLayer(layers);
  if (layer === undefined) {
    if (layers.length === 0) {
      return { action: "ignore", reason: "no-open-layer" };
    }
    // No owner of an Escape means the walk stopped on a modal that declined it,
    // or ran out of layers without finding one that accepts it. An open modal is
    // what tells the two apart: a modal that accepted Escape would have been the
    // owner, so one still being open is the layer that held the key.
    return {
      action: "ignore",
      reason: layers.some((entry) => entry.modal) ? "held-by-modal" : "not-accepted",
    };
  }
  if (request.inside === true && request.kind !== "escape-key") {
    return { action: "ignore", reason: "inside-event" };
  }
  if (!acceptsDismissal(layer, request.kind)) {
    return { action: "ignore", reason: "not-accepted" };
  }
  if (request.refuses?.(layer) === true) {
    return request.kind === "escape-key" || request.kind === "outside-press"
      ? { action: "ask", layer, kind: request.kind }
      : { action: "ignore", reason: "refused" };
  }
  return { action: "close", layer, kind: request.kind };
}
