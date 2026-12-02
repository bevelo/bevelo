// <ui-alert-dialog> — strict custom element with declarative
// `<ui-alert-dialog-trigger>` and `<ui-alert-dialog-close action="..." waitUntil>`
// companions sharing the dialog compose surface.
//
// @experimental — the distribution's shape may change in any minor release.

import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import { defineStrictElement } from "../strict/element";
import { defineOverlayCloseElement, defineOverlayTriggerElement } from "../strict/overlay-parts";
import { composeDialogParts } from "./dialog";

export const UiAlertDialogElement = defineStrictElement(alertDialogPrimitive, {
  tag: "ui-alert-dialog",
  events: {
    onOpenChange: "ui-open-change",
    onConfirm: "ui-confirm",
    onCancel: "ui-cancel",
  },
  compose: (context) => composeDialogParts(context, { defaultLabel: "Alert", alert: true }),
});

export const UiAlertDialogTriggerElement = defineOverlayTriggerElement({
  tag: "ui-alert-dialog-trigger",
  targetSelector: "ui-alert-dialog",
});

export const UiAlertDialogCloseElement = defineOverlayCloseElement({
  tag: "ui-alert-dialog-close",
  targetSelector: "ui-alert-dialog",
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-alert-dialog": InstanceType<typeof UiAlertDialogElement>;
    "ui-alert-dialog-trigger": InstanceType<typeof UiAlertDialogTriggerElement>;
    "ui-alert-dialog-close": InstanceType<typeof UiAlertDialogCloseElement>;
  }
}
