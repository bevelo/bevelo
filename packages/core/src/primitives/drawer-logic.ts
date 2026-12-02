// The drawer family's shared types: the edge a drawer slides in from and why it
// closed.
//
// Internal module: not a public subpath.

import type { DialogDismissReason } from "./dialog-logic";

/** The edge the drawer slides in from. */
export type DrawerSide = "top" | "right" | "bottom" | "left";

/** Why a drawer closed: the dialog reasons, plus the swipe gesture. */
export type DrawerDismissReason = DialogDismissReason | "swipe";
