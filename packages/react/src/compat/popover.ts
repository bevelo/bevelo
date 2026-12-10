// Compatibility type names for this entry.

import { popoverPrimitive } from "@bevelo/core";
import type {
  PrimitivePopoverApi,
  PrimitivePopoverOptions,
  PrimitivePopoverPartState,
  PrimitivePopoverState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { PopoverShortcut } from "../popover";

export type PopoverApi = PrimitivePopoverApi;
export type PopoverController = Controller<PrimitivePopoverApi>;
export type PopoverOptions = PrimitivePopoverOptions;
export type PopoverPrimitive = typeof popoverPrimitive;
export type PopoverState = PrimitivePopoverState;
export type PopoverArrowState = PrimitivePopoverPartState;
export type PopoverContentState = PrimitivePopoverPartState;
export type PopoverTriggerState = PrimitivePopoverPartState;
export type PopoverShortcutProps = ComponentProps<typeof PopoverShortcut>;
export type PopoverShortcutState = PrimitivePopoverPartState;
export type PopoverOpenChangeReason =
  | "trigger-press"
  | "trigger-hover"
  | "outside-press"
  | "escape-key"
  | "focus-out"
  | "window-blur"
  | "close-press"
  | "back"
  | "imperative";
export type PopoverDismissReason = Extract<
  PopoverOpenChangeReason,
  "outside-press" | "escape-key" | "focus-out" | "window-blur" | "back"
>;
export type PopoverPayloadChangeReason = "trigger-press" | "trigger-hover" | "shortcut" | "imperative";
export type PopoverInitialFocus =
  | "auto"
  | "content"
  | "none"
  | string
  | HTMLElement
  | (() => HTMLElement | null | undefined);
export type PopoverFinalFocus =
  | string
  | HTMLElement
  | (() => HTMLElement | null | undefined)
  | null;
