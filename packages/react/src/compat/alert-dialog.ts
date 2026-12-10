// Compatibility type names for this entry.

import { alertDialogPrimitive } from "@bevelo/core";
import type { ChangeSource, PrimitiveAlertDialogOptions, PrimitiveDialogPartState } from "@bevelo/core";
import type { ComponentProps } from "react";
import type {
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogShortcut,
  AlertDialogTrigger,
  ConfirmOptions,
} from "../alert-dialog";
import type { DialogController } from "../dialog";

export type { ConfirmOptions } from "../alert-dialog";
export { createDialogController as createAlertDialogController } from "../dialog";

export interface AlertDialogCloseActionDetails {
  readonly source: ChangeSource;
}

export interface AlertDialogController<Payload = unknown, Result = string>
  extends DialogController<Payload, Result> {}

export type AlertDialogBackdropState = PrimitiveDialogPartState;
export type AlertDialogCloseProps = ComponentProps<typeof AlertDialogClose>;
export type AlertDialogCloseState = PrimitiveDialogPartState;
export type AlertDialogContentProps = ComponentProps<typeof AlertDialogContent>;
export type AlertDialogContentState = PrimitiveDialogPartState;
export type AlertDialogOpenChangeReason =
  | "trigger-press"
  | "close-press"
  | "escape-key"
  | "parent-close"
  | "back"
  | "action"
  | "shortcut"
  | "imperative";
export type AlertDialogOptions = PrimitiveAlertDialogOptions;
export type AlertDialogPayloadChangeReason = "trigger-press" | "shortcut" | "imperative";
export type AlertDialogPrimitive = typeof alertDialogPrimitive;
export type AlertDialogShortcutProps = ComponentProps<typeof AlertDialogShortcut>;
export type AlertDialogShortcutState = PrimitiveDialogPartState;
export type AlertDialogTriggerProps = ComponentProps<typeof AlertDialogTrigger>;
export type AlertDialogTriggerState = PrimitiveDialogPartState;

export interface ConfirmEntry<Payload = ConfirmOptions> {
  readonly controller: AlertDialogController<Payload>;
  readonly payload: Payload | undefined;
  readonly open: () => void;
  readonly done: () => void;
}

