// <bevelo-alert-dialog> — strict custom element with declarative
// `<bevelo-alert-dialog-trigger>` and `<bevelo-alert-dialog-close action="..." waitUntil>`
// companions sharing the dialog compose surface.
//
// @experimental — the distribution's shape may change in any minor release.

import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import { defineStrictElement } from "../strict/element";
import { defineOverlayCloseElement, defineOverlayTriggerElement } from "../strict/overlay-parts";
import { composeDialogParts } from "./dialog";

export const UiAlertDialogElement = defineStrictElement(alertDialogPrimitive, {
  tag: "bevelo-alert-dialog",
  events: {
    onOpenChange: "bevelo-open-change",
    onConfirm: "bevelo-confirm",
    onCancel: "bevelo-cancel",
  },
  compose: (context) => composeDialogParts(context, { defaultLabel: "Alert", alert: true }),
});

export const UiAlertDialogTriggerElement = defineOverlayTriggerElement({
  tag: "bevelo-alert-dialog-trigger",
  targetSelector: "bevelo-alert-dialog",
});

export const UiAlertDialogCloseElement = defineOverlayCloseElement({
  tag: "bevelo-alert-dialog-close",
  targetSelector: "bevelo-alert-dialog",
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-alert-dialog": InstanceType<typeof UiAlertDialogElement>;
    "bevelo-alert-dialog-trigger": InstanceType<typeof UiAlertDialogTriggerElement>;
    "bevelo-alert-dialog-close": InstanceType<typeof UiAlertDialogCloseElement>;
  }
}
