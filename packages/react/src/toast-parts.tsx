// The composition surface for `Toast`, on the headless adapter.
//
// A host that wants the kit's whole element uses `Toast` from ./toast; this file
// is for the host that places the pieces itself. `ToastRootPart` creates one toast
// instance and publishes it, and every part below projects that instance's
// attributes and listeners onto the host's own element.
//
// Hand-written over the parts `toastPrimitive` declares: it carries no
// `@generated` marker, so scripts/generate-parts.mjs leaves it alone.
//
// @experimental — may change in any minor release.

import { createElement } from "react";
import type { ReactNode } from "react";
import { toastPrimitive } from "@bevelo/core/primitives/toast";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ToastRootPartProps = HeadlessRootPropsOf<typeof toastPrimitive> & {
  readonly children?: ReactNode;
};

const parts = createParts(toastPrimitive, {
  root: { tag: "div", portal: true },
  "timer-ring": "span",
  "timer-ring-fill": "circle",
  title: "div",
  icon: "span",
  description: "p",
  actions: "span",
  action: "button",
  progress: "span",
  "progress-fill": "span",
  footer: "div",
  close: "button",
});

/**
 * The composition root: it creates the instance and renders the region the
 * primitive describes, with the host's children inside it.
 */
export function ToastRootPart(props: ToastRootPartProps): ReactNode {
  return createElement(parts.Root as never, props as never);
}

ToastRootPart.displayName = "ToastRootPart";

/** The `timer-ring` part. */
export const ToastTimerRingPart = parts.TimerRing;

/** The `timer-ring-fill` part. */
export const ToastTimerRingFillPart = parts.TimerRingFill;

/** The `title` part. */
export const ToastTitlePart = parts.Title;

/** The `icon` part. */
export const ToastIconPart = parts.Icon;

/** The `description` part. */
export const ToastDescriptionPart = parts.Description;

/** The `actions` part. */
export const ToastActionsPart = parts.Actions;

/** The `action` part. */
export const ToastActionPart = parts.Action;

/** The `progress` part. */
export const ToastProgressPart = parts.Progress;

/** The `progress-fill` part. */
export const ToastProgressFillPart = parts.ProgressFill;

/** The `footer` part. */
export const ToastFooterPart = parts.Footer;

/** The `close` part. */
export const ToastClosePart = parts.Close;
