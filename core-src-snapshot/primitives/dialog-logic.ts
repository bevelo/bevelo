// The pure logic of the `dialog` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { DismissReason, Layer, LayerPhase, LayerPresence } from "../platform";

// A dialog: one modal panel over the page, with the overlay policy delegated.
//
// The component owns the open/closed graph and the markup; the document belongs
// to platform.ts, so this file never installs an Escape listener or walks the
// page to make it inert. It asks for a layer (`pushLayer`), binds the layer's
// dismissals to the panel (`bindDismissals`), traps focus while modal, and hands
// focus back on close through the release `rememberFocus` returns, whose
// destination — the trigger, the document, or nowhere — is the popups
// foundation's `decideFocusRestore` decision rather than this component's.
//
// Three decisions shape the rest:
//
// 1. The panel stays mounted while closed and is hidden with the `hidden`
//    attribute. Unmounting it would make "focus the panel when it opens" a
//    race against the renderer's microtask: the side effect runs before the
//    patch that creates the element. A stable element makes the order
//    deterministic, and `hidden` is the browser's own "not rendered" answer
//    rather than a stylesheet convention.
// 2. Layer work happens after the patch, not inside `view()`. The view stays
//    pure; the panel's `ref` callback is re-created on every render, so it runs
//    once per patch (after attributes and children are applied) and that is
//    where the DOM side effects are synchronized. `mount` does the first pass.
// 3. The panel is the component's root and the backdrop is a portalled child of
//    it. The renderer appends a portalled child after its portalled parent, so
//    the backdrop would paint above the panel; `sync` puts the backdrop first
//    in the shared layer root, which is the one DOM fact the description tree
//    cannot express (a portal child is not in its parent's childNodes). The
//    backdrop is still registered as owned by the panel, so platform would count
//    a press on it as inside; the backdrop therefore dismisses on its own and
//    the shared handler is only for presses beyond it.
//
// Dismissal reasons. The family shares "escape-key", "outside-press",
// "close-press" and "imperative". Escape and outside presses arrive through
// bindDismissals; "close-press" is a close control a configuration renders
// itself (alert-dialog's Cancel button); "imperative" is api.close() or a
// configuration's own button.
//
// A non-dismissible dialog defers the dismissal to the platform: its dismissal
// handler returns `false`, so platform leaves Escape unprevented and an outside
// press unswallowed. Nothing closes, nothing is reported; a host-level shortcut
// or the page beneath still sees the gesture. That is the documented "deferred
// dismissal": the overlay declines, the layer does not claim it.
//
// Controlled use works like collapsible: a present `open` prop is the truth the
// view reads, the machine only tracks the uncontrolled fallback, and every
// request is reported through `onOpenChange` so the host can update its own
// state instead of fighting a second copy.
//
// @stable — follows semver.


/** The two states every dialog-family overlay shares. */
export type DialogStates = "closed" | "open";

/** What gets focus when the panel opens. */
export type DialogInitialFocus = "first" | "panel" | "none";

/** Where the panel's accessible role comes from: a dialog or an alert dialog. */
export type DialogRole = "dialog" | "alertdialog";

/** Why a dialog-family overlay closed. Two reasons come from platform, two are
 * produced by the component family itself. */
export type DialogDismissReason = DismissReason | "close-press" | "imperative";

/** The shared family events. */
export interface DialogEvents {
  /** Open requested by the host through the api. */
  open: { reason: DialogDismissReason };
  /** Close requested by the host or by a dismissal. */
  close: { reason: DialogDismissReason };
  /** The api's one-call toggle. */
  toggle: { reason: DialogDismissReason };
  /** The controlled prop arriving as a value; never reported back. */
  sync: { open: boolean };
}

/** The machine's context is empty: the state name is the whole truth. */
type NoContext = Record<never, never>;

/** What a configuration's own controls may ask for. */
export interface DialogControls {
  /** A dismissal that respects `dismissible`; false means it was deferred. */
  dismiss(reason: DialogDismissReason): boolean;
  /** Closes regardless of `dismissible` (a button the configuration renders). */
  close(reason: DialogDismissReason): void;
  /** Opens regardless of the current state. */
  open(): void;
  /** Whether the panel is currently open. */
  isOpen(): boolean;
}

/**
 * The shared prop schema. alert-dialog and drawer spread this and only override
 * defaults or add their own props, so the family cannot drift apart.
 */
