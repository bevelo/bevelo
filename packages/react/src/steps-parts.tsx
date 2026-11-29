// The composition surface for `Steps`: a root that publishes the instance and one
// component per part the primitive describes. A host that wants the kit's whole
// element uses `Steps` from its wrapper; this file is for the host that places the
// pieces itself.
//
// Every part is addressed by the step's position (`index`), because one `step` is
// rendered per item. The wrapper picks `button` for the step when the host can be
// told a step was pressed; a composing host does the same with `tag`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { stepsPrimitive } from "@ui-kit/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface StepsRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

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
export const StepsRoot = Object.assign(parts.Root, { displayName: "StepsRoot" });

/** The `indicator` part: the step's number, addressed by position. */
export const StepsIndicator = parts.Indicator;

/** The `labels` part: the label and description box, addressed by position. */
export const StepsLabels = parts.Labels;

/** The `label` part: the step's label, addressed by position. */
export const StepsLabel = parts.Label;

/** The `description` part: the optional second line, addressed by position. */
export const StepsDescription = parts.Description;

/**
 * The `step` part: the row's control (or plain element) at one position.
 *
 * Its tag is the primitive's `div` unless the host passes `tag="button"`; a host
 * that passes `onSelect` to the root and wants buttons writes that explicitly.
 */
export const StepsStep = parts.Step;
