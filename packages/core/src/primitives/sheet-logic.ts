// The sheet family's shared type: why a sheet closed.
//
// Internal module: not a public subpath.

import type { DialogDismissReason } from "./dialog-logic";

/** Why a sheet closed: the dialog reasons, plus the drag-down gesture. */
export type SheetDismissReason = DialogDismissReason | "drag";
