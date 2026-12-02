// The composition surface for `Toast` on Solid, on the headless adapter.
//
// `ToastRootPart` creates one toast instance and provides it; each part below
// projects that instance's attributes and listeners onto the host's own
// element. A host that wants the kit's whole region uses `Toast` from ./toast;
// this file is for the host that places the pieces itself.
//
// It is hand-written now, not generated: the component's parts are declared by
// `toastPrimitive`, and the generated surface read `data-part` from the
// view-based source. The exported names are the ones the generated file shipped,
// so a host's import does not move. (The generator is global and would overwrite
// this file until the plan's per-batch emission lands — see the batch result's
// unresolved list.)
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { toastPrimitive } from "@bevelo/core/primitives/toast";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ToastRootPartProps = HeadlessRootPropsOf<typeof toastPrimitive> & {
  readonly children?: JSX.Element;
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
export function ToastRootPart(props: ToastRootPartProps): JSX.Element {
  const Root = parts.Root as unknown as (input: Record<string, unknown>) => JSX.Element;
  return <Root {...props} />;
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
