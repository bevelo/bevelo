// Compatibility type names for this entry.

import { alertDialogPrimitive, dialogPrimitive } from "@bevelo/core";
import type {
  ChangeDetails,
  ChangeSource,
  PrimitiveAlertDialogOptions,
  PrimitiveDialogApi,
  PrimitiveDialogDismissAttemptDetails,
  PrimitiveDialogOptions,
  PrimitiveDialogPartState,
  PrimitiveDialogState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { ConfirmOptions } from "../alert-dialog";

export type {
  AlertDialogCloseProps,
  AlertDialogContentProps,
  AlertDialogController,
  AlertDialogShortcutProps,
  AlertDialogTriggerProps,
  ConfirmOptions,
} from "./alert-dialog";
import type {
  DialogController,
  DialogInitialFocusTarget,
  DialogViewport,
} from "../dialog";

export interface DialogCloseActionDetails {
  readonly source: ChangeSource;
}

export interface AlertDialogCloseActionDetails {
  readonly source: ChangeSource;
}

export interface DialogContentState<Payload = unknown> extends PrimitiveDialogPartState {
  readonly payload: Payload | undefined;
}

export interface AlertDialogContentState<Payload = unknown> extends DialogContentState<Payload> {
  readonly presentation: "dialog";
}

export interface DialogViewportState {
  readonly open: boolean;
  readonly presentation: "dialog" | "sheet";
}

export type DialogViewportProps = ComponentProps<typeof DialogViewport>;
export type DialogFinalFocus = DialogInitialFocusTarget;
export type DialogInitialFocus =
  | "auto"
  | "content"
  | "none"
  | string
  | HTMLElement
  | (() => HTMLElement | null | undefined);
export type DialogOpenChangeReason =
  | "trigger-press"
  | "close-press"
  | "outside-press"
  | "escape-key"
  | "parent-close"
  | "back"
  | "action"
  | "shortcut"
  | "imperative";
export type DialogPayloadChangeReason = "trigger-press" | "shortcut" | "imperative";
export type DialogDismissReason = "escape-key" | "outside-press" | "back" | "swipe";
export type DialogOpenChangeDetails<Reason extends string = DialogOpenChangeReason> =
  ChangeDetails<Reason> & {
    readonly returnValue?: string | undefined;
  };
export type DialogDismissAttemptDetails = PrimitiveDialogDismissAttemptDetails;
export type DialogOptions = PrimitiveDialogOptions;
export type DialogSharedOptions = PrimitiveDialogOptions;
export type DialogApi = PrimitiveDialogApi;
export type DialogPrimitive = typeof dialogPrimitive;
export type DialogBackdropState = PrimitiveDialogPartState;
export type DialogCloseState = PrimitiveDialogPartState;
export type DialogShortcutState = PrimitiveDialogPartState;
export type DialogTriggerState = PrimitiveDialogPartState;
export type AlertDialogBackdropState = PrimitiveDialogPartState;
export type AlertDialogCloseState = PrimitiveDialogPartState;
export type AlertDialogOpenChangeReason = Exclude<DialogOpenChangeReason, "outside-press" | "swipe">;
export type AlertDialogOptions = PrimitiveAlertDialogOptions;
export type AlertDialogPayloadChangeReason = DialogPayloadChangeReason;
export type AlertDialogPrimitive = typeof alertDialogPrimitive;
export type AlertDialogShortcutState = PrimitiveDialogPartState;
export type AlertDialogTriggerState = PrimitiveDialogPartState;
export type DialogState = PrimitiveDialogState;

export interface ConfirmEntry<Payload = ConfirmOptions> {
  readonly controller: DialogController<Payload>;
  readonly payload: Payload | undefined;
  readonly open: () => void;
  readonly done: () => void;
}
