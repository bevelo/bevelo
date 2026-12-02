// The composition surface for `Spinner`, on the headless primitive.
//
// `SpinnerRootPart` creates the instance and publishes it; `SpinnerRingPart` reads it
// from context. The host owns both elements and their tags.
//
// It replaces the generated file: the generator reads `data-part` from the
// view-based component and emits the old primitive layer, and the headless
// surface is hand-written until the generator learns about it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { createElement, type ReactNode } from "react";
import { spinnerPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = createParts(spinnerPrimitive, { root: "span", ring: "span" });

/** Props for the composition root: the whole component's props, plus children. */
export type SpinnerRootPartProps = HeadlessRootPropsOf<typeof spinnerPrimitive>;

/** The composition root: it creates the instance and renders the root part. */
export function SpinnerRootPart(props: SpinnerRootPartProps): ReactNode {
  return createElement(parts.Root, props);
}

SpinnerRootPart.displayName = "SpinnerRootPart";

/** The `ring` part. */
export const SpinnerRingPart = parts.Ring;
