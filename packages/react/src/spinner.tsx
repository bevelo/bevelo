// A spinner: an indeterminate wait, announced once.
//
// No content slot and no events: the label is the accessible name the status
// region carries. `decorative` is the composition case - a loader drawing a
// spinner beside its own label must not announce the wait twice.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { spinner } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Spinner = createReactComponent(spinner, { channels: true });

/** Props for `Spinner`. */
export type SpinnerProps = PropsOfComponent<typeof Spinner>;
