// Compatibility type names for this entry.

import { toastRegionPrimitive } from "@bevelo/core/primitives/toast";
import type {
  PrimitiveToastApi,
  PrimitiveToastState,
  QueuedToast,
  QueuedToastAction,
  QueuedToastCancel,
  QueuedToastOptions,
  ToastButtonState as CoreToastButtonState,
  ToastDismissDetails as CoreToastDismissDetails,
  ToastDismissReason as CoreToastDismissReason,
  ToastQueue,
} from "@bevelo/core/primitives/toast";
import type { ChangeSource } from "@bevelo/core";
import type { ComponentProps, ReactNode } from "react";
import type {
  ToastAction,
  ToastClose,
  ToastPartState,
  ToastRegion,
} from "../toast";

export type ToastData = QueuedToast<ReactNode>;
export type ToastOptions = QueuedToastOptions<ReactNode>;
export type ToastActionData = QueuedToastAction<ReactNode>;
export type ToastCancel = QueuedToastCancel<ReactNode>;
export type ToastActionDetails = {
  readonly source: ChangeSource;
};
export type ToastActionProps = ComponentProps<typeof ToastAction>;
export type ToastCloseProps = ComponentProps<typeof ToastClose>;
export type ToastButtonState = CoreToastButtonState;
export type ToastDismissDetails = CoreToastDismissDetails;
export type ToastDismissReason = CoreToastDismissReason;
export type ToastPauseReason =
  | "item-hover"
  | "focus-in"
  | "window-blur"
  | "page-hide"
  | "swipe"
  | (string & {});
export type ToastItem = {
  readonly toast: ToastData;
  readonly index: number;
  readonly leaving: boolean;
};
export type ToastOptionsQueue = ToastQueue<ReactNode>;
export type ToastProgressState = {
  readonly paused: boolean;
};
export type ToastRegionOptions = ComponentProps<typeof ToastRegion>;
export type ToastRegionPrimitive = typeof toastRegionPrimitive;
export type ToastRegionState = PrimitiveToastState;
export type ToastState = ToastPartState;
export type ToastApi = PrimitiveToastApi;
