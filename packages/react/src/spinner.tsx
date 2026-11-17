// A spinner: an indeterminate wait, announced once.
//
// No content slot and no events: the label is the accessible name the status
// region carries. `decorative` is the composition case - a loader drawing a
// spinner beside its own label must not announce the wait twice.
//
// `element: "direct"` because a spinner sits inline beside the text it belongs
// to, where the default container would add a block-level node between them. A
// spinner holds no interaction of its own — no machine, no element listener —
// which is the condition the option requires.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { spinner } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Spinner = createReactComponent(spinner, { element: "direct", channels: true });

/** Props for `Spinner`. */
export type SpinnerProps = PropsOfComponent<typeof Spinner>;

export { SpinnerRoot, SpinnerRing } from "./spinner-parts";
export type { SpinnerRootProps } from "./spinner-parts";
