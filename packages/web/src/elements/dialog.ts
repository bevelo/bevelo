// <bevelo-dialog> — strict custom element: the panel and backdrop auto-portal
// per instance via `slot.portal` + `portalContainerOf(host)`, while Core's
// dialog binding owns the modal layer, focus trap, inert page, and scroll lock.
//
// @experimental — the distribution's shape may change in any minor release.

import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import type { StrictElementContext } from "../strict/element";
import { defineOverlayCloseElement, defineOverlayTriggerElement } from "../strict/overlay-parts";

export function composeDialogParts(
  context: StrictElementContext,
  options: { readonly defaultLabel: string; readonly alert?: boolean },
): readonly Child[] {
  const { part, slot, options: props } = context;
  const label = typeof props.label === "string" && props.label !== "" ? props.label : options.defaultLabel;
  const description = typeof props.description === "string" ? props.description : "";
  const cancelLabel = typeof props.cancelLabel === "string" && props.cancelLabel !== "" ? props.cancelLabel : "Cancel";
  const confirmLabel = typeof props.confirmLabel === "string" && props.confirmLabel !== "" ? props.confirmLabel : "Confirm";
  const body: Child[] = [
    part("content", [...slot]),
    part("panel"),
    part("title", [label]),
    part("description", [description]),
  ];
  if (options.alert) {
    body.push(
      part("actions", [
        part("cancel", [cancelLabel]),
        part("confirm", [confirmLabel]),
      ]),
    );
  }
  const root = part("root", body);
  const backdrop = part("backdrop");
  return [backdrop, root];
}

const REASON_MAP = (_callback: string, args: readonly unknown[]): unknown[] =>
  args.map((arg) =>
    arg !== null && typeof arg === "object" && "reason" in arg
      ? (arg as { reason: unknown }).reason
      : arg,
  );

export const UiDialogElement = defineStrictElement(dialogPrimitive, {
  tag: "bevelo-dialog",
  events: {
    onOpenChange: "bevelo-open-change",
  },
  mapReport: REASON_MAP,
  compose: (context) => composeDialogParts(context, { defaultLabel: "Dialog" }),
});

export const UiDialogTriggerElement = defineOverlayTriggerElement({
  tag: "bevelo-dialog-trigger",
  targetSelector: "bevelo-dialog",
});

export const UiDialogCloseElement = defineOverlayCloseElement({
  tag: "bevelo-dialog-close",
  targetSelector: "bevelo-dialog",
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-dialog": InstanceType<typeof UiDialogElement>;
    "bevelo-dialog-trigger": InstanceType<typeof UiDialogTriggerElement>;
    "bevelo-dialog-close": InstanceType<typeof UiDialogCloseElement>;
  }
}
