// The pure logic of the `hover-card` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A hover card: a richer preview that appears next to an anchor after a hover.
//
// It sits between the other two panels this batch owns, and the differences are
// the whole design:
//
// - Versus the tooltip: it holds content (a description tree), not a sentence,
//   and it is a dialog rather than a role="tooltip", because a preview with a
//   heading, an avatar and a link needs a landmark a screen reader can announce.
//   The delays are longer for the same reason the content is richer: a card that
//   appeared in 400ms would cover the page while the pointer was only passing.
// - Versus the popover: it never manages focus. A hover card is opened by a
//   pointer that cannot press anything and closed by that pointer leaving, so
//   moving focus into it would steal the user's place in the page; nothing is
//   inert for the same reason. Its only dismissal that is not the host's is
//   Escape, which returns the page to a known state without a gesture.
//
// The host owns the anchor and its pointer/focus handlers; api.show() and
// api.hide() are the whole interaction surface, and the delays go through the
// same injected scheduler as the tooltip, imported rather than copied so a host
// implements one clock for both.
//
// A device that cannot hover gets no card at all. show() asks the platform
// foundation's input profile first, and that is false on a coarse pointer with no
// trackpad: a card the pointer opened could never be closed by that pointer
// leaving, so the honest answer on touch is "there is no hover here" rather than
// a preview that stays up.
//
// The panel is portalled, positioned by the engine and hidden while closed. Its
// children are only rendered while open: unlike the tooltip's text, they are not
// part of any accessible description, so there is nothing to keep for the closed
// state.
//
// @stable — follows semver.


export type HoverCardStates = "closed" | "open";

export interface HoverCardEvents {
  open: undefined;
  close: { reason: "escape-key" | "programmatic" };
  set: { open: boolean };
}

type NoContext = Record<never, never>;

