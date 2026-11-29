// The sheet family's shared types, extracted ahead of the legacy component
// layer's retirement.

// @stable — follows semver.
import type { DialogDismissReason } from "./dialog-logic";

/** Why a sheet closed: the dialog reasons, plus the drag-down gesture. */
export type SheetDismissReason = DialogDismissReason | "drag";
