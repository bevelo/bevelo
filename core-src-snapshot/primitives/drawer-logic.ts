// The drawer family's shared types, extracted ahead of the legacy component
// layer's retirement.

// @stable — follows semver.
import type { DialogDismissReason } from "./dialog-logic";

/** The edge the drawer slides in from. */
export type DrawerSide = "top" | "right" | "bottom" | "left";

/** Why a drawer closed: the dialog reasons, plus the swipe gesture. */
export type DrawerDismissReason = DialogDismissReason | "swipe";
