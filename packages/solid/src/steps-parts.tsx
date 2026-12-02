// The composition surface for `Steps` on Solid: `StepsRootPart` creates the instance
// and provides it; each part renders the element the primitive describes for its
// role.
//
// Every part is addressed by the step's position (`index`), because one `step` is
// rendered per item. A composing host that wants buttons passes `tag="button"` to
// `StepsStepPart`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { stepsPrimitive } from "@bevelo/core";
import { createParts } from "./headless";

const parts = createParts(stepsPrimitive, {
  indicator: {},
  labels: {},
  label: {},
  description: {},
  step: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const StepsRootPart = parts.Root;

/** The `indicator` part: the step's number, addressed by position. */
export const StepsIndicatorPart = parts.Indicator;

/** The `labels` part: the label and description box, addressed by position. */
export const StepsLabelsPart = parts.Labels;

/** The `label` part: the step's label, addressed by position. */
export const StepsLabelPart = parts.Label;

/** The `description` part: the optional second line, addressed by position. */
export const StepsDescriptionPart = parts.Description;

/**
 * The `step` part: the row's control (or plain element) at one position.
 *
 * Its tag is the primitive's `div` unless the host passes `tag="button"`.
 */
export const StepsStepPart = parts.Step;
