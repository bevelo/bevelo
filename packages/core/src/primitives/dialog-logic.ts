// The dialog family's shared types: the open states, the initial-focus choice,
// the panel role, the dismissal reasons, the events, and the controls a
// configuration's own buttons call.
//
// Dismissal reasons. The family shares "escape-key", "outside-press",
// "close-press" and "imperative". Escape and outside presses arrive through the
// layer's dismissals; "close-press" is a close control a configuration renders
// itself (alert-dialog's Cancel button); "imperative" is api.close() or a
// configuration's own button.
//
// A non-dismissible dialog defers the dismissal: `dismiss` returns `false`, so
// Escape stays unprevented and an outside press unswallowed. Nothing closes and
// nothing is reported; a host-level shortcut or the page beneath still sees the
// gesture. The overlay declines, and the layer does not claim it.
//
// Controlled use works like collapsible: a present `open` prop is the truth, the
// machine only tracks the uncontrolled fallback (kept in step by `sync`), and
// every request is reported through `onOpenChange` so the host can update its
// own state instead of fighting a second copy.
//
// Internal module: not a public subpath.

import type { DismissReason } from "@bevelo/runtime";

/** The two states every dialog-family overlay shares. */
export type DialogStates = "closed" | "open";

/** What gets focus when the panel opens. */
export type DialogInitialFocus = "first" | "panel" | "none";

/** Where the panel's accessible role comes from: a dialog or an alert dialog. */
export type DialogRole = "dialog" | "alertdialog";

/** Why a dialog-family overlay closed. Two reasons come from the layer, two are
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

